#!/usr/bin/env python3
"""Sharper card covers for migrated stays: src/lib/better-covers.json ({slug: photo}).

Many migrated stays use the old site's obj-thumb (270x203) as the card photo, which looks blurry on cards.
This script measures the card photo of every stay in public/content/stays/index.json; when it is narrower
than MIN_OK, it takes the first photo of the stay's own gallery (object albums first, as on the stay page) that is
wide, landscape and not in broken-images.json. getStayIndex() in src/lib/content.ts applies the map
(dashboard covers still win). Run after build_content.py, then commit the JSON.
"""
import io, json, os, sys, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
from PIL import Image

ROOT = os.path.join(os.path.dirname(__file__), "../..")
BASE = "https://img.issykkul.biz"
MIN_OK = 600        # current card photo at least this wide: keep it
MIN_NEW = 700       # replacement must be at least this wide
MAX_TRY = 12        # photos of a stay to look at
# photos that make a poor card cover (a diving trip, a collage of four photos): the next one is taken
SKIP = {
    "/portals/0/gha_imgs/memphis/uslugi_daivinga_2.jpg_895.jpg",
    "/portals/0/gha_imgs/taunhaus_2-1_avrora_plus/territoriya-tsentr-otdykha-avrora-plyus-na-issyk-kule3.jpg_574.jpg",
}
UA = {"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131 Safari/537.36"}
BROKEN = set(json.load(open(os.path.join(ROOT, "src/lib/broken-images.json"))))
_sizes = {}


def key(p):
    return urllib.parse.unquote(p).lower()


def size(p):
    if p in _sizes:
        return _sizes[p]
    s = None
    try:
        url = p if p.startswith("http") else BASE + urllib.parse.quote(p)
        data = urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=30).read()
        s = Image.open(io.BytesIO(data)).size
    except Exception:
        pass
    _sizes[p] = s
    return s


def pick(stay_index_entry):
    slug, cur = stay_index_entry["slug"], stay_index_entry.get("photo")
    cs = size(cur) if cur else None
    if cs and cs[0] >= MIN_OK:
        return slug, None
    try:
        stay = json.load(open(os.path.join(ROOT, "public/content/stays", slug + ".json")))
    except FileNotFoundError:
        return slug, None
    photos = [p for p in stay.get("photos", []) if p and key(p) not in BROKEN and "obj-thumbs" not in p and p not in SKIP]
    for p in photos[:MAX_TRY]:
        s = size(p)
        if s and s[0] >= MIN_NEW and 1.2 <= s[0] / s[1] <= 1.9:
            return slug, p
    return slug, None


def main():
    idx = json.load(open(os.path.join(ROOT, "public/content/stays/index.json")))
    with ThreadPoolExecutor(12) as ex:
        res = dict(r for r in ex.map(pick, idx) if r[1])
    out = os.path.join(ROOT, "src/lib/better-covers.json")
    json.dump(dict(sorted(res.items())), open(out, "w"), ensure_ascii=False, indent=1)
    print(f"{len(res)} of {len(idx)} stays get a sharper cover -> {out}", file=sys.stderr)


if __name__ == "__main__":
    main()
