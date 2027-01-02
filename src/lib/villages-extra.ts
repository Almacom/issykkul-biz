/**
 * Villages added after the migration (the old site's list is public/content/villages.json, generated — never edit it).
 * Merged by getVillages() and by the dashboard forms that fetch villages.json.
 */
export const EXTRA_VILLAGES = [
  // Sovetskoe (Ak-Suu district), on the way to the Jyrgalan valley: ~11 km (18 min by car) to the Ala-Too Resort ski area (owner, Jan 2027)
  { slug: "sovetskoe", name: { ru: "Советское (11 км до «Ала-Тоо Резорт»)", en: "Sovetskoe (11 km to Ala-Too Resort)", ky: "Советское («Ала-Тоо Резортко» 11 км)" }, shore: "e" as const },
  // Jyrgalan (Jyrgalang) village in the Jyrgalan valley, where the Ala-Too Resort ski area is (Beymaral Lodge, owner, Jan 2027)
  { slug: "jyrgalan", name: { ru: "Жыргалан («Ала-Тоо Резорт»)", en: "Jyrgalan (Ala-Too Resort)", ky: "Жыргалаң («Ала-Тоо Резорт»)" }, shore: "e" as const },
];

export function withExtraVillages<T extends { slug: string }>(xs: T[]): T[] {
  const have = new Set(xs.map((x) => x.slug));
  return [...xs, ...(EXTRA_VILLAGES.filter((v) => !have.has(v.slug)) as unknown as T[])];
}
