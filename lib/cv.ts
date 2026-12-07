export type CvLang = "en" | "id";

/** CV languages on offer, the page's language first; [] when no CV is uploaded. */
export function cvLangs(s: { cvUrl?: string; cvIdUrl?: string }, locale: string): CvLang[] {
  const langs: CvLang[] = [];
  if (s.cvUrl) langs.push("en");
  if (s.cvIdUrl) langs.push("id");
  return locale === "id" ? langs.reverse() : langs;
}

export const cvHref = (lang: CvLang) => (lang === "id" ? "/cv.pdf?lang=id" : "/cv.pdf");

/** Names the language only when it differs from the page's, e.g. "Unduh CV (EN)" on an Indonesian page. */
export const cvLabel = (base: string, lang: CvLang, locale: string) => (lang === locale ? base : `${base} (${lang.toUpperCase()})`);
