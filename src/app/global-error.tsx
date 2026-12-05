"use client";

/** Last resort when the layout itself fails: plain HTML with the error text and a reload button. */
export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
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
