"use client";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { sanitizeHtml } from "@/lib/sanitize";

const IMAGE_BASE = process.env.NEXT_PUBLIC_IMAGE_BASE ?? "https://img.issykkul.biz";

/** Show migrated images (src="/portals/…") from the photo host inside the editor, store them back as relative paths. */
const toEditor = (h: string) => h.replace(/src="\/portals\//gi, `src="${IMAGE_BASE}/portals/`);
const fromEditor = (h: string) => h.split(`src="${IMAGE_BASE}/portals/`).join('src="/portals/');

/**
 * Small visual editor (contentEditable + toolbar) for page bodies and stay descriptions.
 * The result is cleaned with sanitizeHtml(); an "HTML" switch allows fine edits.
 * `value` is the initial content; remount with a new `key` to load another document.
 */
export function RichEditor({ value, onChange, minHeight = 260 }: { value: string; onChange: (html: string) => void; minHeight?: number }) {
  const t = useTranslations("editor");
  const ref = useRef<HTMLDivElement>(null);
  const [source, setSource] = useState(false);
  const [html, setHtml] = useState(value);

  // `value` is only the starting text: the parent remounts the editor (key=…) to open another document,
  // so typing never resets the content or the caret
  useEffect(() => {
    if (ref.current) ref.current.innerHTML = toEditor(value);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const emit = () => {
    const h = sanitizeHtml(fromEditor(ref.current?.innerHTML ?? ""));
    setHtml(h);
    onChange(h);
  };
  const cmd = (name: string, arg?: string) => {
    ref.current?.focus();
    document.execCommand(name, false, arg);
    emit();
  };
  const link = () => {
    const url = prompt(t("linkPrompt"), "https://");
    if (url) cmd("createLink", url);
  };
  const image = () => {
    const url = prompt(t("imagePrompt"), "https://");
    if (url) cmd("insertImage", url);
  };
  const toggleSource = () => setSource(!source);
  // back from the HTML view: put the edited source into the visual editor
  useEffect(() => {
    if (!source && ref.current) ref.current.innerHTML = toEditor(html);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source]);

  return (
    <div className="rte">
      <div className="rte-bar">
        <button type="button" onClick={() => cmd("bold")} title={t("bold")}><b>Ж</b></button>
        <button type="button" onClick={() => cmd("italic")} title={t("italic")}><i>К</i></button>
        <button type="button" onClick={() => cmd("formatBlock", "<h2>")} title={t("h2")}>H2</button>
        <button type="button" onClick={() => cmd("formatBlock", "<h3>")} title={t("h3")}>H3</button>
        <button type="button" onClick={() => cmd("formatBlock", "<p>")} title={t("p")}>¶</button>
        <button type="button" onClick={() => cmd("insertUnorderedList")} title={t("ul")}>• —</button>
        <button type="button" onClick={() => cmd("insertOrderedList")} title={t("ol")}>1.</button>
        <button type="button" onClick={link} title={t("link")}>🔗</button>
        <button type="button" onClick={() => cmd("unlink")} title={t("unlink")}>⛓︎̸</button>
        <button type="button" onClick={image} title={t("image")}>🖼</button>
        <button type="button" onClick={() => cmd("removeFormat")} title={t("clear")}>⌫</button>
        <button type="button" className={source ? "on" : ""} onClick={toggleSource} title="HTML">HTML</button>
      </div>
      {source ? (
        <textarea className="rte-src" style={{ minHeight }} value={html}
          onChange={(e) => { setHtml(e.target.value); onChange(sanitizeHtml(e.target.value)); }} />
      ) : (
        <div ref={ref} className="rte-area prose" style={{ minHeight }} contentEditable suppressContentEditableWarning onInput={emit} onBlur={emit} />
      )}
    </div>
  );
}
