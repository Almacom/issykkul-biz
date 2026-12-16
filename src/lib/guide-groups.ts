/**
 * Sub-sections of a guide section page: article cards are shown under these headings (texts guide.groups.<key>).
 * An article goes to the first group whose pattern matches its path; the last group (no pattern) takes the rest.
 * `first` paths go to the top of their group (e.g. the hot springs overview).
 */
export type GuideGroup = { key: string; match?: RegExp; first?: string[] };

export const GUIDE_GROUPS: Record<string, GuideGroup[]> = {
  "guide/ekskursii": [
    { key: "gorges", match: /ushiele(?!-altyn-arashan)|ozero-ala-kul/ },
    {
      key: "springs",
      match: /gorjach|istochnik|thermal|ak-bermet|altyn-arashan/,
      first: ["/guide/ekskursii/gorjachie-istochniki-issyk-kulja"],
    },
    { key: "museums", match: /muzei|petroglif|ruh-ordo|park-|zoopark/ },
    { key: "water", match: /rybalka|morskie|daiving/ },
    { key: "other" },
  ],
};

export function groupArticles<T extends { path: string }>(section: string, list: T[]): { key: string; items: T[] }[] | null {
  const groups = GUIDE_GROUPS[section];
  if (!groups) return null;
  const out = groups.map((g) => ({ key: g.key, items: [] as T[] }));
  for (const a of list) {
    const i = groups.findIndex((g) => !g.match || g.match.test(a.path));
    out[i < 0 ? out.length - 1 : i].items.push(a);
  }
  groups.forEach((g, i) => {
    if (g.first) out[i].items.sort((a, b) => Number(g.first!.includes(b.path)) - Number(g.first!.includes(a.path)));
  });
  return out.filter((g) => g.items.length);
}
