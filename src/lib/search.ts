/**
 * Name search that ignores case, "ё" and the alphabet: «Ямайка», "yamaika" and "jamaica"-like spellings
 * are compared through one Latin transliteration.
 */
const TR: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "e", ж: "zh", з: "z", и: "i", й: "y", к: "k", л: "l", м: "m",
  н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "h", ц: "ts", ч: "ch", ш: "sh", щ: "sch",
  ъ: "", ы: "y", ь: "", э: "e", ю: "yu", я: "ya", ө: "o", ү: "u", ң: "n",
};

/** Lower-case Latin skeleton: letters and digits only; й/y/j → i, kh → h, w → v, c → k so spellings meet halfway. */
export function searchKey(s: string): string {
  return [...s.toLowerCase()].map((c) => TR[c] ?? c).join("")
    .replace(/[^a-z0-9]+/g, "")
    .replace(/kh/g, "h").replace(/x/g, "ks").replace(/c(?!h)/g, "k").replace(/w/g, "v").replace(/[jy]/g, "i");
}

export function matches(query: string, ...fields: (string | null | undefined)[]): boolean {
  const q = searchKey(query);
  if (!q) return true;
  return fields.some((f) => f && searchKey(f).includes(q));
}
