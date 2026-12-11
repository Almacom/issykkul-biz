import type { StaySummary, StayType } from "./content";

/** Category landing pages that replace the old catalog sections (keep their SEO text). */
/** byPrice: cheapest first. ownText: the old page's text was about agency services, show a short new intro instead. */
export const LANDINGS: Record<string, { types?: StayType[]; village?: string; useRelated?: boolean; byPrice?: boolean; ownText?: boolean }> = {
  "chastnyy-sektor": { types: ["guest"] },
  pansionaty: { types: ["pansionat"] },
  "mini-pansionaty": { types: ["minipansionat"] },
  oteli: { types: ["hotel"] },
  kottedzhi: { types: ["cottage"] },
  kvartiry: { types: ["apartment"] },
  sanatorii: { types: ["sanatorium"] },
  "tsentry-otdykha": { types: ["resort"] },
  "oteli-v-bosteri": { types: ["hotel", "pansionat", "minipansionat"], village: "bosteri" },
  "oteli-v-cholpon-ate": { types: ["hotel", "pansionat", "minipansionat"], village: "cholpon-ata" },
  "gostevye-doma-v-cholpon-ate": { types: ["guest"], village: "cholpon-ata" },
  "vse-vklyucheno": { useRelated: true },
  tseny: { byPrice: true, ownText: true },
};

export function landingStays(slug: string, all: StaySummary[], related: string[]): StaySummary[] {
  const l = LANDINGS[slug];
  if (!l) return [];
  if (l.useRelated && related.length) {
    const bySlug = new Map(all.map((s) => [s.slug, s]));
    return related.map((r) => bySlug.get(r)).filter((s): s is StaySummary => !!s);
  }
  const list = all.filter((s) => (!l.types || l.types.includes(s.type)) && (!l.village || s.village === l.village));
  return l.byPrice ? list.sort((a, b) => (a.priceFrom ?? Infinity) - (b.priceFrom ?? Infinity)) : list;
}
