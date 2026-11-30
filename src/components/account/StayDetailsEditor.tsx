"use client";
import { useTranslations } from "next-intl";

export type NameValue = { name: string; value: string };
export type RoomDraft = { name: string; description: string; photos: string[]; prices: { period: string; price: string; per: string }[] };

/** Rows of «name — value» (distances, room stock) with a free-text note. */
export function NameValueEditor({ title, rows, onRows, note, onNote, namePh, valuePh }: {
  title: string; rows: NameValue[]; onRows: (r: NameValue[]) => void; note: string; onNote: (s: string) => void; namePh: string; valuePh: string;
}) {
  const t = useTranslations("account");
  const upd = (i: number, k: keyof NameValue, v: string) => onRows(rows.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  return (
    <fieldset className="acc-fs">
      <legend>{title}</legend>
      {rows.map((r, i) => (
        <div key={i} className="acc-paid">
          <input value={r.name} onChange={(e) => upd(i, "name", e.target.value)} placeholder={namePh} />
          <input value={r.value} onChange={(e) => upd(i, "value", e.target.value)} placeholder={valuePh} />
          <button type="button" className="btn sm ghost" onClick={() => onRows(rows.filter((_, j) => j !== i))} aria-label={t("remove")}>✕</button>
        </div>
      ))}
      <button type="button" className="btn sm ghost" onClick={() => onRows([...rows, { name: "", value: "" }])}>{t("fRowAdd")}</button>
      <label>{t("fNote")}<textarea rows={2} value={note} onChange={(e) => onNote(e.target.value)} /></label>
    </fieldset>
  );
}

/** Rooms with their description and seasonal prices; photos are kept as they are. */
export function RoomsEditor({ rooms, onRooms }: { rooms: RoomDraft[]; onRooms: (r: RoomDraft[]) => void }) {
  const t = useTranslations("account");
  const upd = (i: number, patch: Partial<RoomDraft>) => onRooms(rooms.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= rooms.length) return;
    const next = [...rooms];
    [next[i], next[j]] = [next[j], next[i]];
    onRooms(next);
  };
  return (
    <fieldset className="acc-fs">
      <legend>{t("fRooms")}</legend>
      {rooms.map((r, i) => (
        <div key={i} className="acc-card acc-room">
          <div className="acc-inline">
            <input value={r.name} onChange={(e) => upd(i, { name: e.target.value })} placeholder={t("fRoomName")} />
            <button type="button" className="btn sm ghost" onClick={() => move(i, -1)} disabled={i === 0} aria-label="↑">↑</button>
            <button type="button" className="btn sm ghost" onClick={() => move(i, 1)} disabled={i === rooms.length - 1} aria-label="↓">↓</button>
            <button type="button" className="btn sm ghost" onClick={() => { if (confirm(t("fRoomRemoveConfirm"))) onRooms(rooms.filter((_, j) => j !== i)); }} aria-label={t("remove")}>✕</button>
          </div>
          <textarea rows={3} value={r.description} onChange={(e) => upd(i, { description: e.target.value })} placeholder={t("fRoomDescription")} />
          {r.photos.length > 0 && <p className="muted small" style={{ margin: 0 }}>{t("fRoomPhotos", { n: r.photos.length })}</p>}
          <div className="acc-prices">
            {r.prices.map((p, k) => (
              <div key={k} className="acc-price">
                <input value={p.period} onChange={(e) => upd(i, { prices: r.prices.map((x, m) => (m === k ? { ...x, period: e.target.value } : x)) })} placeholder={t("fPeriod")} />
                <input inputMode="numeric" value={p.price} onChange={(e) => upd(i, { prices: r.prices.map((x, m) => (m === k ? { ...x, price: e.target.value } : x)) })} placeholder={t("fPriceSom")} />
                <input value={p.per} onChange={(e) => upd(i, { prices: r.prices.map((x, m) => (m === k ? { ...x, per: e.target.value } : x)) })} placeholder={t("fPer")} />
                <button type="button" className="btn sm ghost" onClick={() => upd(i, { prices: r.prices.filter((_, m) => m !== k) })} aria-label={t("remove")}>✕</button>
              </div>
            ))}
            <button type="button" className="btn sm ghost" onClick={() => upd(i, { prices: [...r.prices, { period: "", price: "", per: r.prices[0]?.per ?? "" }] })}>{t("fPriceAdd")}</button>
          </div>
        </div>
      ))}
      <button type="button" className="btn sm ghost" onClick={() => onRooms([...rooms, { name: "", description: "", photos: [], prices: [{ period: "", price: "", per: "" }] }])}>{t("fRoomAdd")}</button>
    </fieldset>
  );
}
