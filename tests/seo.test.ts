import { describe, expect, it } from "vitest";
import robots from "@/app/robots";
import { SITE_URL } from "@/lib/config/site";
import { resolveContent } from "@/lib/content/resolve";
import { seed } from "@/lib/content/seed";
import { personJsonLd } from "@/lib/seo/jsonld";

// The domain visitors land on; every other host redirects here, so crawlers must be sent here too.
const PRODUCTION = "https://www.dimasjatis.dev";

describe("production domain", () => {
  it("is the default site URL", () => expect(SITE_URL).toBe(PRODUCTION));
  it("hosts the sitemap named in robots.txt", () => expect(robots().sitemap).toBe(`${PRODUCTION}/sitemap.xml`));
  it("is the Person URL in the structured data", () => {
    expect(personJsonLd(resolveContent(seed, "en").settings, "x").url).toBe(PRODUCTION);
  });
});
