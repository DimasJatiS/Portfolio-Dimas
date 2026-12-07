"use client";

import { useLocale, useTranslations } from "next-intl";
import { useRef } from "react";
import { SEA_TOP, SUN_W, Sunrise } from "@/components/artwork/Sunrise";
import { SunReflection } from "@/components/artwork/SunReflection";
import { ContactForm } from "@/components/forms/ContactForm";
import { CopyButton } from "@/components/ui/CopyButton";
import { Section } from "@/components/ui/Section";
import type { Settings } from "@/lib/content/types";
import { cvHref, cvLabel, cvLangs } from "@/lib/cv";
import { gsap, getTier, SCRUB, useGSAP } from "@/lib/motion/gsap";

type Props = {
  label: string;
  panel: boolean;
  settings: Settings;
  /** live = keys present; note = dev without keys; hidden = production without keys. */
  form: { mode: "live"; siteKey: string } | { mode: "note" | "hidden" };
};

export function Contact({ label, panel, settings, form }: Props) {
  const t = useTranslations("contact");
  const a11y = useTranslations("a11y");
  const locale = useLocale();
  const ref = useRef<HTMLDivElement>(null);
  const seaRef = useRef<HTMLDivElement>(null);

  // M-29: the sun rises behind the horizon; the horizon lines stay put. Held 80vh in `full`.
  useGSAP(
    () => {
      const tier = getTier();
      if (tier === "still") return;
      const sun = ref.current!.querySelector("[data-sun]");
      const full = tier === "full";
      // The reflection follows the sun: it unrolls down from the horizon as the disc rises, and its
      // lower part (behind the form) continues as it scrolls in. Clip only, so the halves stay aligned.
      gsap.fromTo(
        ref.current!.querySelector("[data-reflect-top]"),
        { clipPath: "inset(0 0 100% 0)" },
        {
          clipPath: "inset(0 0 0% 0)",
          ease: "none",
          scrollTrigger: {
            trigger: ref.current,
            start: "top bottom",
            end: full ? "bottom bottom" : "top top",
            scrub: SCRUB,
          },
        },
      );
      const sea = seaRef.current!;
      gsap.fromTo(
        sea,
        { clipPath: "inset(0 0 100% 0)" },
        {
          clipPath: "inset(0 0 0% 0)",
          ease: "none",
          scrollTrigger: {
            trigger: sea,
            start: "top bottom",
            end: "top 60%",
            scrub: SCRUB,
          },
        },
      );
      // Rises while the intro scrolls in; in `full` it finishes inside the 80vh sticky hold.
      gsap.fromTo(
        sun,
        { yPercent: 100 },
        {
          yPercent: full ? 45 : 0,
          ease: "none",
          scrollTrigger: {
            trigger: ref.current,
            start: "top bottom",
            end: "top top",
            scrub: SCRUB,
          },
        },
      );
      if (full)
        gsap.fromTo(
          sun,
          { yPercent: 45 },
          {
            yPercent: 0,
            ease: "none",
            immediateRender: false,
            scrollTrigger: {
              trigger: ref.current,
              start: "top top",
              end: "bottom bottom",
              scrub: SCRUB,
            },
          },
        );
    },
    { scope: ref },
  );

  const links = [
    settings.linkedin && {
      href: settings.linkedin,
      label: "LinkedIn",
      track: "linkedin",
    },
    settings.github && {
      href: settings.github,
      label: "GitHub",
      track: "github",
    },
  ].filter(Boolean) as { href: string; label: string; track: string }[];

  return (
    <Section id="contact" tone="base" panel={panel} label={label}>
      <div ref={ref} className="track track-sun">
        <div className="sticky-frame container-x flex flex-col pt-10">
          {/* Phones: "something." is ~7.35em wide, so size = (100vw - 32px gutter) / 7.4 keeps it inside from 320px up. */}
          <h3 className="display text-[clamp(36px,calc(13.5vw-4.5px),184px)] leading-[0.9] sm:text-[clamp(56px,11vw,184px)]">
            <span className="block">{t("title")}</span>
            <span className="block">
              <span className="accent-word">{t("titleAccent")}</span>.
            </span>
          </h3>
          {/* Phones: a full-height frame left a big gap above the sun, so it follows the title there. */}
          <Sunrise className="mt-12 sm:mt-auto sm:pt-10" />
        </div>
      </div>
      <div className="relative">
        {/* Background: the rest of the sun's reflection, behind the form. Absolute, so the form
            keeps its place right under the hairlines; the lines thin out and vanish on their own. */}
        <div
          aria-hidden
          ref={seaRef}
          className="container-x pointer-events-none absolute inset-x-0 top-0"
        >
          <SunReflection sun={SUN_W} skip={SEA_TOP} />
        </div>
        <div id="contact-form" className="container-x relative grid gap-16 pb-[clamp(64px,10vh,120px)] lg:grid-cols-12">
          <div className="lg:col-span-7">
            {form.mode === "live" && <ContactForm siteKey={form.siteKey} />}
            {form.mode === "note" && (
              <p className="rounded-xl border border-dashed border-line p-5 text-muted">
                {t("notConfigured")}
              </p>
            )}
          </div>
          <div className="flex flex-col gap-5 lg:col-span-4 lg:col-start-9">
            {settings.email && (
              <div>
                <p className="label text-muted">{t("email")}</p>
                <div className="mt-2 flex flex-wrap items-center gap-3">
                  <a
                    href={`mailto:${settings.email}`}
                    className="link-underline text-[clamp(20px,2vw,28px)]"
                    data-track="email"
                  >
                    {settings.email}
                  </a>
                  <CopyButton
                    value={settings.email}
                    label={t("copy")}
                    done={t("copied")}
                  />
                </div>
              </div>
            )}
            {links.map((l) => (
              <a
                key={l.href}
                href={l.href}
                target="_blank"
                rel="noreferrer"
                className="link-underline w-fit text-xl"
                data-track={l.track}
              >
                {l.label} ↗
                <span className="sr-only"> ({a11y("external")})</span>
              </a>
            ))}
            {cvLangs(settings, locale).map((l) => (
              <a
                key={l}
                href={cvHref(l)}
                className="link-underline w-fit text-xl"
                data-track="cv"
              >
                {cvLabel("CV", l, locale)} ↓
              </a>
            ))}
          </div>
        </div>
      </div>
    </Section>
  );
}
