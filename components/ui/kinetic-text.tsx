"use client";

import { useRef } from "react";
import { gsap, getTier, useGSAP } from "@/lib/motion/gsap";
import { kineticPull } from "@/lib/motion/parallax";

const RADIUS = 160;

/**
 * Text whose letters rise and stretch toward the pointer. Each letter is a `[data-char]`
 * span, so an entrance animation can target them too. Screen readers get the plain text; still tier and touch get no effect.
 */
export function KineticText({ children, className = "" }: { children: string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);

  useGSAP(
    () => {
      if (getTier() === "still" || !matchMedia("(hover: hover)").matches) return;
      const root = ref.current!;
      const chars = gsap.utils.toArray<HTMLElement>("[data-char]", root);
      // One update per frame, all rect reads before any tween writes, so pointer events never force layout twice.
      let frame = 0;
      let px = 0;
      let py = 0;
      const update = () => {
        frame = 0;
        const ks = chars.map((c) => {
          const r = c.getBoundingClientRect();
          return kineticPull(Math.hypot(px - (r.left + r.width / 2), py - (r.top + r.height / 2)), RADIUS);
        });
        chars.forEach((c, i) => {
          const k = ks[i]!;
          gsap.to(c, { yPercent: -18 * k, scaleY: 1 + 0.22 * k, scaleX: 1 + 0.16 * k, duration: 0.45, ease: "power3.out", overwrite: "auto" });
        });
      };
      const onMove = (e: PointerEvent) => {
        px = e.clientX;
        py = e.clientY;
        if (!frame) frame = requestAnimationFrame(update);
      };
      const onLeave = () => {
        cancelAnimationFrame(frame);
        frame = 0;
        gsap.to(chars, { yPercent: 0, scaleY: 1, scaleX: 1, duration: 0.8, ease: "elastic.out(1, 0.45)", overwrite: "auto" });
      };

      root.addEventListener("pointermove", onMove);
      root.addEventListener("pointerleave", onLeave);
      return () => {
        root.removeEventListener("pointermove", onMove);
        root.removeEventListener("pointerleave", onLeave);
      };
    },
    { scope: ref },
  );

  return (
    <span ref={ref} className={className}>
      <span className="sr-only">{children}</span>
      <span aria-hidden>
        {children.split(" ").map((word, w) => (
          <span key={w}>
            {w > 0 && " "}
            <span className="inline-block whitespace-nowrap">
              {[...word].map((ch, i) => (
                <span key={i} data-char className="inline-block origin-bottom will-change-transform">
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
