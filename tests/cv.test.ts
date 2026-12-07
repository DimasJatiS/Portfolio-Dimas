import { describe, expect, it } from "vitest";
import { cvHref, cvLabel, cvLangs } from "@/lib/cv";

describe("cv", () => {
  it("offers the page language first", () => {
    expect(cvLangs({ cvUrl: "a", cvIdUrl: "b" }, "en")).toEqual(["en", "id"]);
    expect(cvLangs({ cvUrl: "a", cvIdUrl: "b" }, "id")).toEqual(["id", "en"]);
  });
  it("falls back to whatever is uploaded", () => {
    expect(cvLangs({ cvUrl: "a" }, "id")).toEqual(["en"]);
    expect(cvLangs({}, "en")).toEqual([]);
  });
  it("labels and links each language", () => {
    expect(cvLabel("Unduh CV", "en", "id")).toBe("Unduh CV (EN)");
    expect(cvLabel("Unduh CV", "id", "id")).toBe("Unduh CV");
    expect(cvHref("id")).toBe("/cv.pdf?lang=id");
    expect(cvHref("en")).toBe("/cv.pdf");
  });
});
