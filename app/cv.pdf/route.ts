import { getContent } from "@/lib/content/get";

export const revalidate = 3600;

/** `/cv.pdf` (PRD §7.1): the CV uploaded in Sanity siteSettings, as a download. `?lang=id` serves the Indonesian one, falling back to English. */
export async function GET(req: Request) {
  const { settings } = await getContent("en");
  const id = new URL(req.url).searchParams.get("lang") === "id";
  const url = id ? (settings.cvIdUrl ?? settings.cvUrl) : (settings.cvUrl ?? settings.cvIdUrl);
  if (!url) return new Response("CV not published yet", { status: 404 });
  const name = url === settings.cvIdUrl ? "Dimas-Jati-Satria-CV-ID.pdf" : "Dimas-Jati-Satria-CV.pdf";
  return Response.redirect(`${url}?dl=${name}`, 307);
}
