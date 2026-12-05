"use client";
import { useEffect } from "react";

/** Instead of Next's blank «Application error»: a short message, the error text (for a screenshot) and a reload button. */
export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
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
