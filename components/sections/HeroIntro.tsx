import { COLUMNS, COLUMNS_SM } from "@/lib/hero-columns";
import { introDrop, introGroup } from "@/lib/motion/intro";

// M-00: full-height copies of the hero columns. Same left/width/border as the real ones, so when
// each lands at translateY(--drop) the handoff is invisible. Shown by CSS only on data-intro="play".
// `mark` (the name's initials) waits in the middle as the loading indicator, then glides to its place in the
// name. `markClass` is the name's own type, so each letter lands at its exact size.
export function HeroIntro({ mark, markClass }: { mark: string[]; markClass: string }) {
  const set = (cols: typeof COLUMNS, name: "lg" | "sm", className: string) => (
    <div data-intro-set={name} className={`absolute inset-0 ${className}`}>
      {cols.map((c, i) => (
        <div
          key={i}
          data-intro-col={introGroup(i, cols.length)}
          data-h={c.h}
          className="absolute top-0 h-[100svh] border-t border-[color-mix(in_srgb,var(--fg)_30%,transparent)] bg-surface"
          style={{
            left: `${(i * 100) / cols.length}%`,
            width: `calc(${100 / cols.length}% + 1px)`,
            ["--drop" as string]: `${introDrop(c.h)}svh`,
          }}
        >
          <span className="glint intro-glint" />
        </div>
      ))}
    </div>
  );
  return (
    <div
      aria-hidden
      className="hero-intro pointer-events-none fixed inset-x-0 top-0 z-[55] h-[100svh] overflow-clip"
    >
      {set(COLUMNS, "lg", "hidden sm:block")}
      {set(COLUMNS_SM, "sm", "sm:hidden")}
      <div className={`intro-mark absolute inset-0 flex items-center justify-center ${markClass}`}>
        {mark.map((letter, i) => (
          <span key={i} data-intro-mark className="inline-block" style={{ animationDelay: `${i * 0.18}s` }}>
            {letter}
          </span>
        ))}
      </div>
    </div>
  );
}
