/**
 * The FAQ page (/faq) as categories of questions, like booking.com's help: a category is an <h2> followed by <h3>
 * questions; everything up to the next heading is the answer. Other <h2> (e.g. the visa country lists) stay inside
 * the answer as <h4>. Works on the migrated text and on edits made in /admin → «Страницы».
 */
export interface FaqItem { id: string; q: string; html: string; text: string }
export interface FaqCat { id: string; title: string; icon: string; items: FaqItem[] }

const ENT: Record<string, string> = { nbsp: " ", quot: "\"", laquo: "«", raquo: "»", ndash: "–", mdash: "—", ldquo: "“", rdquo: "”", amp: "&", apos: "'", lt: "<", gt: ">" };
export const plain = (h: string) =>
  h.replace(/<[^>]+>/g, " ").replace(/&(#\d+|[a-z]+);/gi, (m, e: string) => (e[0] === "#" ? String.fromCharCode(Number(e.slice(1))) : ENT[e.toLowerCase()] ?? m))
    .replace(/\s+/g, " ").trim();

const ICONS: [RegExp, string][] = [
  [/брон|прожив|жиль/i, "🏠"], [/документ|виз|въезд/i, "🛂"], [/трансфер|такси|добрат/i, "🚕"], [/лечен|санатор/i, "💊"],
  [/экскурс/i, "🧭"], [/безопас/i, "🛡️"], [/связь|интернет/i, "📶"], [/питан|валют|вещ/i, "💵"], [/озеро|пляж|погод/i, "🌊"],
  [/насеком|живот/i, "🐾"], [/язык/i, "🗣️"],
];

export function parseFaq(html: string): { intro: string; cats: FaqCat[] } {
  const heads = [...html.matchAll(/<h([23])[^>]*>([\s\S]*?)<\/h\1>/gi)].map((m) => ({ level: Number(m[1]), text: plain(m[2]), start: m.index!, end: m.index! + m[0].length }));
  let intro = html.slice(0, heads[0]?.start ?? html.length);
  const cats: FaqCat[] = [];
  let item: FaqItem | null = null;
  const add = (s: string) => { if (item) item.html += s; else intro += s; };
  heads.forEach((h, i) => {
    const body = html.slice(h.end, heads[i + 1]?.start ?? html.length);
    const isCat = h.level === 2 && heads[i + 1]?.level === 3;
    if (isCat && h.text) {
      cats.push({ id: `c${cats.length + 1}`, title: h.text, icon: ICONS.find(([re]) => re.test(h.text))?.[1] ?? "❓", items: [] });
      item = null;
      add(body);
    } else if (h.level === 3 && cats.length && h.text) {
      const cat = cats[cats.length - 1];
      item = { id: `${cat.id}q${cat.items.length + 1}`, q: h.text, html: "", text: "" };
      cat.items.push(item);
      add(body);
    } else {
      add(`<h4>${h.text}</h4>${body}`);
    }
  });
  for (const c of cats) for (const it of c.items) it.text = plain(it.html).toLowerCase().slice(0, 4000);
  return { intro, cats: cats.filter((c) => c.items.length) };
}
