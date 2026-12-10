/** Every kind of page on the site. Case studies and activities share one template each. */
export const pages = [
  { name: "home", path: "/" },
  { name: "home-id", path: "/id" },
  { name: "work index", path: "/work" },
  { name: "case study", path: "/work/siakad" },
  { name: "activities index", path: "/activities" },
  { name: "activity", path: "/activities/pimnas-39" },
] as const;
