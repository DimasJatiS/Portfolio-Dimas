"use client";

import { useRef } from "react";
import { gsap, getTier, useGSAP } from "@/lib/motion/gsap";
import { kineticPull } from "@/lib/motion/parallax";

/**
 * One dust grain. `cx/cy` is its 2px cell in the text, `hx/hy` its home inside that cell; all relative to the text box.
 * `wait` counts down the frames a landed grain stays dust before it is text again (-1 while flying).
 */
type Grain = { cx: number; cy: number; hx: number; hy: number; x: number; y: number; vx: number; vy: number; k: number; s: number; t: number; free: boolean; wait: number };

const STEP = 2;
const FLIGHT = 10; // frames (at 60 fps) a grain flies freely before its spring pulls it home
const RAMP = 10; // frames for that spring to reach full strength; with these, the furthest grain lands in ~1 s
// Frames (at 60 fps) a landed grain stays dust before it turns back into text. Each grain waits a random 0.5-1.5x of
// this, so the name refills gradually from dust instead of snapping back. Raise it to linger longer.
const SETTLE = 60;
// Furthest a grain flies from its home, in px. Grains spread evenly between ~25 px and this; the pointer's own speed
// is included in the cap, so a fast swipe doesn't throw further.
const THROW = 200;
// Px travelled per unit of launch speed with FLIGHT/RAMP and the springs above (measured by simulation; re-measure if those change).
const REACH_PER_SPEED = 8.6;

/**
 * Text that crumbles into dust under the pointer: only the grains the pointer touches burst away (across the whole
 * window) and fly back; everything else stays solid text. While active, a full-window canvas draws an exact copy of
 * the text with the loose grains cut out, so the swap is invisible. Each letter is a `[data-char]` span, so an
 * entrance animation can target them too. Screen readers get the plain text; still tier and touch get no effect.
 */
export function KineticText({ children, className = "" }: { children: string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);

  useGSAP(
    () => {
      if (getTier() === "still" || !matchMedia("(hover: hover)").matches) return;
      const root = ref.current!;
      const letters = root.querySelector<HTMLElement>("[data-letters]")!;
      const chars = gsap.utils.toArray<HTMLElement>("[data-char]", root);
      // Fixed to the viewport and outside the hero, whose transformed ancestors would otherwise clip and shift it.
      const canvas = document.createElement("canvas");
      canvas.setAttribute("aria-hidden", "");
      Object.assign(canvas.style, { position: "fixed", inset: "0", pointerEvents: "none", zIndex: "40", display: "none" });
      document.body.append(canvas);
      const ctx = canvas.getContext("2d")!;

      let grains: Grain[] = [];
      let text: HTMLCanvasElement | null = null;
      let pad = 0, radius = 0, dpr = 1, tw = 0, th = 0, color = "#fff";
      let frame = 0;
      let inside = false;
      let mx = 0, my = 0, pvx = 0, pvy = 0;
      let last = 0;

      // Redraw the letters at their laid-out positions into a bitmap, then keep one grain per 2px cell of ink.
      const build = () => {
        const box = root.getBoundingClientRect();
        const size = parseFloat(getComputedStyle(root).fontSize);
        radius = size * 0.55;
        pad = Math.ceil(size * 0.3); // glyphs can overhang their boxes
        dpr = Math.min(devicePixelRatio, 2);
        tw = Math.ceil(box.width + 2 * pad);
        th = Math.ceil(box.height + 2 * pad);
        canvas.width = innerWidth * dpr;
        canvas.height = innerHeight * dpr;
        Object.assign(canvas.style, { width: `${innerWidth}px`, height: `${innerHeight}px` });
        // White as asked; the day theme has a white surface, so there the dust takes the text colour instead.
        const ink = getComputedStyle(root).color;
        color = document.documentElement.dataset.theme === "day" ? ink : "#fff";

        text = document.createElement("canvas");
        text.width = tw * dpr;
        text.height = th * dpr;
        const o = text.getContext("2d", { willReadFrequently: true })!;
        o.scale(dpr, dpr);
        o.fillStyle = ink;
        for (const c of chars) {
          const r = c.getBoundingClientRect();
          const cs = getComputedStyle(c);
          o.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
          const m = o.measureText(c.textContent!);
          const asc = m.fontBoundingBoxAscent;
          o.fillText(c.textContent!, r.left - box.left + pad, r.top - box.top + pad + (r.height - asc - m.fontBoundingBoxDescent) / 2 + asc);
        }
        const data = o.getImageData(0, 0, text.width, text.height).data;
        // Any ink in the cell counts, not just its centre: Playfair's hairlines are under 2px and would stay behind as outlines.
        const cell = Math.ceil(STEP * dpr);
        const inked = (x: number, y: number) => {
          for (let j = 0; j < cell; j++)
            for (let i = 0; i < cell; i++) if (data[((Math.floor(y * dpr) + j) * text!.width + Math.floor(x * dpr) + i) * 4 + 3]! > 24) return true;
          return false;
        };
        grains = [];
        for (let y = 0; y < th; y += STEP)
          for (let x = 0; x < tw; x += STEP) {
            if (!inked(x, y)) continue;
            const hx = x + Math.random() * STEP;
            const hy = y + Math.random() * STEP;
            grains.push({ cx: x, cy: y, hx, hy, x: hx, y: hy, vx: 0, vy: 0, k: 0.08 + Math.random() * 0.04, s: 0.6 + Math.random() * 0.8, t: 0, free: false, wait: -1 });
          }
      };

      const finish = () => {
        frame = 0;
        last = 0;
        letters.style.opacity = "";
        canvas.style.display = "none";
      };

      const tick = () => {
        const r = root.getBoundingClientRect();
        // Scrolling moves the text away from a still pointer: that ends the hover too.
        inside = mx > r.left - radius && mx < r.right + radius && my > r.top - radius && my < r.bottom + radius;
        const ox = r.left - pad;
        const oy = r.top - pad;
        const lx = mx - ox;
        const ly = my - oy;
        // Physics counts 60 fps frames: a slow frame runs up to 3 steps, so a busy CPU doesn't slow the return down.
        const now = performance.now();
        const steps = last ? Math.min(3, Math.max(1, Math.round((now - last) / 16.7))) : 1;
        last = now;
        const loose: Grain[] = [];
        for (const g of grains) {
          if (inside) {
            const dx = g.x - lx;
            const dy = g.y - ly;
            const d = Math.hypot(dx, dy) || 1;
            const f = kineticPull(d, radius);
            if (f > 0) {
              // Resting grains (landed, still dust) burst again just like solid ones.
              if (!g.free || g.wait >= 0) {
                // Burst: away from the pointer, fanned out, with a wide spread of speeds so dust reaches the window edges.
                const a = Math.atan2(dy, dx) + (Math.random() - 0.5) * 1.6;
                const max = THROW / REACH_PER_SPEED;
                const v = (3 + Math.random() * (max - 3)) * f;
                g.vx += Math.cos(a) * v + pvx * 0.18;
                g.vy += Math.sin(a) * v + pvy * 0.18;
                const speed = Math.hypot(g.vx, g.vy);
                if (speed > max) {
                  g.vx *= max / speed;
                  g.vy *= max / speed;
                }
                g.free = true;
                g.wait = -1;
              } else {
                // Already loose and drifting home: keep it off the pointer instead of letting it settle under it.
                g.vx += (dx / d) * f * 3;
                g.vy += (dy / d) * f * 3;
              }
              g.t = 0;
            }
          }
          if (!g.free) continue;
          if (g.wait >= 0) {
            g.wait -= steps;
            if (g.wait < 0) g.free = false; // done resting: it is text again
            else loose.push(g);
            continue;
          }
          // Free flight first, then a spring that ramps in: a wide scatter that still lands within about a second.
          let ramp = 0;
          for (let s = 0; s < steps; s++) {
            g.t++;
            ramp = Math.min(1, Math.max(0, (g.t - FLIGHT) / RAMP));
            const k = g.k * ramp;
            const friction = 0.95 - 0.17 * ramp;
            g.vx = (g.vx + (g.hx - g.x) * k) * friction;
            g.vy = (g.vy + (g.hy - g.y) * k) * friction;
            g.x += g.vx;
            g.y += g.vy;
          }
          // Landed: rest at home as dust for a while, then become text.
          if (ramp === 1 && Math.abs(g.hx - g.x) < 0.75 && Math.abs(g.hy - g.y) < 0.75 && Math.abs(g.vx) + Math.abs(g.vy) < 0.5) {
            g.x = g.hx;
            g.y = g.hy;
            g.vx = g.vy = 0;
            g.wait = SETTLE * (0.5 + Math.random());
          }
          loose.push(g);
        }
        pvx *= 0.8;
        pvy *= 0.8;

        if (!inside && loose.length === 0) return finish();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, innerWidth, innerHeight);
        ctx.globalCompositeOperation = "source-over";
        ctx.drawImage(text!, ox, oy, tw, th);
        if (loose.length) {
          ctx.globalCompositeOperation = "destination-out";
          ctx.beginPath();
          for (const g of loose) ctx.rect(ox + g.cx, oy + g.cy, STEP, STEP);
          ctx.fill();
          ctx.globalCompositeOperation = "source-over";
          ctx.fillStyle = color;
          ctx.beginPath();
          for (const g of loose) ctx.rect(ox + g.x, oy + g.y, g.s, g.s);
          ctx.fill();
        }
        // Swap only after the copy is on screen, so the text never blinks.
        letters.style.opacity = "0";
        frame = requestAnimationFrame(tick);
      };

      const onMove = (e: PointerEvent) => {
        pvx = e.clientX - mx;
        pvy = e.clientY - my;
        mx = e.clientX;
        my = e.clientY;
        if (!frame) window.removeEventListener("pointermove", onMove);
      };
      const onEnter = (e: PointerEvent) => {
        mx = e.clientX;
        my = e.clientY;
        pvx = pvy = 0;
        window.addEventListener("pointermove", onMove, { passive: true });
        if (frame) return; // still settling from the last hover: keep the loose grains flying
        // Mid-entrance the letters are still moving and blurred: a copy taken now would not match the settled text.
        if (chars.some((c) => gsap.isTweening(c))) return;
        build();
        canvas.style.display = "block";
        frame = requestAnimationFrame(tick);
      };

      root.addEventListener("pointerenter", onEnter);
      return () => {
        cancelAnimationFrame(frame);
        root.removeEventListener("pointerenter", onEnter);
        window.removeEventListener("pointermove", onMove);
        canvas.remove();
        letters.style.opacity = "";
      };
    },
    { scope: ref },
  );

  return (
    <span ref={ref} className={className}>
      <span className="sr-only">{children}</span>
      <span aria-hidden data-letters>
        {children.split(" ").map((word, w) => (
          <span key={w}>
            {w > 0 && " "}
            <span className="inline-block whitespace-nowrap">
              {[...word].map((ch, i) => (
                <span key={i} data-char className="inline-block">
                  {ch}
                </span>
              ))}
            </span>
          </span>
        ))}
      </span>
    </span>
  );
}
