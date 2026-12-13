"""Make standard (Russian-style) Cyrillic the DEFAULT shapes of a Sofia Sans woff2.

Sofia Sans draws Bulgarian forms (д≈g, в≈b, т≈m) as its default Cyrillic glyphs; only its `cyrl/RUS `
language system switches to the standard shapes. Browsers pick the language system from `lang`, so every
page with lang="bg" (and every page with no Russian lang) got the Bulgarian forms, and CSS
font-feature-settings:"locl" 0 cannot undo it (verified: identical pixels). Operator decision 2026-12-13:
standard Cyrillic site-wide. Mechanism: copy the RUS language system into the cyrl DefaultLangSys, so the
standard shapes apply for every language. Idempotent.

Usage: python tools/font_cyrillic.py FILE.woff2 [FILE.woff2 ...]
"""
import copy
import sys

from fontTools.ttLib import TTFont


def standardize(path):
    f = TTFont(path)
    if "GSUB" not in f:
        return "no GSUB"
    changed = False
    for sr in f["GSUB"].table.ScriptList.ScriptRecord:
        if sr.ScriptTag != "cyrl":
            continue
        rus = next((r.LangSys for r in sr.Script.LangSysRecord if r.LangSysTag == "RUS "), None)
        if rus is None:
            continue
        cur = sr.Script.DefaultLangSys
        if cur is not None and sorted(cur.FeatureIndex) == sorted(rus.FeatureIndex):
            continue
        sr.Script.DefaultLangSys = copy.deepcopy(rus)
        changed = True
    if changed:
        f.flavor = "woff2"
        f.save(path)
    return "standardized" if changed else "already standard"


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    for p in sys.argv[1:]:
        print(p, standardize(p))
