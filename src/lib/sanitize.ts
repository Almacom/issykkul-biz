/**
 * Allow-list HTML cleaner for text edited in the dashboard (page bodies, stay descriptions).
 * Keeps simple formatting, links, images and tables; drops scripts, styles, event handlers and javascript: URLs.
 */
const TAGS = new Set(["p", "br", "b", "strong", "i", "em", "u", "s", "h2", "h3", "h4", "ul", "ol", "li", "a", "img", "blockquote",
  "table", "thead", "tbody", "tr", "th", "td", "hr", "div", "span", "iframe"]);
const ATTRS: Record<string, string[]> = { a: ["href", "title"], img: ["src", "alt", "class"], iframe: ["src", "width", "height", "allowfullscreen"], td: ["colspan", "rowspan"], th: ["colspan", "rowspan"] };

const EMBED = /^https:\/\/((www\.)?youtube(-nocookie)?\.com\/embed\/|www\.google\.com\/maps\/embed\?|maps\.google\.com\/maps\?[^"]*output=embed)/;
const safeUrl = (u: string, tag: string) => {
  const v = u.trim();
  if (/^(javascript|data|vbscript):/i.test(v)) return null;
  // embeds only: YouTube video and Google maps
  if (tag === "iframe" && !EMBED.test(v)) return null;
  return v;
};

export function sanitizeHtml(html: string): string {
  return (html ?? "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(script|style|object|embed|form|input|button|select|textarea)\b[\s\S]*?<\/\1>/gi, "")
    .replace(/<iframe\b(?![^>]*(youtube(-nocookie)?\.com\/embed\/|google\.com\/maps))[^>]*>[\s\S]*?<\/iframe>/gi, "")
    .replace(/<\/?([a-z0-9]+)\b([^>]*)>/gi, (m, tagRaw: string, attrs: string) => {
      const tag = tagRaw.toLowerCase();
      if (!TAGS.has(tag)) return "";
      if (m.startsWith("</")) return `</${tag}>`;
      const keep: string[] = [];
      for (const a of attrs.matchAll(/([a-z-]+)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/gi)) {
        const name = a[1].toLowerCase();
        const val = a[3] ?? a[4] ?? a[5] ?? "";
        if (!(ATTRS[tag] ?? []).includes(name)) continue;
        // class only for the photo float markers (text wraps around the photo)
        if (name === "class" && !/^img-(left|right)$/.test(val)) continue;
        const v = name === "href" || name === "src" ? safeUrl(val, tag) : val;
        if (v !== null) keep.push(`${name}="${v.replace(/"/g, "&quot;")}"`);
      }
      if (tag === "iframe" && !keep.some((k) => k.startsWith("src="))) return "";
      return `<${tag}${keep.length ? " " + keep.join(" ") : ""}${tag === "br" || tag === "img" || tag === "hr" ? " /" : ""}>`;
    });
}
