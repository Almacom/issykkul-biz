"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { supabase } from "@/lib/supabase";
import { SUPABASE_URL } from "@/lib/supabase-config";
import { shrinkImage } from "@/lib/image";

const IMAGE_BASE = process.env.NEXT_PUBLIC_IMAGE_BASE ?? "https://img.issykkul.biz";
/** Migrated photos are paths on the photo host (/portals/…); uploaded ones are full Storage URLs. */
const photoSrc = (p: string) => (p.startsWith("http") ? p : IMAGE_BASE + p);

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
export function RoomsEditor({ slug, rooms, onRooms }: { slug: string; rooms: RoomDraft[]; onRooms: (r: RoomDraft[]) => void }) {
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
          <PhotosEditor slug={slug} photos={r.photos} onPhotos={(photos) => upd(i, { photos })} />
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

/** Photos of one room: reorder, remove, upload new ones (Storage bucket "listing-photos", folder = listing slug). */
export function PhotosEditor({ slug, photos, onPhotos, max = 50, hint }: { slug: string; photos: string[]; onPhotos: (p: string[]) => void; max?: number; hint?: string }) {
  const t = useTranslations("account");
  const [busy, setBusy] = useState(0);
  const [err, setErr] = useState("");
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= photos.length) return;
    const next = [...photos];
    [next[i], next[j]] = [next[j], next[i]];
    onPhotos(next);
  };
  async function upload(files: FileList | null) {
    if (!files?.length) return;
    setErr("");
    const list = [...files].filter((f) => f.type.startsWith("image/")).slice(0, Math.max(0, max - photos.length));
    setBusy(list.length);
    const added: string[] = [];
    for (const f of list) {
      const blob = await shrinkImage(f);
      if (blob) {
        const key = `${slug}/${crypto.randomUUID()}.jpg`;
        const { error } = await supabase().storage.from("listing-photos").upload(key, blob, { contentType: "image/jpeg" });
        if (error) setErr(error.message);
        else added.push(`${SUPABASE_URL}/storage/v1/object/public/listing-photos/${key}`);
      }
      setBusy((n) => n - 1);
    }
    onPhotos([...photos, ...added]);
  }
  return (
    <div>
      <span className="muted small">{hint ?? t("fRoomPhotos", { n: photos.length })}</span>
      <div className="pe-grid">
        {photos.map((p, i) => (
          <span key={p} className="pe-item">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photoSrc(p)} alt="" loading="lazy" />
            {i === 0 && <span className="pe-main">{t("fMainPhoto")}</span>}
            <span className="pe-tools">
              <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label="←">←</button>
              <button type="button" onClick={() => move(i, 1)} disabled={i === photos.length - 1} aria-label="→">→</button>
              <button type="button" onClick={() => onPhotos(photos.filter((_, j) => j !== i))} aria-label={t("remove")}>✕</button>
            </span>
          </span>
        ))}
        {photos.length < max && <label className="pe-add">{busy ? `… ${busy}` : "＋"}
          <input type="file" accept="image/*" multiple={max > 1} disabled={busy > 0} onChange={(e) => { upload(e.target.files); e.target.value = ""; }} />
        </label>}
      </div>
      {err && <p className="acc-error" style={{ margin: "6px 0 0" }}>{err}</p>}
    </div>
  );
}

export type AlbumDraft = { title: string; photos: string[] };

/** Main photos of a stay: the catalogue card cover, the photos at the top of the page, and the albums (grounds, beach…). */
export function MainPhotosEditor({ slug, cover, onCover, gallery, onGallery, albums, onAlbums }: {
  slug: string; cover: string[]; onCover: (p: string[]) => void; gallery: string[]; onGallery: (p: string[]) => void;
  albums: AlbumDraft[]; onAlbums: (a: AlbumDraft[]) => void;
}) {
  const t = useTranslations("account");
  const upd = (i: number, patch: Partial<AlbumDraft>) => onAlbums(albums.map((a, j) => (j === i ? { ...a, ...patch } : a)));
  return (
    <fieldset className="acc-fs">
      <legend>{t("fMainPhotos")}</legend>
      <div className="acc-room">
        <b>{t("fCover")}</b>
        <PhotosEditor slug={slug} photos={cover} onPhotos={onCover} max={1} hint={t("fCoverHint")} />
      </div>
      <div className="acc-room">
        <b>{t("fGallery")}</b>
        <PhotosEditor slug={slug} photos={gallery} onPhotos={onGallery} max={12} hint={t("fGalleryHint", { n: gallery.length })} />
      </div>
      <b>{t("fAlbums")}</b>
      {albums.map((a, i) => (
        <div key={i} className="acc-card acc-room">
          <div className="acc-inline">
            <input value={a.title} onChange={(e) => upd(i, { title: e.target.value })} placeholder={t("fAlbumTitle")} />
            <button type="button" className="btn sm ghost" onClick={() => { if (confirm(t("fAlbumRemoveConfirm"))) onAlbums(albums.filter((_, j) => j !== i)); }} aria-label={t("remove")}>✕</button>
          </div>
          <PhotosEditor slug={slug} photos={a.photos} onPhotos={(photos) => upd(i, { photos })} />
        </div>
      ))}
      <button type="button" className="btn sm ghost" onClick={() => onAlbums([...albums, { title: "", photos: [] }])}>{t("fAlbumAdd")}</button>
    </fieldset>
  );
}
