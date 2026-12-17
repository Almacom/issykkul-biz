"""Repairs the Kyrgyz translations in public/i18n/ky (mixed Latin/Cyrillic words, see kycheck.py) and drops
the ones that are still broken, so the next «Translate content» run translates them again.
Usage: python scripts/translate/clean_ky.py [--dry-run]"""
import glob, json, os, sys
sys.path.insert(0, os.path.dirname(__file__))
from kycheck import fix, problems

DIR = os.path.join(os.path.dirname(__file__), "..", "..", "public", "i18n", "ky")
dry = "--dry-run" in sys.argv
fixed = dropped = 0
for path in sorted(glob.glob(os.path.join(DIR, "**", "*.json"), recursive=True)):
    data = json.load(open(path, encoding="utf-8"))
    out = {}
    for k, v in data.items():
        if isinstance(v, str):
            nv = fix(v)
            fixed += nv != v
            bad = problems(nv)
            if bad:
                dropped += 1
                print(f"drop {os.path.relpath(path, DIR)} {k[:40]!r}: {', '.join(dict.fromkeys(bad))[:120]}")
                continue
            v = nv
        out[k] = v
    if not dry and out != data:
        with open(path, "w", encoding="utf-8") as f:
            json.dump(out, f, ensure_ascii=False, separators=(",", ":"), sort_keys=True)
print(f"{fixed} texts repaired, {dropped} dropped (translated again on the next run)")
