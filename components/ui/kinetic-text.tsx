"use client";

import { useRef } from "react";
import { gsap, getTier, useGSAP } from "@/lib/motion/gsap";
import { kineticPull } from "@/lib/motion/parallax";

type Particle = { hx: number; hy: number; x: number; y: number; vx: number; vy: number; k: number; f: number; s: number };

const FORCE = 7;
const FRICTION = 0.88;

/**
 * Text that turns into white particles on hover: the letters are resampled into dots that keep the
 * name's shape, scatter away from the pointer and spring back home. Each letter is a `[data-char]`
 * span, so an entrance animation can target them too. Screen readers get the plain text; still tier and touch get no effect.
 */
export function KineticText({ children, className = "" }: { children: string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useGSAP(
    () => {
      if (getTier() === "still" || !matchMedia("(hover: hover)").matches) return;
      const root = ref.current!;
      const canvas = canvasRef.current!;
      const letters = root.querySelector<HTMLElement>("[data-letters]")!;
      const chars = gsap.utils.toArray<HTMLElement>("[data-char]", root);
      const ctx = canvas.getContext("2d")!;
      let ps: Particle[] = [];
      let w = 0, h = 0, pad = 0, radius = 0, dpr = 1, color = "#fff";
      let frame = 0;
      let inside = false;
      let mx = 0, my = 0, pvx = 0, pvy = 0;

      // Redraw each letter at its laid-out position on an offscreen canvas, then keep one dot per `step` px of ink.
      const build = () => {
        const box = root.getBoundingClientRect();
        const size = parseFloat(getComputedStyle(root).fontSize);
        radius = size * 1.1;
        pad = radius * 1.5;
        const step = 2; // dust: one ~1px grain per 2px of ink, jittered so it never reads as a grid
        w = Math.ceil(box.width + 2 * pad);
        h = Math.ceil(box.height + 2 * pad);
        dpr = Math.min(devicePixelRatio, 2);
        Object.assign(canvas.style, { left: `${-pad}px`, top: `${-pad}px`, width: `${w}px`, height: `${h}px` });
        canvas.width = w * dpr;
        canvas.height = h * dpr;
        // White as asked; the day theme has a white surface, so there the dots take the text colour instead.
        color = document.documentElement.dataset.theme === "day" ? getComputedStyle(root).color : "#fff";

        const off = document.createElement("canvas");
        off.width = w;
        off.height = h;
        const o = off.getContext("2d", { willReadFrequently: true })!;
        for (const c of chars) {
          const r = c.getBoundingClientRect();
          const cs = getComputedStyle(c);
          o.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
          const m = o.measureText(c.textContent!);
          const asc = m.fontBoundingBoxAscent;
          const baseline = r.top - box.top + pad + (r.height - asc - m.fontBoundingBoxDescent) / 2 + asc;
          o.fillText(c.textContent!, r.left - box.left + pad, baseline);
        }
        const data = o.getImageData(0, 0, w, h).data;
        ps = [];
        for (let y = 0; y < h; y += step)
          for (let x = 0; x < w; x += step)
            if (data[(y * w + x) * 4 + 3]! > 128) {
              const hx = x + Math.random() * step;
              const hy = y + Math.random() * step;
              // Each grain gets its own spring, push and size, so the cloud spreads unevenly like real dust.
              ps.push({ hx, hy, x: hx, y: hy, vx: 0, vy: 0, k: 0.015 + Math.random() * 0.04, f: 0.4 + Math.random() * 1.2, s: 0.6 + Math.random() * 0.8 });
            }
      };

      const tick = () => {
        const r = canvas.getBoundingClientRect();
        const lx = mx - r.left;
        const ly = my - r.top;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);
        ctx.fillStyle = color;
        let moving = false;
        for (const p of ps) {
          if (inside) {
            const dx = p.x - lx;
            const dy = p.y - ly;
            const d = Math.hypot(dx, dy) || 1;
            const f = kineticPull(d, radius);
            // Pushed outward, plus a little of the pointer's own motion, so a fast swipe drags dust along with it.
            if (f) {
              p.vx += ((dx / d) * FORCE + pvx * 0.15) * f * p.f;
              p.vy += ((dy / d) * FORCE + pvy * 0.15) * f * p.f;
            }
          }
          p.vx = (p.vx + (p.hx - p.x) * p.k) * FRICTION;
          p.vy = (p.vy + (p.hy - p.y) * p.k) * FRICTION;
          p.x += p.vx;
          p.y += p.vy;
          if (!moving && (Math.abs(p.x - p.hx) > 0.3 || Math.abs(p.y - p.hy) > 0.3)) moving = true;
          ctx.fillRect(p.x, p.y, p.s, p.s);
        }
        pvx *= 0.8;
        pvy *= 0.8;
        if (inside || moving) frame = requestAnimationFrame(tick);
        else {
          frame = 0;
          gsap.to(letters, { opacity: 1, duration: 0.35, overwrite: true });
          gsap.to(canvas, { opacity: 0, duration: 0.35, overwrite: true });
        }
      };

      // Leaving is judged against the text box grown by half the pad, so dots pushed past the edge don't end the effect.
      const onMove = (e: PointerEvent) => {
        pvx = e.clientX - mx;
        pvy = e.clientY - my;
        mx = e.clientX;
        my = e.clientY;
        const b = root.getBoundingClientRect();
        const m = pad / 2;
        if (mx < b.left - m || mx > b.right + m || my < b.top - m || my > b.bottom + m) {
          inside = false;
          window.removeEventListener("pointermove", onMove);
        }
      };
      const onEnter = (e: PointerEvent) => {
        mx = e.clientX;
        my = e.clientY;
        pvx = pvy = 0;
        if (!inside) window.addEventListener("pointermove", onMove, { passive: true });
        inside = true;
        if (frame) return; // still settling from the last hover: keep the dots where they are
        build();
        gsap.set(canvas, { opacity: 1, overwrite: true });
        gsap.to(letters, { opacity: 0, duration: 0.25, overwrite: true });
        frame = requestAnimationFrame(tick);
      };

      root.addEventListener("pointerenter", onEnter);
      return () => {
        cancelAnimationFrame(frame);
        root.removeEventListener("pointerenter", onEnter);
        window.removeEventListener("pointermove", onMove);
      };
    },
    { scope: ref },
  );

  return (
    <span ref={ref} className={`relative inline-block ${className}`}>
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
      <canvas ref={canvasRef} aria-hidden className="pointer-events-none absolute opacity-0" />
    </span>
  );
}
