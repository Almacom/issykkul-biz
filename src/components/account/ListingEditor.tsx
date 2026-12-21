"use client";
import { useEffect, useState } from "react";
import { AMENITY_OPTIONS } from "@/lib/amenities";
import { RichEditor } from "./RichEditor";
import { LANGS, SEATS, DRIVES, YEARS, VEHICLES, listingPhotoUrl } from "@/lib/drivers";
import { PLACES } from "@/lib/transfers";
import { useLocale, useTranslations } from "next-intl";
import { MainPhotosEditor, PhotosEditor, NameValueEditor, RoomsEditor, type AlbumDraft, type NameValue, type RoomDraft } from "./StayDetailsEditor";
import { supabase, type Listing } from "@/lib/supabase";
import { BusyEditor } from "@/components/BusyCalendar";
import { Link } from "@/i18n/navigation";
import { effectivePlan } from "@/lib/listings";

/** "42.65, 77.08", or a Google Maps link (…/@42.65,77.08,17z or …!3d42.65!4d77.08) → "42.65,77.08". */
function parseGeo(s: string): string | null {
  const m = s.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/) ?? s.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/) ?? s.match(/(-?\d{1,2}\.\d+)\s*[,;\s]\s*(-?\d{1,3}\.\d+)/);
  if (!m) return null;
  const lat = Number(m[1]), lng = Number(m[2]);
  return lat > 39 && lat < 44 && lng > 69 && lng < 81 ? `${lat.toFixed(6)},${lng.toFixed(6)}` : null; // Kyrgyzstan
}

/** Edit form for a listing's contacts and short texts (used by owners and by the admin). */
export function ListingEditor({ listing, onSaved }: { listing: Listing; onSaved: (l: Listing) => void }) {
  const t = useTranslations("account");
  const [f, setF] = useState({
    name: listing.name,
    whatsapp: listing.whatsapp ?? "",
    telegram: listing.telegram ?? "",
    phone: listing.phone ?? "",
    description: "",
    priceFrom: listing.data?.priceFrom ? String(listing.data.priceFrom) : "",
    car: listing.data?.car ?? "",
    seats: listing.data?.seats ?? "",
    plate: listing.data?.plate ?? "",
    vehicle: listing.data?.vehicle ?? "minivan",
    drive: listing.data?.drive ?? "",
    year: listing.data?.year ?? "",
  });
  const locale = useLocale() as "ru" | "en" | "ky";
  const tj = useTranslations("driverJoin");
  const ts = useTranslations("stay");
  const [carPhotos, setCarPhotos] = useState<string[]>((listing.data?.photos ?? []).map(listingPhotoUrl));
  const [langs, setLangs] = useState<string[]>(listing.data?.languages ?? ["Русский"]);
  const [cities, setCities] = useState<string[]>(listing.data?.cities ?? []);
  const flip = (xs: string[], set: (v: string[]) => void, x: string) => set(xs.includes(x) ? xs.filter((y) => y !== x) : [...xs, x]);
  // description: rich HTML (owner's own, else the old site's text, loaded below)
  const [descHtml, setDescHtml] = useState<string | null>(
    listing.data?.descriptionHtml ?? (listing.data?.description ? listing.data.description.split(/\n{2,}/).map((p) => `<p>${p}</p>`).join("") : null),
  );
  useEffect(() => {
    if (descHtml !== null) return;
    if (listing.legacy_id == null) { setDescHtml(""); return; }
    fetch(`/content/stays/${listing.slug}.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null)
      .then((st: { descriptionHtml?: string } | null) => setDescHtml(st?.descriptionHtml ?? ""));
  }, [descHtml, listing]);
  const [free, setFree] = useState<string[]>(listing.data?.free ?? []);
  const [paid, setPaid] = useState<{ name: string; price: string }[]>(
    (listing.data?.paid ?? []).map((p) => ({ name: p.name, price: p.price ? String(p.price) : "" })),
  );
  const [custom, setCustom] = useState("");
  const d = listing.data ?? {};
  const toDraft = (rs: NonNullable<Listing["data"]["rooms"]>): RoomDraft[] =>
    rs.map((r) => ({ name: r.name, description: r.description ?? "", photos: r.photos ?? [], prices: (r.prices ?? []).map((p) => ({ period: p.period, price: p.price ? String(p.price) : "", per: p.per ?? "" })) }));
  const [location, setLocation] = useState<NameValue[]>(d.location ?? []);
  const [locationNote, setLocationNote] = useState(d.locationNote ?? "");
  const [stock, setStock] = useState<NameValue[]>(d.roomStock ?? []);
  const [stockNote, setStockNote] = useState(d.roomsNote ?? "");
  const [rooms, setRooms] = useState<RoomDraft[]>(toDraft(d.rooms ?? []));
  const [geo, setGeo] = useState(d.geo ?? "");
  const [closedUntil, setClosedUntil] = useState(d.closedUntil ?? "");
  const [busyDays, setBusyDays] = useState<string[]>(d.busy ?? []);
  const premium = effectivePlan(listing) === "premium";
  const [ext, setExt] = useState<{ site: string; rating: string; count: string; url: string }[]>(
    (d.externalRatings ?? []).map((x) => ({ site: x.site, rating: String(x.rating), count: x.count ? String(x.count) : "", url: x.url })));
  const [cover, setCover] = useState<string[]>(d.cover ? [d.cover] : []);
  const [gallery, setGallery] = useState<string[]>(d.gallery ?? []);
  const [albums, setAlbums] = useState<AlbumDraft[]>(d.albums ?? []);
  // Migrated listings: each section starts from what the old site had, until the owner saves their own.
  useEffect(() => {
    if (listing.legacy_id == null) return;
    fetch(`/content/stays/${listing.slug}.json`)
      .then((r) => (r.ok ? r.json() : null))
      .then((st: {
        info?: { free?: string[]; paid?: { name: string; price: number | null }[]; location?: NameValue[]; locationNote?: string; rooms?: NameValue[]; roomsNote?: string };
        rooms?: NonNullable<Listing["data"]["rooms"]>;
        cover?: string | null; photos?: string[]; albums?: AlbumDraft[];
      } | null) => {
        if (!st) return;
        const dd = listing.data ?? {};
        if (!dd.free && !dd.paid) {
          if (st.info?.free) setFree(st.info.free);
          if (st.info?.paid) setPaid(st.info.paid.map((p) => ({ name: p.name, price: p.price ? String(p.price) : "" })));
        }
        if (!dd.location) { setLocation(st.info?.location ?? []); setLocationNote(st.info?.locationNote ?? ""); }
        if (!dd.roomStock) { setStock(st.info?.rooms ?? []); setStockNote(st.info?.roomsNote ?? ""); }
        if (!dd.rooms) setRooms(toDraft(st.rooms ?? []));
        if (!dd.cover && st.cover) setCover([st.cover]);
        if (!dd.gallery) setGallery((st.photos ?? []).slice(0, 5));
        if (!dd.albums) setAlbums((st.albums ?? []).map((a) => ({ title: a.title, photos: a.photos })));
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listing]);
  const toggle = (a: string) => setFree((xs) => (xs.includes(a) ? xs.filter((x) => x !== a) : [...xs, a]));
  const options = [...AMENITY_OPTIONS, ...free.filter((x) => !AMENITY_OPTIONS.includes(x))];
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  const clean = (rows: NameValue[]) => rows.filter((r) => r.name.trim()).map((r) => ({ name: r.name.trim(), value: r.value.trim() }));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setMsg("");
    const price = parseInt(f.priceFrom.replace(/\D/g, ""), 10);
    const { data, error } = await supabase().from("listings").update({
      name: f.name.trim(),
      whatsapp: f.whatsapp.trim() || null,
      telegram: f.telegram.trim().replace(/^@/, "") || null,
      phone: f.phone.trim() || null,
      data: {
        ...listing.data,
        description: undefined,
        descriptionHtml: descHtml || undefined,
        ...(listing.kind === "driver" ? {
          car: f.car.trim() || undefined, seats: f.seats.trim() || undefined, plate: f.plate.trim().toUpperCase() || undefined,
          vehicle: f.vehicle, drive: f.drive || undefined, year: f.year || undefined, photos: carPhotos, languages: langs, cities,
        } : {}),
        priceFrom: Number.isFinite(price) ? price : undefined,
        free,
        paid: paid.filter((p) => p.name.trim()).map((p) => ({ name: p.name.trim(), price: parseInt(p.price.replace(/\D/g, ""), 10) || null })),
        ...(listing.kind !== "driver" ? {
          location: clean(location), locationNote: locationNote.trim() || undefined,
          geo: parseGeo(geo) ?? undefined,
          closedUntil: closedUntil || undefined,
          ...(premium ? (() => {
            const today = new Date().toISOString().slice(0, 10);
            const next = busyDays.filter((x) => x >= today);
            const changed = next.join() !== (d.busy ?? []).filter((x) => x >= today).join();
            return { busy: next, busyUpdated: changed || !d.busyUpdated ? new Date().toISOString() : d.busyUpdated };
          })() : {}),
          externalRatings: ext
            .map((x) => ({ site: x.site as "booking", rating: parseFloat(x.rating.replace(",", ".")), count: parseInt(x.count.replace(/\D/g, ""), 10) || undefined, url: x.url.trim() }))
            .filter((x) => x.rating > 0 && /^https:\/\//.test(x.url)),
          cover: cover[0] || undefined,
          gallery: gallery.length ? gallery : undefined,
          albums: albums.filter((a) => a.photos.length).map((a) => ({ title: a.title.trim(), photos: a.photos })),
          roomStock: clean(stock), roomsNote: stockNote.trim() || undefined,
          rooms: rooms.filter((r) => r.name.trim()).map((r) => ({
            name: r.name.trim(), description: r.description.trim(), photos: r.photos,
            prices: r.prices.filter((p) => p.period.trim() || p.price.trim())
              .map((p) => ({ period: p.period.trim(), price: parseInt(p.price.replace(/\D/g, ""), 10) || 0, per: p.per.trim() })),
          })),
        } : {}),
      },
    }).eq("id", listing.id).select().single();
    setBusy(false);
    if (error) setMsg(error.message);
    else { setMsg(t("saved")); onSaved(data as Listing); }
  }

  return (
    <form onSubmit={save} className="acc-form">
      <label>{t("fName")}<input required value={f.name} onChange={set("name")} /></label>
      <div className="acc-row">
        <label>WhatsApp<input value={f.whatsapp} onChange={set("whatsapp")} placeholder="+996 555 123 456" /></label>
        <label>Telegram<input value={f.telegram} onChange={set("telegram")} placeholder="username" /></label>
        <label>{t("fPhone")}<input value={f.phone} onChange={set("phone")} placeholder="+996 555 123 456" /></label>
      </div>
      {listing.kind === "driver" ? (
        <>
          <div className="acc-row">
            <label>{t("fCar")}<input value={f.car} onChange={set("car")} placeholder="Toyota Alphard" /></label>
            <label>{tj("fYear")}
              <select value={f.year} onChange={(e) => setF({ ...f, year: e.target.value })}>
                <option value="">—</option>
                {[...new Set([...YEARS, f.year].filter(Boolean))].map((y) => <option key={y} value={y}>{y}</option>)}
              </select>
            </label>
            <label>{tj("fVehicle")}
              <select value={f.vehicle} onChange={(e) => setF({ ...f, vehicle: e.target.value })}>
                {VEHICLES.map((v) => <option key={v} value={v}>{tj(`v.${v}`)}</option>)}
              </select>
            </label>
          </div>
          <div className="acc-row">
            <label>{t("fSeats")}
              <select value={f.seats} onChange={(e) => setF({ ...f, seats: e.target.value })}>
                {[...new Set([...SEATS.map(String), f.seats].filter(Boolean))].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
            <label>{tj("fDrive")}
              <select value={f.drive} onChange={(e) => setF({ ...f, drive: e.target.value })}>
                <option value="">—</option>
                {DRIVES.map((d) => <option key={d} value={d}>{tj(`d.${d}`)}</option>)}
              </select>
            </label>
            <label>{t("fPlate")}<input value={f.plate} onChange={set("plate")} placeholder="01KG123ABC" /></label>
          </div>
          <fieldset className="acc-fs">
            <legend>{t("fCarPhotos")}</legend>
            <PhotosEditor slug={listing.slug} photos={carPhotos} onPhotos={setCarPhotos} max={5} hint={t("fCarPhotosHint", { n: carPhotos.length })} />
          </fieldset>
          <fieldset className="acc-fs">
            <legend>{tj("fWhere")}</legend>
            <span className="rf-label">{tj("fLangs")}</span>
            <div className="dj-chips">
              {LANGS.map((l) => <button type="button" key={l} className={langs.includes(l) ? "on" : ""} onClick={() => flip(langs, setLangs, l)}>{l}</button>)}
            </div>
            <span className="rf-label">{tj("fCities")}</span>
            <div className="dj-chips">
              {PLACES.map((pl) => <button type="button" key={pl.ru} className={cities.includes(pl.ru) ? "on" : ""} onClick={() => flip(cities, setCities, pl.ru)}>{pl[locale]}</button>)}
            </div>
          </fieldset>
        </>
      ) : (
        <label>{t("fPrice")}<input inputMode="numeric" value={f.priceFrom} onChange={set("priceFrom")} placeholder="2000" /></label>
      )}
      <label>{t("fDescription")}</label>
      {descHtml === null ? <p className="muted">…</p> : <RichEditor key={listing.id} value={descHtml} onChange={setDescHtml} minHeight={200} />}
      {listing.kind !== "driver" && <>
      <fieldset className="acc-fs">
        <legend>{t("fFree")}</legend>
        <div className="acc-checks">
          {options.map((a) => (
            <label key={a} className="acc-check"><input type="checkbox" checked={free.includes(a)} onChange={() => toggle(a)} />{a}</label>
          ))}
        </div>
        <div className="acc-inline">
          <input value={custom} onChange={(e) => setCustom(e.target.value)} placeholder={t("fFreeOther")} />
          <button type="button" className="btn sm ghost" onClick={() => { const v = custom.trim(); if (v && !free.includes(v)) setFree([...free, v]); setCustom(""); }}>+</button>
        </div>
      </fieldset>
      <fieldset className="acc-fs">
        <legend>{t("fPaid")}</legend>
        {paid.map((p, i) => (
          <div key={i} className="acc-paid">
            <input value={p.name} onChange={(e) => setPaid(paid.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} placeholder={t("fPaidName")} />
            <input inputMode="numeric" value={p.price} onChange={(e) => setPaid(paid.map((x, j) => (j === i ? { ...x, price: e.target.value } : x)))} placeholder={t("fPaidPrice")} />
            <button type="button" className="btn sm ghost" onClick={() => setPaid(paid.filter((_, j) => j !== i))} aria-label={t("remove")}>✕</button>
          </div>
        ))}
        <button type="button" className="btn sm ghost" onClick={() => setPaid([...paid, { name: "", price: "" }])}>{t("fPaidAdd")}</button>
      </fieldset>
      <MainPhotosEditor slug={listing.slug} cover={cover} onCover={setCover} gallery={gallery} onGallery={setGallery} albums={albums} onAlbums={setAlbums} />
      <fieldset className="acc-fs">
        <legend>{t("fCal")}</legend>
        {premium ? <>
          <p className="muted small" style={{ margin: 0 }}>{t("fCalHint")}</p>
          <BusyEditor value={busyDays} onChange={setBusyDays} />
        </> : <p className="muted small" style={{ margin: 0 }}>{t("fCalPremium")} <Link href={`/cabinet/plan?listing=${listing.slug}&plan=premium`}>{t("fCalUpgrade")} →</Link></p>}
      </fieldset>
      <label>{t("fClosed")}
        <input type="date" value={closedUntil} onChange={(e) => setClosedUntil(e.target.value)} style={{ maxWidth: 220 }} />
        <span className="muted small">{t("fClosedHint")}</span>
      </label>
      <label>{t("fGeo")}
        <input value={geo} onChange={(e) => setGeo(e.target.value)} placeholder="42.6492, 77.0817" />
        <span className="muted small">{geo && !parseGeo(geo) ? t("fGeoBad") : t("fGeoHint")}</span>
      </label>
      <fieldset className="acc-fs">
        <legend>{t("fExt")}</legend>
        <p className="muted small" style={{ margin: 0 }}>{t("fExtHint")}</p>
        {ext.map((x, i) => (
          <div key={i} className="acc-inline" style={{ flexWrap: "wrap" }}>
            <select value={x.site} onChange={(e) => setExt(ext.map((y, j) => (j === i ? { ...y, site: e.target.value } : y)))}>
              {["booking", "airbnb", "google", "tripadvisor"].map((s) => <option key={s} value={s}>{ts(`ext.${s}`)}</option>)}
            </select>
            <input inputMode="decimal" style={{ maxWidth: 90 }} value={x.rating} placeholder={x.site === "booking" ? "9,2" : "4,8"} onChange={(e) => setExt(ext.map((y, j) => (j === i ? { ...y, rating: e.target.value } : y)))} />
            <input inputMode="numeric" style={{ maxWidth: 110 }} value={x.count} placeholder={t("fExtCount")} onChange={(e) => setExt(ext.map((y, j) => (j === i ? { ...y, count: e.target.value } : y)))} />
            <input type="url" style={{ flex: 1, minWidth: 200 }} value={x.url} placeholder="https://www.booking.com/hotel/kg/..." onChange={(e) => setExt(ext.map((y, j) => (j === i ? { ...y, url: e.target.value } : y)))} />
            <button type="button" className="btn sm ghost" onClick={() => setExt(ext.filter((_, j) => j !== i))} aria-label={t("remove")}>✕</button>
          </div>
        ))}
        <button type="button" className="btn sm ghost" onClick={() => setExt([...ext, { site: "booking", rating: "", count: "", url: "" }])}>{t("fExtAdd")}</button>
      </fieldset>
      <NameValueEditor title={t("fLocation")} rows={location} onRows={setLocation} note={locationNote} onNote={setLocationNote} namePh={t("fPlace")} valuePh={t("fDistance")} />
      <NameValueEditor title={t("fStock")} rows={stock} onRows={setStock} note={stockNote} onNote={setStockNote} namePh={t("fStockName")} valuePh={t("fStockValue")} />
      <RoomsEditor slug={listing.slug} rooms={rooms} onRooms={setRooms} />
      </>}
      <div className="acc-actions">
        <button className="btn sm" disabled={busy}>{busy ? "…" : t("save")}</button>
        {msg && <span className="muted">{msg}</span>}
      </div>
    </form>
  );
}
