"""Agency testimonials from the old site ("Отзывы наших клиентов", 27 pages ?revpage=N) for the «О нас» page.

Usage: python3 -I scripts/migrate/collect_testimonials.py <crawl_dir> <repo_dir>
Reads <crawl_dir>/testimonials/p1..p27.html, writes <repo_dir>/public/content/testimonials.json and adds the
photo paths to migration/images-testimonials.txt (uploaded to R2 like migration/images.txt).
"""
import glob, html, json, os, re, sys, urllib.parse
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from manager_name import deep_replace

CRAWL, REPO = sys.argv[1], sys.argv[2]

def clean(t):
    t = re.sub(r"(?i)<br\s*/?>", "\n", t or "")
    t = re.sub(r"<[^>]+>", " ", t)
    t = html.unescape(t).replace("\xa0", " ")
    t = re.sub(r"[ \t]+", " ", t)
    return "\n".join(l.strip() for l in t.splitlines() if l.strip()).strip()

def img_key(p):
    return urllib.parse.quote(urllib.parse.unquote(p.split("?")[0]).lower(), safe="/()-_.~")

MONTHS = {"января": 1, "февраля": 2, "марта": 3, "апреля": 4, "мая": 5, "июня": 6, "июля": 7, "августа": 8,
          "сентября": 9, "октября": 10, "ноября": 11, "декабря": 12}

out, seen, photos = [], set(), set()
files = sorted(glob.glob(f"{CRAWL}/testimonials/p*.html"), key=lambda f: int(re.search(r"p(\d+)\.html$", f).group(1)))
for f in files:
    x = open(f, encoding="utf-8", errors="ignore").read()
    # every review is there twice: a short "quoteBoxN" and the full hidden "inlineN" — keep the full one
    boxes = {}
    for kind, num, body, attr in re.findall(r'<div id="(quoteBox|inline)(\d+)" class="quoteBox"[^>]*>(.*?)<p class="attribution">(.*?)</p>', x, re.S):
        if kind == "inline" or num not in boxes:
            boxes[num] = (body, attr)
    for num, (body, attr) in boxes.items():
        text_html = re.search(r"<blockquote>\s*<p>(.*?)</p>\s*<div class=\"readmore-box\"", body, re.S) or re.search(r"<blockquote>\s*<p>(.*?)</p>", body, re.S)
        text = clean(text_html.group(1) if text_html else body)
        if len(text) < 15:
            continue
        key = num
        if key in seen:
            continue
        seen.add(key)
        big = re.search(r'href="(/Portals/0/people_comments/[^"]+)"', body)
        small = re.search(r'src="(/Portals/0/people_comments/[^"]+)"', body)
        what = clean((re.search(r"<label>(.*?)</label>", body, re.S) or [None, ""])[1]).rstrip(",").strip()
        date = clean((re.search(r'<span[^>]*class="createdate_rev"[^>]*>(.*?)</span>', body, re.S) or [None, ""])[1])
        m = re.match(r"(\d{1,2})-([а-я]+)-(\d{4})", date)
        iso = f"{m.group(3)}-{MONTHS.get(m.group(2), 1):02d}-{int(m.group(1)):02d}" if m else ""
        who = clean(attr)
        photo = big.group(1) if big else (small.group(1) if small else None)
        if photo:
            photos.add(photo)
        out.append({"id": int(num), "author": who, "date": iso, "about": what, "text": text, "photo": img_key(photo) if photo else None})

out.sort(key=lambda r: r["date"], reverse=True)
json.dump(deep_replace(out), open(f"{REPO}/public/content/testimonials.json", "w"), ensure_ascii=False, separators=(",", ":"))
# own list: migration/images.txt is rewritten by build_content.py
with open(f"{REPO}/migration/images-testimonials.txt", "w") as fh:
    fh.write("\n".join(sorted(photos)) + "\n")
print("testimonials", len(out), "with photo", sum(1 for r in out if r["photo"]), "dates", out[-1]["date"] if out else "", "→", out[0]["date"] if out else "")
