"""
Reviews on the old site often thank the agency's manager by name ("менеджеру сайта www.issykkul.biz Мирлану",
"Мирлан Чолпонкулов", "Уважаемый Мирлан!"). The owner wants the service named instead: "сервису Issykkul.Biz".
Applied to every migrated text by build_content.py and collect_testimonials.py.
The grammatical case of the name is kept: Мирлану → сервису, Мирлана → сервиса, Мирланом → сервисом, Мирлане → сервисе.
"""
import re

SERVICE = "Issykkul.Biz"
CASE = {"": "", "у": "у", "а": "а", "ом": "ом", "е": "е"}
SURNAME = r"(?:\s+Чолп[оа]н[уо]?кулов(?:у|а|ым|е)?)"
NAME = r"Мирлан(ом|у|а|е|)(?![а-яё])"
SITE = r"(?:\s+(?:https?://)?(?:www\.)?issykkul\.biz/?)"
# "менеджеру сайта www.issykkul.biz", "менеджера по бронированию", "менеджеру туристического сайта"
MANAGER = r"(?:[Мм]енеджер(?:у|а|ом|е)?|[Аа]дминистратор(?:у|а|ом|е)?|сотрудник(?:у|а|ом|е)?)(?:\s+(?:туристического\s+)?сайта" + SITE + r"?|\s+по\s+бронированию)*" + SITE + r"?\s+"
VOCATIVE_BEFORE = r"(?:[Уу]важаемый|[Дд]обрый\s+день,?|[Зз]дравствуйте,?|[Сс]пасибо(?:\s+(?:огромное|большое))?(?:\s+(?:тебе|вам|Вам))?,?|Вы,|Вам,)\s+"


def _service(case: str) -> str:
    return f"сервис{CASE[case]} {SERVICE}"


def _cap(text: str, start: int, word: str) -> str:
    """Capitalize at the start of a sentence (or of the text / an HTML block)."""
    before = text[:start].rstrip("  ")
    if not before or before[-1] in ".!?\n>" or before.endswith("..."):
        return word[0].upper() + word[1:]
    return word


def replace_manager(text: str) -> str:
    if not text or ("Мирлан" not in text and "кулов" not in text):
        return text

    def sub(pattern, make):
        nonlocal text
        out, last = [], 0
        for m in re.finditer(pattern, text):
            out.append(text[last:m.start()])
            out.append(make(m, m.start()))
            last = m.end()
        out.append(text[last:])
        text = "".join(out)

    # 1. "менеджеру сайта www.issykkul.biz Мирлану (Чолпонкулову)" → "сервису Issykkul.Biz"
    sub(MANAGER + NAME + SURNAME + "?", lambda m, i: _cap(text, i, _service(m.group(1))))
    # 2. "Мирлан - менеджер по бронированию", "Мирлана-менеджера сайта" → "сервис(а) Issykkul.Biz"
    sub(NAME + SURNAME + r"?\s*[-–—]\s*менеджер(?:у|а|ом|е)?(?:\s+(?:сайта|по\s+бронированию))?" + SITE + "?",
        lambda m, i: _cap(text, i, _service(m.group(1))))
    # 2b. "Мирлан Чолпонкулов менеджер сайта" (title after the name)
    sub(NAME + SURNAME + r"?,?\s+менеджер(?:у|а|ом|е)?(?:\s+(?:сайта|по\s+бронированию))?" + SITE + "?",
        lambda m, i: _cap(text, i, _service(m.group(1))))
    # "Уважаемый Мирлан!" → "Уважаемый сервис Issykkul.Biz!"
    sub(r"([Уу]важаемый\s+)Мирлан(?![а-яё])" + SURNAME + "?", lambda m, i: m.group(1) + _service(""))
    # 3. addressing him: "Уважаемый Мирлан!", "Спасибо Вам, Мирлан" → "… Issykkul.Biz"
    sub(r"(" + VOCATIVE_BEFORE + r")Мирлан(?![а-яё])" + SURNAME + "?", lambda m, i: m.group(1) + SERVICE)
    sub(r"(?<=[,.!?] )Мирлан(?![а-яё])(?=\s*[,!])|^Мирлан(?![а-яё])(?=\s*[,!])", lambda m, i: SERVICE)
    # 4. any other mention keeps its case: "Мирлан связался" → "сервис Issykkul.Biz связался"
    sub(NAME + SURNAME + "?", lambda m, i: _cap(text, i, _service(m.group(1))))
    # 5. the surname alone
    sub(r"Чолп[оа]н[уо]?кулов(у|а|ым|е|)(?![а-яё])", lambda m, i: _cap(text, i, _service({"ым": "ом"}.get(m.group(1), m.group(1)))))
    # "сервису Issykkul.Biz" right after the site name: "сайту issykkul.biz и сервису Issykkul.Biz" is fine,
    # but "на сайте www.issykkul.biz сервиса Issykkul.Biz" doubles up — leave as is, it reads correctly.
    return text


def deep_replace(obj):
    """Apply to every string inside a JSON-like structure (keys untouched)."""
    if isinstance(obj, str):
        return replace_manager(obj)
    if isinstance(obj, list):
        return [deep_replace(x) for x in obj]
    if isinstance(obj, dict):
        return {k: deep_replace(v) for k, v in obj.items()}
    return obj


if __name__ == "__main__":
    for s in [
        "Спасибо менеджеру сайта www.issykkul.biz Мирлану. Работа организована",
        "Особая благодарность менеджеру Мирлану, за безупречную работу",
        "Мирлан - менеджер по бронированию ответил сразу.",
        "с помощью Мирлана-менеджера сайта (за что",
        "Уважаемый Мирлан! Большое спасибо Вам",
        "Добрый день, Мирлан! Спасибо, все было хорошо.",
        "Еще раз спасибо большое Вам, Мирлан. Будем обращаться",
        "И Вы, Мирлан, молодец - сразу понял",
        "Мирлан связался с хозяйкой. Перед отъездом получил от Мирлана письмо",
        "договорились с Менеджером Мирланом Чолпанкуловым о внесении",
        "все бронирование помог сделать Мирлан Чолпонкулов менеджер сайта",
        "Плохой отзыв о менеджере Мирлане",
        "Спасибо тебе Мирлан! Благодаря его организации",
        "<p> Менеджер Мирлан очень не порядочный человек.",
    ]:
        print(replace_manager(s))
