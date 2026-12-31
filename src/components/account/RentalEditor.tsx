"use client";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { supabase, type Listing } from "@/lib/supabase";
import { YEARS, listingPhotoUrl } from "@/lib/drivers";
import { RENTAL_CITIES, RENTAL_DRIVES, RENTAL_SEATS, RENTAL_TYPES } from "@/lib/rentals";
import { PhotosEditor } from "./StayDetailsEditor";

/** A guest fills the car in first and signs up last (owner, Dec 2026): the form waits here until the cabinet opens it again. */
const DRAFT = "rental-draft";
const readDraft = (): { f?: Record<string, string>; cities?: string[] } => {
  try { return typeof localStorage === "undefined" ? {} : JSON.parse(localStorage.getItem(DRAFT) ?? "{}"); } catch { return {}; }
};

const newSlug = () => `car-${Math.random().toString(36).slice(2, 10)}`;

/**
 * Add or edit a rental car (kind = "rental", 0053_car_rental.sql). A new car is saved as pending; the admin
 * publishes it in «Новые объекты». Photos go to Storage listing-photos/<slug>/.
 */
export function RentalEditor({ uid, listing, onSaved, onCancel }: { uid?: string; listing?: Listing; onSaved: (l: Listing) => void; onCancel?: () => void }) {
  const t = useTranslations("rent");
  const ta = useTranslations("account");
  const router = useRouter();
  const d = listing?.data ?? {};
  const [draft] = useState(() => (listing ? {} : readDraft()));
  const [slug] = useState(listing?.slug ?? newSlug());
  const [f, setF] = useState({
    name: listing?.name ?? "", year: d.year ?? "", vehicle: d.vehicle ?? "crossover", transmission: d.transmission ?? "auto",
    drive: d.drive ?? "", seats: d.seats ?? "5", price: d.price ? String(d.price) : "", currency: d.currency ?? "USD",
    firm: d.firm ?? "", whatsapp: listing?.whatsapp ?? "", telegram: listing?.telegram ?? "", phone: listing?.phone ?? "",
    site: d.site ?? "", terms: d.terms ?? "", description: d.description ?? "",
    ...draft.f,
  });
  const [cities, setCities] = useState<string[]>(d.cities ?? draft.cities ?? []);
  const [photos, setPhotos] = useState<string[]>((d.photos ?? []).map(listingPhotoUrl));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  async function save(e?: React.FormEvent) {
    e?.preventDefault();
    if (!cities.length) { setMsg(t("needCity")); return; }
    if (!uid) {
      localStorage.setItem(DRAFT, JSON.stringify({ f, cities }));
      router.push(`/register?role=owner&next=${encodeURIComponent("/cabinet?add=rental#rentals")}`);
      return;
    }
    setBusy(true); setMsg("");
    const site = f.site.trim();
    const data = {
      ...(listing?.data ?? {}),
      year: f.year || undefined, vehicle: f.vehicle, transmission: f.transmission as "auto" | "manual", drive: f.drive || undefined,
      seats: f.seats || undefined, price: parseInt(f.price.replace(/\D/g, ""), 10) || undefined, currency: f.currency as "USD" | "KGS",
      firm: f.firm.trim() || undefined, site: /^https?:\/\//.test(site) ? site : site ? `https://${site}` : undefined,
      terms: f.terms.trim().slice(0, 300) || undefined, description: f.description.trim().slice(0, 1000) || undefined,
      cities, photos,
    };
    const row = { name: f.name.trim(), whatsapp: f.whatsapp.trim() || null, telegram: f.telegram.trim().replace(/^@/, "") || null, phone: f.phone.trim() || null, data };
    const q = listing
      ? supabase().from("listings").update(row).eq("id", listing.id)
      : supabase().from("listings").insert({ ...row, slug, kind: "rental", owner_id: uid, status: "pending", plan: "start" });
    const { data: saved, error } = await q.select().single();
    setBusy(false);
    if (error) setMsg(error.message);
    else { if (!listing) localStorage.removeItem(DRAFT); setMsg(listing ? ta("saved") : t("addedPending")); onSaved(saved as Listing); }
  }

  // back from sign-up with a draft: save the car at once, as the guest already pressed the button
  const auto = useRef(false);
  useEffect(() => {
    if (auto.current || !uid || listing || !draft.f?.name) return;
    auto.current = true;
    save();
  }, [uid]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <form onSubmit={save} className="acc-form">
      <div className="acc-row">
        <label>{t("fModel")}<input required value={f.name} onChange={set("name")} placeholder="Toyota RAV4" /></label>
        <label>{t("fYear")}<select value={f.year} onChange={set("year")}><option value="">—</option>{YEARS.map((y) => <option key={y}>{y}</option>)}</select></label>
      </div>
      <div className="acc-row">
        <label>{t("fType")}<select value={f.vehicle} onChange={set("vehicle")}>{RENTAL_TYPES.map((k) => <option key={k} value={k}>{t(`type.${k}`)}</option>)}</select></label>
        <label>{t("fGear")}<select value={f.transmission} onChange={set("transmission")}><option value="auto">{t("gear.auto")}</option><option value="manual">{t("gear.manual")}</option></select></label>
        <label>{t("fDrive")}<select value={f.drive} onChange={set("drive")}><option value="">—</option>{RENTAL_DRIVES.map((k) => <option key={k} value={k}>{t(`drive.${k}`)}</option>)}</select></label>
        <label>{t("fSeats")}<select value={f.seats} onChange={set("seats")}>{RENTAL_SEATS.map((n) => <option key={n}>{n}</option>)}</select></label>
      </div>
      <div className="acc-row">
        <label>{t("fPrice")}<input required inputMode="numeric" value={f.price} onChange={set("price")} placeholder="55" /></label>
        <label>{t("fCurrency")}<select value={f.currency} onChange={set("currency")}><option value="USD">$ USD</option><option value="KGS">{t("som")}</option></select></label>
        <label>{t("fFirm")}<input value={f.firm} onChange={set("firm")} placeholder={t("fFirmPh")} /></label>
      </div>
      <span className="rf-label">{t("fCities")}</span>
      <div className="dj-chips">
        {RENTAL_CITIES.map((c) => <button type="button" key={c} className={cities.includes(c) ? "on" : ""} onClick={() => setCities((xs) => (xs.includes(c) ? xs.filter((x) => x !== c) : [...xs, c]))}>{t(`city.${c}`)}</button>)}
      </div>
      <div className="acc-row">
        <label>WhatsApp<input required value={f.whatsapp} onChange={set("whatsapp")} placeholder="+996 555 123 456" /></label>
        <label>Telegram<input value={f.telegram} onChange={set("telegram")} placeholder="username" /></label>
        <label>{t("fPhone")}<input value={f.phone} onChange={set("phone")} placeholder="+996 555 123 456" /></label>
      </div>
      <label>{t("fSite")}<input value={f.site} onChange={set("site")} placeholder="https://" /></label>
      <label>{t("fTerms")}<input maxLength={300} value={f.terms} onChange={set("terms")} placeholder={t("fTermsPh")} /></label>
      <label>{t("fDesc")}<textarea rows={3} maxLength={1000} value={f.description} onChange={set("description")} /></label>
      <div>
        <p className="small" style={{ margin: "0 0 6px" }}><b>{t("fPhotos")}</b></p>
        {listing ? <PhotosEditor slug={slug} photos={photos} onPhotos={setPhotos} max={10} hint={t("fPhotosHint")} /> : <p className="muted small" style={{ margin: 0 }}>{t("photosAfter")}</p>}
      </div>
      <div className="acc-actions">
        <button className="btn" disabled={busy}>{busy ? "…" : listing ? ta("save") : uid ? t("addBtn") : t("guestNext")}</button>
        {onCancel && <button type="button" className="btn ghost" onClick={onCancel}>{ta("close")}</button>}
        {msg && <span className="small">{msg}</span>}
      </div>
    </form>
  );
}
