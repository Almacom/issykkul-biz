"use client";
import { useEffect } from "react";

/** After a deploy, an old open tab asks for script files that no longer exist: reload once to get the new ones. */
function isStaleBuild(e: Error) {
  return /ChunkLoadError|Loading (CSS )?chunk|dynamically imported module|Failed to fetch/i.test(`${e.name} ${e.message}`);
}
function reloadOnce() {
  try {
    const k = "reloaded-after-deploy";
    if (sessionStorage.getItem(k) && Date.now() - Number(sessionStorage.getItem(k)) < 60_000) return false;
    sessionStorage.setItem(k, String(Date.now()));
  } catch {}
  location.reload();
  return true;
}

/** Last resort when the layout itself fails: plain HTML with the error text and a reload button. */
export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => { console.error(error); if (isStaleBuild(error)) reloadOnce(); }, [error]);
  return (
    <html lang="ru">
      <body style={{ fontFamily: "system-ui, sans-serif", padding: "48px 16px", maxWidth: 640, margin: "0 auto", background: "#fff", color: "#111417" }}>
        <h1 style={{ fontSize: 24 }}>Что-то пошло не так</h1>
        <p>Страница не загрузилась. Обновите её; если ошибка повторяется — пришлите снимок экрана в WhatsApp.</p>
        <p style={{ color: "#5b6670", fontSize: 13, wordBreak: "break-word" }}>{error.name}: {error.message}{error.digest ? ` (${error.digest})` : ""}</p>
        <button onClick={() => location.reload()} style={{ padding: "10px 18px", borderRadius: 10, border: 0, background: "#1A7FC1", color: "#fff", fontWeight: 700 }}>Обновить страницу</button>
      </body>
    </html>
  );
}
