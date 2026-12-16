"use client";

import dynamic from "next/dynamic";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useRef, useState } from "react";
import { Accent } from "@/components/ui/Accent";
import { KineticText } from "@/components/ui/kinetic-text";
import { HeroIntro } from "@/components/sections/HeroIntro";
import { type CvLang, cvHref, cvLabel } from "@/lib/cv";
import { COLUMNS, COLUMNS_SM } from "@/lib/hero-columns";
import { heroState } from "@/lib/motion/heroState";
import { INTRO, introDrop, introDuration, introGlint, introStart } from "@/lib/motion/intro";
import {
  gsap,
  getTier,
  isMobile,
  SCRUB,
  ScrollTrigger,
  useGSAP,
} from "@/lib/motion/gsap";

const HeroShader = dynamic(() => import("@/components/canvas/HeroShader"), {
  ssr: false,
});

// Three glint loops at most (Motion & Artwork §3); the rest are static glints.
const LOOPING = new Set([0, 3, 5]);

const NAME = "DIMAS JATI SATRIA";
const INITIALS = NAME.split(" ").map((word) => word[0]!);
const NAME_TYPE =
  "display font-[family-name:var(--font-playfair)] text-[clamp(40px,18vw,80px)] tracking-[-0.01em] sm:text-[clamp(44px,8.6vw,140px)]";

type Props = {
  label: string;
  statement: string;
  /** CV languages, the page's first; [] hides the button. */
  cv: CvLang[];
};

export function Hero({ label, statement, cv }: Props) {
  const t = useTranslations("hero");
  const nav = useTranslations("nav");
  const locale = useLocale();
  const ref = useRef<HTMLElement>(null);
  const [shader, setShader] = useState<"off" | "on" | "failed">("off");
  const drawnRef = useRef<() => void>(undefined);
  const onDrawn = useCallback(() => drawnRef.current?.(), []);

  useGSAP(
    () => {
      const section = ref.current!;
      const q = gsap.utils.selector(section);
      const tier = getTier();

      const ac = new AbortController();
      let introPlays = false;

      // M-01 / M-02: name from blur, then the items. Set opacity before the from-tweens render.
      // After the intro the initials are already on screen, so only the other letters come from blur.
      const revealText = (tl: gsap.core.Timeline, at: number, chars = q("[data-hero-name] [data-char]")) => {
        gsap.set(q("[data-hero-reveal]"), { opacity: 1, animation: "none" });
        tl.from(
          chars,
          { opacity: 0, filter: "blur(12px)", yPercent: 20, stagger: 0.04, duration: 0.9, clearProps: "filter" },
          at,
        ).from(q("[data-hero-item]"), { opacity: 0, y: 16, stagger: 0.08, duration: 0.7 }, at + 0.3);
      };

      if (tier !== "still") {
        const d = document.documentElement;
        const intro = q(".hero-intro")[0] as HTMLElement | undefined;
        const fading = () => q(".hero-intro, .intro-mark").some((el) => getComputedStyle(el).opacity !== "1");
        // Restored scroll: the fixed overlay would not line up with the scrolled columns.
        // Late hydration: the CSS fallback already faded it, and animation:none would bring it back.
        if (d.dataset.intro === "play" && (window.scrollY > 0 || !intro || fading()))
          delete d.dataset.intro;

        if (d.dataset.intro === "play" && intro) {
          introPlays = true;
          // M-00: overlay columns drop outside-in and land exactly on the real ones.
          const cols = q(`[data-intro-set="${isMobile() ? "sm" : "lg"}"] [data-intro-col]`) as HTMLElement[];
          const n = cols.length;
          const frameH = (q(".sticky-frame")[0] as HTMLElement).offsetHeight;
          let done = false;
          const skip = new AbortController();
          ac.signal.addEventListener("abort", () => skip.abort());
          const finish = () => {
            if (done) return;
            done = true;
            skip.abort();
            gsap.set(cols, { clearProps: "willChange" });
            delete d.dataset.intro;
          };
          const tl = gsap.timeline({ paused: true });
          gsap.set([intro, ...q(".intro-mark")], { animation: "none" });
          gsap.set(cols, { willChange: "transform" });
          cols.forEach((col, i) => {
            const landed = introStart(i, n) + introDuration(i, n);
            tl.to(
              col,
              { y: (introDrop(Number(col.dataset.h)) / 100) * frameH, duration: introDuration(i, n), ease: INTRO.ease },
              introStart(i, n),
            );
            // Landed: the real column sits exactly beneath, so go see-through and let the hero text
            // show while the glint still runs on top.
            tl.set(col, { backgroundColor: "transparent", borderTopColor: "transparent" }, landed);
            // Bronze glint sweeps the top edge as the column lands; pairs light up together.
            const glint = col.firstElementChild as HTMLElement;
            const g = introGlint(i, n);
            tl.to(glint, { x: () => col.offsetWidth - glint.offsetWidth, duration: g.duration, ease: "power2.out" }, g.at);
            tl.to(
              glint,
              {
                keyframes: [
                  { opacity: 1, duration: g.duration * 0.35, ease: "power1.out" },
                  { opacity: 0, duration: g.duration * 0.65, ease: "power1.in" },
                ],
              },
              g.at,
            );
          });
          const lastAt = introStart((n - 1) / 2, n);
          const last = introGlint((n - 1) / 2, n);
          // Release the overlay once d's glint has faded; nothing of it is left on screen.
          tl.call(finish, undefined, last.at + last.duration);
          // The waiting D J S glide onto the same letters of the name; the real ones take over as they land.
          const marks = q("[data-intro-mark]") as HTMLElement[];
          const initials = q("[data-hero-name] [data-char]:first-child") as HTMLElement[];
          const gap = (side: "left" | "top") => (i: number, el: HTMLElement) =>
            initials[i]!.getBoundingClientRect()[side] - el.getBoundingClientRect()[side];
          tl.to(marks, { opacity: 1, filter: "blur(0px)", duration: 0.5, ease: "power2.out" }, 0);
          tl.to(marks, { x: gap("left"), y: gap("top"), duration: INTRO.mark, ease: "power3.inOut" }, INTRO.markAt);
          gsap.set(initials, { opacity: 0 });
          tl.set(initials, { opacity: 1 }, INTRO.markAt + INTRO.mark);
          tl.set(marks, { opacity: 0 }, INTRO.markAt + INTRO.mark);
          revealText(tl, lastAt + INTRO.textAt, q("[data-hero-name] [data-char]:not(:first-child)"));
          // After the name: the scroll hint (desktop only) pulses once to invite exploring.
          const hint = q("[data-scroll-hint]")[0];
          if (hint && !isMobile()) {
            const at = tl.duration();
            tl.fromTo(hint, { opacity: 0.6 }, { opacity: 1, duration: INTRO.pulse, ease: "power1.inOut" }, at);
            tl.to(hint, { y: 4, duration: INTRO.pulse / 2, ease: "sine.inOut", yoyo: true, repeat: 1 }, at);
          }
          // Any input skips to the end, so the zoom never scrubs under a moving overlay.
          for (const type of ["wheel", "touchstart", "keydown", "pointerdown", "scroll"])
            window.addEventListener(type, () => (tl.progress(1), finish()), { once: true, passive: true, signal: skip.signal });
          // Heavy work happens while the pillars still cover the screen, but a slow font or GPU must not hold it.
          const max = (s: number) => new Promise<void>((r) => setTimeout(r, s * 1000));
          const drawn = new Promise<void>((r) => (drawnRef.current = r));
          Promise.all([
            Promise.race([document.fonts.ready, max(INTRO.fontMax)]),
            tier === "full" && Promise.race([drawn, max(INTRO.shaderMax)]),
          ]).then(() => {
            // Ready before the letters are sharp: carry on from where the CSS animation is, without a jump.
            marks.forEach((m) => {
              const { opacity, filter } = getComputedStyle(m);
              gsap.set(m, { animation: "none", opacity, filter });
            });
            if (!done) tl.play();
          });
        } else {
          document.fonts.ready.then(() => revealText(gsap.timeline(), 0));
        }
      }

      // Pause the shader and the glint loops while the hero is off-screen.
      ScrollTrigger.create({
        trigger: section,
        start: "top bottom",
        end: "bottom top",
        onToggle: (self) => {
          heroState.visible = self.isActive;
          section.toggleAttribute("data-offscreen", !self.isActive);
        },
      });
      if (tier === "still") return;

      // M-05…M-08: hero zoom.
      const tl = gsap.timeline({
        defaults: { ease: "none", duration: 1 },
        scrollTrigger: {
          trigger: section,
          start: "top top",
          end: "bottom bottom",
          scrub: SCRUB,
        },
      });
      q("[data-col]").forEach((col) =>
        tl.to(col, { yPercent: Number((col as HTMLElement).dataset.col) }, 0),
      );
      tl.to(
        q("[data-hero-text]"),
        { y: () => -0.3 * window.innerHeight, opacity: 0, duration: 0.5 },
        0,
      );
      if (tier === "full") tl.to(heroState, { zoom: 1 }, 0);
      tl.fromTo(q("[data-core]"), { scale: 1 }, { scale: 16 }, 0);

      if (tier === "full") {
        const onMove = (e: PointerEvent) => {
          heroState.target.x = e.clientX / window.innerWidth;
          heroState.target.y = Math.min(
            0.6,
            1 - e.clientY / window.innerHeight,
          );
        };
        window.addEventListener("pointermove", onMove, { passive: true, signal: ac.signal });
        // Without the intro, load three.js only after the page is idle, so it never competes with LCP (M-03).
        // With it, the pillars are waiting for the shader: start now.
        const start = () =>
          "requestIdleCallback" in window
            ? requestIdleCallback(() => setShader("on"))
            : setTimeout(() => setShader("on"), 300);
        if (introPlays) setShader("on");
        else if (document.readyState === "complete") start();
        else window.addEventListener("load", start, { once: true });
      }
      return () => ac.abort();
    },
    { scope: ref },
  );

  const columns = (cols: typeof COLUMNS, className: string) => (
    <div
      aria-hidden
      className={`pointer-events-none absolute inset-0 ${className}`}
    >
      {cols.map((c, i) => (
        <div
          key={i}
          data-col={c.drop}
          className="absolute bottom-0 border-t border-[color-mix(in_srgb,var(--fg)_30%,transparent)] bg-surface"
          style={{
            left: `${(i * 100) / cols.length}%`,
            width: `calc(${100 / cols.length}% + 1px)`,
            height: `${c.h}svh`,
          }}
        >
          <span
            className="glint"
            data-loop={LOOPING.has(i) ? "" : undefined}
            style={{
              ["--glint-d" as string]: `${6 + ((i * 7) % 5)}s`,
              ["--glint-x" as string]: `calc(${100 / cols.length}vw - 80px)`,
              left: LOOPING.has(i) ? 0 : "35%",
            }}
          />
        </div>
      ))}
    </div>
  );

  return (
    <section
      ref={ref}
      id="top"
      data-tone="base"
      aria-labelledby="hero-name"
      className="hero track track-hero bg-surface"
    >
      <div className="sticky-frame">
        {/* Back layer: static frame (lite/still/no WebGL), CSS core (lite), shader (full). */}
        <div aria-hidden className="absolute inset-0">
          {/* eslint-disable-next-line @next/next/no-img-element -- decorative, sized by CSS, both themes ship */}
          <img
            src="/hero-fallback-dark.avif"
            alt=""
            className="absolute inset-0 size-full object-cover in-data-[theme=day]:hidden"
            fetchPriority="low"
          />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/hero-fallback-light.avif"
            alt=""
            className="absolute inset-0 hidden size-full object-cover in-data-[theme=day]:block"
            fetchPriority="low"
          />
          <div
            data-core
            className="absolute bottom-[calc(26svh-9vmax)] left-1/2 -ml-[9vmax] size-[18vmax] rounded-full bg-[radial-gradient(circle,var(--accent)_0%,color-mix(in_srgb,var(--accent)_45%,transparent)_35%,transparent_70%)] in-data-[motion=still]:hidden"
          />
          {shader === "on" && (
            <HeroShader onFallback={() => setShader("failed")} onDrawn={onDrawn} />
          )}
        </div>

        {columns(COLUMNS, "hidden sm:block")}
        {columns(COLUMNS_SM, "sm:hidden")}

        <div
          data-hero-text
          className="container-x relative flex flex-col items-center pt-[max(18svh,120px)] text-center"
        >
          {label && (
            <p data-hero-reveal data-hero-item className="label text-accent">
              {label}
            </p>
          )}
          <h1
            id="hero-name"
            data-hero-reveal
            data-hero-name
            className={`${NAME_TYPE} mt-5 max-w-[6em] text-wrap sm:max-w-none sm:whitespace-nowrap`}
          >
            {/* Phones: 6em fits "Dimas Jati" (~4.4em) but not the whole name, so "Satria" drops to line 2. sm+ (iPad up): one line. */}
            <KineticText>{NAME}</KineticText>
          </h1>
          <p
            data-hero-reveal
            data-hero-item
            className="mt-6 max-w-[34ch] text-[clamp(18px,1.6vw,24px)] leading-snug text-balance"
          >
            <Accent text={statement} />
          </p>
          <div
            data-hero-reveal
            data-hero-item
            className="mt-8 flex flex-wrap items-center justify-center gap-3"
          >
            <a href="#work" className="pill pill-accent">
              {t("viewWork")}
            </a>
            {cv[0] && (
              <a href={cvHref(cv[0])} className="pill pill-ghost" data-track="cv">
                {cvLabel(t("downloadCv"), cv[0], locale)} <span aria-hidden>↓</span>
              </a>
            )}
            {/* The other language stays one quiet click away, so the main button never needs a pop-up. */}
            {cv.slice(1).map((l) => (
              <a key={l} href={cvHref(l)} className="label link-underline text-muted" data-track="cv" aria-label={`${t("downloadCv")}: ${nav(l === "id" ? "cvId" : "cvEn")}`}>
                {l.toUpperCase()} ↓
              </a>
            ))}
          </div>
        </div>

        <div
          data-hero-text
          className="label container-x absolute inset-x-0 bottom-6 flex items-center justify-end text-muted"
        >
          <span aria-hidden data-scroll-hint className="hidden sm:inline">
            {t("scroll")} ↓
          </span>
        </div>
      </div>
      <HeroIntro mark={INITIALS} markClass={NAME_TYPE} />
    </section>
  );
}
