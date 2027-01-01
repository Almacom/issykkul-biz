/** Year of the build: titles move on by themselves on 1 January after the next build. */
export const YEAR = new Date().getFullYear();

/**
 * Titles and descriptions of migrated pages say «цены 2026», «на 2026 год», «в 2026 году» (the old site bumped them
 * every year). Only these phrases, in titles and descriptions, move to the current year; real dates in texts, prices
 * a host wrote and seasons like «2026–2027» stay as they are.
 */
export function freshYear<T extends string | null | undefined>(s: T): T {
  if (!s) return s;
  return s.replace(/((?:[Цц]ен(?:а|ы|и|ам)?)(?:\s+на)?\s+|(?:^|\s)(?:на|в|Экскурсии|prices(?:\s+for)?|in)\s+)(20\d\d)(?![\d–\-\/])/g,
    (m, pre: string, y: string) => (+y < YEAR && +y >= YEAR - 3 ? pre + YEAR : m)) as T;
}
