#!/usr/bin/env python3
"""
Translate the site's Russian content (stays, text pages) into English and Kyrgyz with Claude Haiku
through the Message Batches API (half price, results within about an hour).

    python scripts/translate/translate.py --dry-run              # count what is left, estimate the cost
    python scripts/translate/translate.py --only adilet,o-nas    # a trial on a few files
    python scripts/translate/translate.py                        # everything not translated yet

Needs ANTHROPIC_API_KEY (a GitHub Actions secret: .github/workflows/translate.yml runs this).

Output, read by src/lib/i18n-content.ts:
  public/i18n/<locale>/strings.json         short strings (titles, room names, amenities): {russian: translation}
  public/i18n/<locale>/<kind>/<file>.json   long texts of one page (HTML): {hash(russian): translation}
Translations are keyed by the Russian text, so a page edited later simply shows Russian again
until the next run translates the new text. Reruns only send what is missing.
Owner edits from the dashboard (Supabase listings and page_overrides) are translated too.
"""
import argparse, json, os, re, sys, time, urllib.request
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kycheck  # noqa: E402

REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
CONTENT = os.path.join(REPO, "public", "content")
OUT = os.path.join(REPO, "public", "i18n")
MODEL = "claude-haiku-5-5"
LOCALES = {"en": "English", "ky": "Kyrgyz (Cyrillic script)"}
PRICE_IN, PRICE_OUT = 0.10 / 2, 0.50 / 2  # $ per million tokens, batch discount included

# which fields are translated: must match src/lib/i18n-content.ts
STAY_FIELDS = ["h1", "seoTitle", "seoDescription", "descriptionHtml", "foodHtml", "priceNote",
               "rooms[].name", "rooms[].description", "rooms[].prices[].period", "rooms[].prices[].per",
               "albums[].title", "info.location[].name", "info.locationNote", "info.rooms[].name", "info.rooms[].value",
               "info.roomsNote", "info.free[]", "info.paid[].name", "info.paid[].text"]
ARTICLE_FIELDS = ["h1", "seoTitle", "seoDescription", "html", "faq[].q", "faq[].a", "albums[].title"]
INDEX_FIELDS = ["[].h1", "[].seoTitle", "[].seoDescription", "[].excerpt"]

SUPABASE_URL = "https://khsashrpjnbiywhshlan.supabase.co"


def fnv(s: str) -> str:
    """FNV-1a 32 over UTF-8 + length; same function as hashText() in i18n-content.ts."""
    h = 0x811C9DC5
    for b in s.encode("utf-8"):
        h ^= b
        h = (h * 0x01000193) & 0xFFFFFFFF
    return f"{h:08x}_{len(s)}"


def is_short(s: str) -> bool:
    return len(s) <= 300 and "<" not in s and "\n" not in s


def has_text(s: str) -> bool:
    return bool(re.search(r"[А-Яа-яЁё]", re.sub(r"<[^>]+>", "", s)))


def walk(obj, path: str):
    """Yield the strings at a field path like 'rooms[].prices[].period' or 'info.free[]'."""
    parts = re.findall(r"[^.\[\]]+|\[\]", path)

    def go(o, i):
        if i == len(parts):
            if isinstance(o, str):
                yield o
            return
        p = parts[i]
        if p == "[]":
            for x in o if isinstance(o, list) else []:
                yield from go(x, i + 1)
        elif isinstance(o, dict) and p in o:
            yield from go(o[p], i + 1)

    yield from go(obj, 0)


def load(path, default=None):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (FileNotFoundError, json.JSONDecodeError):
        return default


def save(path, obj):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"), sort_keys=True)


def supabase(path):
    """Published owner edits; the publishable key is public (RLS)."""
    key = os.environ.get("SUPABASE_KEY") or read_publishable_key()
    try:
        req = urllib.request.Request(f"{SUPABASE_URL}/rest/v1/{path}", headers={"apikey": key, "Authorization": f"Bearer {key}"})
        with urllib.request.urlopen(req, timeout=20) as r:
            return json.load(r)
    except Exception as e:  # the site works without them
        print(f"  ! Supabase {path.split('?')[0]}: {e}")
        return []


def read_publishable_key():
    src = open(os.path.join(REPO, "src", "lib", "supabase-config.ts"), encoding="utf-8").read()
    m = re.search(r"sb_publishable_[A-Za-z0-9_-]+", src)
    return m.group(0) if m else ""


def sources(only):
    """(overlay file, list of Russian strings) for every page."""
    out = []
    want = lambda stem: not only or stem in only
    idx = load(os.path.join(CONTENT, "articles", "index.json"), [])
    out.append(("strings", [s for f in INDEX_FIELDS for s in walk(idx, f)] if not only else
                [s for a in idx if want(a["path"].strip("/").replace("/", "__")) for f in ("h1", "seoTitle", "seoDescription", "excerpt") for s in walk(a, f)]))
    for name in sorted(os.listdir(os.path.join(CONTENT, "articles"))):
        stem = name[:-5]
        if name == "index.json" or not want(stem):
            continue
        a = load(os.path.join(CONTENT, "articles", name), {})
        out.append((f"articles/{stem}", [s for f in ARTICLE_FIELDS for s in walk(a, f)]))
    for name in sorted(os.listdir(os.path.join(CONTENT, "stays"))):
        stem = name[:-5]
        if name == "index.json" or not want(stem):
            continue
        s = load(os.path.join(CONTENT, "stays", name), {})
        out.append((f"stays/{stem}", [x for f in STAY_FIELDS for x in walk(s, f)]))
    # owner edits in the dashboard
    for r in supabase("listings?select=slug,name,data&status=eq.published&kind=eq.stay&limit=5000"):
        if not want(r["slug"]):
            continue
        d = r.get("data") or {}
        texts = [t for t in (d.get("descriptionHtml"), d.get("description")) if t]
        texts += [x for x in d.get("free") or []] + [p.get("name", "") for p in d.get("paid") or []]
        for key in ("location", "roomStock"):
            texts += [v for row in d.get(key) or [] for v in (row.get("name", ""), row.get("value", ""))]
        texts += [t for t in (d.get("locationNote"), d.get("roomsNote")) if t]
        texts += [a.get("title", "") for a in d.get("albums") or []]
        for room in d.get("rooms") or []:
            texts += [room.get("name", ""), room.get("description", "")]
            texts += [v for p in room.get("prices") or [] for v in (p.get("period", ""), p.get("per", ""))]
        out.append((f"stays/{r['slug']}", texts))
    for o in supabase("page_overrides?select=path,h1,seo_title,seo_description,html,hidden"):
        stem = o["path"].strip("/").replace("/", "__")
        if o.get("hidden") or not want(stem):
            continue
        out.append((f"articles/{stem}", [t for t in (o.get("h1"), o.get("seo_title"), o.get("seo_description"), o.get("html")) if t]))
    return out


def chunks(html: str, size=5000):
    """Split long HTML after block-level closing tags so each request stays small."""
    if len(html) <= size:
        return [html]
    parts, cur = [], ""
    for piece in re.split(r"(?<=</p>)|(?<=</h2>)|(?<=</h3>)|(?<=</li>)|(?<=</tr>)|(?<=</div>)|(?<=<br>)|(?<=\n\n)", html):
        if cur and len(cur) + len(piece) > size:
            parts.append(cur)
            cur = ""
        cur += piece
    if cur:
        parts.append(cur)
    return parts


def system_prompt(lang):
    return f"""You translate a tourism website about Lake Issyk-Kul in Kyrgyzstan (guest houses, hotels, villages, beaches, excursions) from Russian into {lang}.
Write natural, friendly text for travellers, the way a local travel agency would.
- Keep every HTML tag and attribute exactly as it is (src, href, class, style, table structure). Translate only the visible text and alt/title attributes. The input may be a fragment with unclosed or unopened tags: keep them as they are, do not add or remove tags.
- Keep numbers, prices, phone numbers, e-mails and URLs unchanged. "сом" is the Kyrgyz currency: "som" in English, "сом" in Kyrgyz.
- Place names: {"Issyk-Kul, Cholpon-Ata, Bosteri, Karakol, Balykchy, Tamchy, Kara-Oi, Sary-Oi, Chok-Tal, Tamga, Kaji-Say, Bokonbaevo, Ananyevo, Tyup, Jety-Oguz, Bishkek, Almaty" if lang == "English" else "Ысык-Көл, Чолпон-Ата, Бостери, Каракол, Балыкчы, Тамчы, Кара-Ой, Сары-Ой, Чок-Тал, Тамга, Кажы-Сай, Боконбаев, Ананьево, Түп, Жети-Өгүз, Бишкек, Алматы"} and so on.
- Names of hotels and guest houses: {"transliterate them (Адилет → Adilet), keep the quotes" if lang == "English" else "keep them as they are"}.
- Answer with the translation only: no comments, no notes, no code fences.{KY_RULE if lang.startswith("Kyrgyz") else ""}"""


KY_RULE = """
- Write every Kyrgyz word only in Kyrgyz Cyrillic letters (а–я, ө, ү, ң). Never put Latin letters, Kazakh letters (қ, ғ, ә, һ, ұ, і) or other scripts inside a word. Latin is allowed only for brand names (WhatsApp, Telegram)."""


def tags(s):
    """Structural tags only: line breaks (<br>) are allowed to move, the model sometimes merges or splits lines."""
    return len(re.findall(r"<(?!/?br\b)[^>]+>", s, re.I))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--only", default="", help="comma-separated file names (adilet, guide__sela__bosteri, o-nas)")
    ap.add_argument("--locales", default="en,ky")
    ap.add_argument("--model", default="", help="model for this run (default: %s; a stronger one for texts it keeps getting wrong)" % MODEL)
    ap.add_argument("--max-requests", type=int, default=0, help="stop after this many requests (a safety cap)")
    args = ap.parse_args()
    only = {x.strip() for x in args.only.split(",") if x.strip()}
    locales = [l for l in args.locales.split(",") if l in LOCALES]

    src = sources(only)
    requests, plan = [], {}  # plan: custom_id -> (locale, kind, key, chunk no)
    long_parts = {}  # (locale, file, hash) -> number of chunks
    chars = 0
    for loc in locales:
        strings = load(os.path.join(OUT, loc, "strings.json"), {})
        short_todo = []
        for file, texts in src:
            have = load(os.path.join(OUT, loc, file + ".json"), {}) if file != "strings" else {}
            for t in dict.fromkeys(texts):
                if not t or not has_text(t):
                    continue
                # index fields (titles, excerpts) are looked up by their text in strings.json, whatever their length
                if is_short(t) or file == "strings":
                    if t not in strings and t not in short_todo:
                        short_todo.append(t)
                elif fnv(t) not in have and (loc, file, fnv(t)) not in long_parts:
                    parts = chunks(t)
                    long_parts[(loc, file, fnv(t))] = len(parts)
                    for i, part in enumerate(parts):
                        cid = f"{loc}-L{len(plan)}"
                        plan[cid] = (loc, "long", (file, fnv(t)), i)
                        requests.append((cid, loc, part, max(4000, len(part) * 2)))
                        chars += len(part)
        # short strings go 60 at a time as one JSON object
        for n in range(0, len(short_todo), 60):
            group = short_todo[n:n + 60]
            cid = f"{loc}-S{len(plan)}"
            plan[cid] = (loc, "short", group, 0)
            body = json.dumps({str(i): s for i, s in enumerate(group)}, ensure_ascii=False)
            requests.append((cid, loc, "Translate the values of this JSON object. Answer with the same JSON object (same keys), values translated, and nothing else.\n\n" + body,
                             max(4000, len(body) * 2)))
            chars += len(body)
        print(f"{loc}: {len(short_todo)} short strings, {sum(1 for k in long_parts if k[0] == loc)} long texts")

    if args.max_requests and len(requests) > args.max_requests:
        print(f"Capped at {args.max_requests} of {len(requests)} requests; run again for the rest.")
        requests = requests[: args.max_requests]
    # rough estimate: Russian ~2.6 characters per token, prompt ~350 tokens, output ≈ input
    tok = chars / 2.6 + 350 * len(requests)
    print(f"{len(requests)} requests, {chars:,} characters ≈ {tok / 1e6:.2f}M tokens in → est. ${tok / 1e6 * (PRICE_IN + PRICE_OUT * 1.3):.2f}")
    if args.dry_run or not requests:
        return

    import anthropic
    client = anthropic.Anthropic()
    systems = {loc: system_prompt(LOCALES[loc]) for loc in locales}
    batch = client.messages.batches.create(requests=[
        {"custom_id": cid, "params": {
            "model": args.model or MODEL, "max_tokens": min(max_tokens, 32000), "output_config": {"effort": "low"},
            "system": systems[loc], "messages": [{"role": "user", "content": text}]}}
        for cid, loc, text, max_tokens in requests
    ])
    print("Batch", batch.id)
    while True:
        batch = client.messages.batches.retrieve(batch.id)
        c = batch.request_counts
        print(f"  {batch.processing_status}: {c.processing} processing, {c.succeeded} done, {c.errored} errors", flush=True)
        if batch.processing_status == "ended":
            break
        time.sleep(60)

    source_of = {cid: text for cid, _, text, _ in requests}
    got_long, used_in, used_out, bad = {}, 0, 0, 0
    strings_new = {loc: {} for loc in locales}
    for res in client.messages.batches.results(batch.id):
        cid = res.custom_id
        if res.result.type != "succeeded":
            bad += 1
            print(f"  ! {cid}: {res.result.type}")
            continue
        msg = res.result.message
        used_in += msg.usage.input_tokens
        used_out += msg.usage.output_tokens
        text = "".join(b.text for b in msg.content if b.type == "text").strip()
        if msg.stop_reason != "end_turn":
            bad += 1
            print(f"  ! {cid}: stopped ({msg.stop_reason})")
            continue
        loc, kind, key, i = plan[cid]
        if kind == "short":
            try:
                data = json.loads(re.sub(r"^```(?:json)?\s*|\s*```$", "", text))
                for n, s in enumerate(key):
                    if isinstance(data.get(str(n)), str) and data[str(n)].strip():
                        v = data[str(n)].strip()
                        if loc == "ky":
                            v = kycheck.fix(v)
                            if kycheck.problems(v):
                                print(f"  ! {cid}: {kycheck.problems(v)[:3]}, redo next run")
                                continue
                        strings_new[loc][s] = v
            except json.JSONDecodeError:
                bad += 1
                print(f"  ! {cid}: not JSON")
        else:
            src_text = source_of[cid]
            if abs(tags(text) - tags(src_text)) > max(2, tags(src_text) // 50):  # the HTML must survive
                bad += 1
                print(f"  ! {cid}: tags {tags(src_text)} → {tags(text)}, skipped")
                continue
            if loc == "ky":
                text = kycheck.fix(text)
                if kycheck.problems(text):
                    bad += 1
                    print(f"  ! {cid}: {kycheck.problems(text)[:3]}, skipped")
                    continue
            got_long[(loc, key[0], key[1], i)] = text

    for loc in locales:
        p = os.path.join(OUT, loc, "strings.json")
        merged = load(p, {})
        merged.update(strings_new[loc])
        save(p, merged)
    files = {}
    for (loc, file, h), n in long_parts.items():
        parts = [got_long.get((loc, file, h, i)) for i in range(n)]
        if all(parts):
            files.setdefault((loc, file), {})[h] = "".join(parts)
    for (loc, file), entries in files.items():
        p = os.path.join(OUT, loc, file + ".json")
        merged = load(p, {})
        merged.update(entries)
        save(p, merged)
    cost = used_in / 1e6 * PRICE_IN + used_out / 1e6 * PRICE_OUT
    print(f"Done: {used_in:,} tokens in, {used_out:,} out ≈ ${cost:.2f}; {bad} requests to redo on the next run.")


if __name__ == "__main__":
    sys.exit(main())
