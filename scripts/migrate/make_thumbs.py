#!/usr/bin/env python3
"""Small WebP copies of the R2 photos for srcset: w/720/<key>.webp (Cache-Control: 1 year).

Lists the bucket, makes copies for every photo not yet in src/lib/thumbs.json, then rewrites that file
(the site only uses copies listed there, see src/lib/thumbs.ts). Run after uploading new photos to R2, then deploy.
Cloudflare API: Authorization: Bearer proxy-injected (in Claude Code sessions) or CF_API_TOKEN.
"""
import io, json, os, sys, threading, time, urllib.error, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
from PIL import Image, ImageOps

Image.MAX_IMAGE_PIXELS = None
ACC = "8b003d394898b893361f1a4b01bb2ef5"
BUCKET = "issykkul-photos"
WIDTHS = (720,)
PUBLIC = "https://img.issykkul.biz/"
UA = {"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131 Safari/537.36"}
RATE = 3.3  # Cloudflare API: 1200 requests / 5 min
PREFIXES = ("portals", "gokyrgyzstan", "stays", "site")
OUT = os.path.join(os.path.dirname(__file__), "../../src/lib/thumbs.json")
AUTH = {"Authorization": "Bearer " + os.environ.get("CF_API_TOKEN", "proxy-injected")}
API = f"https://api.cloudflare.com/client/v4/accounts/{ACC}/r2/buckets/{BUCKET}/objects"


def list_keys():
    keys, cur = [], None
    while True:
        q = {"per_page": "1000", **({"cursor": cur} if cur else {})}
        for attempt in range(10):
            try:
                r = json.load(urllib.request.urlopen(urllib.request.Request(f"{API}?{urllib.parse.urlencode(q)}", headers=AUTH), timeout=60))
                break
            except urllib.error.HTTPError as e:
                if e.code != 429 or attempt == 9:
                    raise
                time.sleep(60)
        keys += [o["key"] for o in r["result"]]
        info = r.get("result_info") or {}
        cur = info.get("cursor")
        if not info.get("is_truncated"):
            return keys


_next = [0.0]
_rl = threading.Lock()


def throttle():
    with _rl:
        now = time.monotonic()
        wait = max(0.0, _next[0] - now)
        _next[0] = max(now, _next[0]) + 1 / RATE
    time.sleep(wait)


def obj(key):
    return f"{API}/{urllib.parse.quote(key, safe='')}"


def main():
    have = set(json.load(open(OUT))) if os.path.exists(OUT) else set()
    done_every = 200
    todo = [k for k in list_keys() if k.split("/")[0] in PREFIXES and "?" not in k
            and k.lower().rsplit(".", 1)[-1] in ("jpg", "jpeg", "png", "webp") and k not in have]
    print(len(todo), "photos to process", flush=True)
    lock, ok, bad = threading.Lock(), [], []

    def job(k):
        err = ""
        for _ in range(3):
            try:
                raw = urllib.request.urlopen(urllib.request.Request(PUBLIC + urllib.parse.quote(k), headers=UA), timeout=120).read()
                im = ImageOps.exif_transpose(Image.open(io.BytesIO(raw))).convert("RGB")
                for w in WIDTHS:
                    t = im.resize((w, round(im.height * w / im.width)), Image.LANCZOS) if im.width > w else im
                    b = io.BytesIO()
                    t.save(b, "WEBP", quality=72, method=4)
                    req = urllib.request.Request(obj(f"w/{w}/{k}.webp"), data=b.getvalue(), method="PUT", headers={
                        **AUTH, "Content-Type": "image/webp", "Cache-Control": "public, max-age=31536000, immutable"})
                    throttle()
                    assert json.load(urllib.request.urlopen(req, timeout=120)).get("success")
                with lock:
                    ok.append(k)
                    if len(ok) % done_every == 0:  # keep progress if interrupted
                        json.dump(sorted(have | set(ok)), open(OUT, "w"), ensure_ascii=False, separators=(",", "\n"))
                        print(len(ok), "done,", len(bad), "failed", flush=True)
                return
            except Exception as e:  # noqa: BLE001
                err = repr(e)[:120]
                if isinstance(e, urllib.error.HTTPError) and e.code == 429:
                    time.sleep(60)
        with lock:
            bad.append((k, err))

    with ThreadPoolExecutor(8) as ex:
        list(ex.map(job, todo))
    json.dump(sorted(have | set(ok)), open(OUT, "w"), ensure_ascii=False, separators=(",", "\n"))
    print(f"done {len(ok)}, failed {len(bad)}", *bad[:20], sep="\n")


if __name__ == "__main__":
    sys.exit(main())
