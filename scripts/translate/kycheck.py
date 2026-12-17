"""Checks and repairs Kyrgyz translations.

The model sometimes slips into Latin (or Turkish / Kazakh letters) in the middle of a Kyrgyz word
("жээгindеги", "мыкty", "пikirлери"), leaves English words glued to Kyrgyz ones ("бааhere"), other
scripts (Chinese, Arabic, Korean) or its own notes ("Let me write it properly"). fix() turns the
foreign letters of mixed words back into Cyrillic where that is a plain transliteration; problems()
lists what is still wrong, and such a translation is not saved (it is redone on the next run).
"""
import re

KY = set("абвгдеёжзийклмнопрстуфхцчшщъыьэюяөүң")
# Latin and look-alike letters inside a Cyrillic word → Cyrillic
MAP = {"a": "а", "b": "б", "c": "с", "d": "д", "e": "е", "f": "ф", "g": "г", "h": "х", "i": "и", "j": "ж", "k": "к",
       "l": "л", "m": "м", "n": "н", "o": "о", "p": "п", "q": "к", "r": "р", "s": "с", "t": "т", "u": "у", "v": "в",
       "w": "в", "x": "кс", "y": "ы", "z": "з",
       "ö": "ө", "ü": "ү", "ı": "ы", "ç": "ч", "ş": "ш", "ğ": "г", "é": "е", "è": "е", "ě": "е", "á": "а", "ò": "о",
       "ž": "ж", "ą": "а", "ň": "н", "ý": "ы", "ć": "ч", "ў": "у", "ѓ": "г", "њ": "н",
       "қ": "к", "ғ": "г", "ұ": "у", "і": "и", "ӊ": "ң", "җ": "ж", "ң": "ң"}
HOMO = dict(zip("АВЕКМНОРСТХаеорсухВ", "ABEKMHOPCTXaeopcyxB"))
DIGRAPHS = [("ch", "ч"), ("sh", "ш"), ("zh", "ж")]
# Latin words that are names, not slips: a Kyrgyz case ending may follow them (WhatsAppта, Telegramдан)
BRANDS = re.compile(r"^(whatsapp|telegram|facebook|instagram|youtube|booking|airbnb|google|tripadvisor|yandex|wi-?fi|spa|vip|sms|gps|tv|aspx|html|www|http|https|com|kg|ru)$", re.I)
# English words the model left inside Kyrgyz words: not a transliteration, the text must be redone
ENGLISH = re.compile(r"here|english|typical|highlight|such|based|despi|direct|corner|accord|athl|earn|m[eé]thod|backsl|costo|rout|active|today|turat|checkout|normal|calar|properly|translat|correct", re.I)
NOTES = re.compile(r"Let me|I'll|I should|Wait,|the source|Корректный перевод|Correct|correction|корректно|Кайра туура жаза|Жок, корректировка|Кыргызча котормо|Кыргызча так|translate", re.I)
OTHER_SCRIPT = re.compile(r"[\u0600-\u06ff\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af\u0590-\u05ff]")
WORD = re.compile(r"[^\W\d_][^\W_]*(?:-[^\W\d_][^\W_]*)*")


def _is_cyr(ch):
    return ch.lower() in KY


def _foreign(ch):
    return ch.isalpha() and not _is_cyr(ch) and ch not in "ºª"


def _translit(run):
    low = run.lower()
    for a, b in DIGRAPHS:
        low = low.replace(a, b)
    if any(ch not in MAP and ch not in KY for ch in low):
        return None
    out = "".join(MAP.get(ch, ch) for ch in low)
    return out.upper() if run.isupper() and len(run) > 1 else (out[0].upper() + out[1:] if run[0].isupper() else out)


def _fix_word(w):
    if not any(_is_cyr(c) for c in w) or not any(_foreign(c) for c in w):
        return w
    parts = re.split(r"(-)", w)
    out = []
    for p in parts:
        runs = re.findall(r"[^\W\d_]+|[\W\d_]+", p)
        # brand + Kyrgyz ending (WhatsAppта), or "aspxЫсык" from a pasted URL: leave
        lat = "".join(c for c in p if _foreign(c))
        cyr = [c for c in p if _is_cyr(c)]
        if lat and BRANDS.match(lat) or re.match(r"^[a-zA-Z]\d", p):
            out.append(p)
            continue
        # a Latin name with a Cyrillic look-alike letter (Royal Вeach): make it all Latin
        if len(lat) > len(cyr) and all(c in HOMO for c in cyr):
            out.append("".join(HOMO.get(c, c) for c in p))
            continue
        if ENGLISH.search(lat) or OTHER_SCRIPT.search(p) or "ә" in p.lower() or "һ" in p.lower():
            out.append(p)  # left as is → problems() reports it
            continue
        new = ""
        i = 0
        s = p
        buf = ""
        for ch in s:
            if _foreign(ch) and ch.lower() not in ("ә", "һ"):
                buf += ch
            else:
                if buf:
                    t = _translit(buf)
                    if t is None:
                        return w
                    new += t
                    buf = ""
                new += ch
        if buf:
            t = _translit(buf)
            if t is None:
                return w
            new += t
        # a word-initial е in Kyrgyz is э (etegинде → этегинде), when it came from a Latin e
        if p and p[0] in "eE" and new and new[0] in "еЕ":
            new = ("Э" if new[0] == "Е" else "э") + new[1:]
        out.append(new)
    return "".join(out)


def fix(text):
    """Repairs mixed-script words outside HTML tags; returns the new text."""
    pieces = re.split(r"(<[^>]*>|&[a-zA-Z]+;|https?://\S+)", text)
    words = lambda t: WORD.sub(lambda m: _fix_word(m.group(0)), t)
    for i in range(len(pieces)):
        if i % 2 == 0:
            pieces[i] = words(pieces[i])
        elif pieces[i].startswith("<"):  # visible attributes of a tag
            pieces[i] = re.sub(r'((?:alt|title)=\\?["\'])(.*?)(\\?["\'])', lambda m: m.group(1) + words(m.group(2)) + m.group(3), pieces[i])
    return "".join(pieces)


def problems(text):
    """Words or notes that show the translation is broken (empty list = fine)."""
    attrs = " ".join(re.findall(r'(?:alt|title)=\\?["\'](.*?)\\?["\']', text))
    visible = attrs + " " + re.sub(r"<[^>]*>|&[a-zA-Z]+;|https?://\S+|[\w.-]+@[\w.-]+", " ", text)
    bad = []
    if NOTES.search(visible):
        bad.append(NOTES.search(visible).group(0))
    if OTHER_SCRIPT.search(visible):
        bad.append(OTHER_SCRIPT.search(visible).group(0))
    for m in WORD.finditer(visible):
        w = m.group(0)
        if any(c.lower() in "әһқғұі" for c in w):
            bad.append(w)
            continue
        if not any(_is_cyr(c) for c in w) and any(_foreign(c) and not c.isascii() for c in w):
            bad.append(w)  # másh, rasmiyleştir: Latin with foreign accents is never a name here
            continue
        for p in w.split("-"):
            if any(_is_cyr(c) for c in p) and any(_foreign(c) for c in p):
                lat = "".join(c for c in p if _foreign(c))
                if not BRANDS.match(lat):
                    bad.append(w)
                    break
    return bad
