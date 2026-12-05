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

/** Instead of Next's blank «Application error»: a short message, the error text (for a screenshot) and a reload button. */
export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); if (isStaleBuild(error)) reloadOnce(); }, [error]);
  return (
    <div className="wrap" style={{ padding: "48px 16px", maxWidth: 640 }}>
      <h1 style={{ fontSize: 24 }}>Что-то пошло не так</h1>
      <p>Страница не загрузилась. Попробуйте обновить её. Если ошибка повторяется — пришлите нам снимок экрана в WhatsApp.</p>
      <p className="muted small" style={{ wordBreak: "break-word" }}>{error.name}: {error.message}{error.digest ? ` (${error.digest})` : ""}<br />{typeof location !== "undefined" ? location.pathname : ""}</p>
      <div className="acc-actions">
        <button className="btn" onClick={() => location.reload()}>Обновить страницу</button>
        <button className="btn ghost" onClick={() => reset()}>Попробовать ещё раз</button>
      </div>
    </div>
  );
}
