"use client";
import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { SUPABASE_KEY, SUPABASE_URL } from "@/lib/supabase-config";
import { PLACES } from "@/lib/transfers";
import { shrinkImage } from "@/lib/image";

const VEHICLES = ["sedan", "suv", "minivan", "van", "bus"] as const;
const SEATS = [2, 3, 4, 5, 6, 7, 8, 12, 16, 18, 20, 30, 50];
const LANGS = ["Русский", "Кыргызча", "Қазақша", "English", "Türkçe", "中文"];
const MAX_PHOTOS = 5;

/** Application from /become-driver → public.apply_driver() (0014_driver_applications.sql): a pending driver listing. */
export function DriverApplyForm() {
  const t = useTranslations("driverJoin");
  const locale = useLocale() as "ru" | "en" | "ky";
  const [f, setF] = useState({ name: "", whatsapp: "", email: "", company: false, vehicle: "minivan", seats: "6", model: "", plate: "", agree: false });
  const [langs, setLangs] = useState<string[]>(["Русский"]);
  const [cities, setCities] = useState<string[]>([]);
  const [photos, setPhotos] = useState<{ blob: Blob; url: string }[]>([]);
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [err, setErr] = useState("");
  const toggle = (xs: string[], set: (v: string[]) => void, x: string) => set(xs.includes(x) ? xs.filter((y) => y !== x) : [...xs, x]);

  async function addPhotos(files: FileList | null) {
    if (!files) return;
    const picked = [...files].filter((x) => x.type.startsWith("image/")).slice(0, MAX_PHOTOS - photos.length);
    const ready = (await Promise.all(picked.map((x) => shrinkImage(x)))).filter((b): b is Blob => !!b);
    setPhotos((xs) => [...xs, ...ready.map((blob) => ({ blob, url: URL.createObjectURL(blob) }))]);
  }

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!cities.length) { setErr(t("errCities")); return; }
    if (!photos.length) { setErr(t("errPhotos")); return; }
    setErr(""); setState("busy");
    const keys: string[] = [];
    for (const p of photos) {
      const key = `apply/${crypto.randomUUID()}.jpg`;
      const up = await fetch(`${SUPABASE_URL}/storage/v1/object/listing-photos/${key}`, {
        method: "POST", headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, "Content-Type": "image/jpeg" }, body: p.blob,
      }).catch(() => null);
      if (up?.ok) keys.push(key);
    }
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/apply_driver`, {
      method: "POST",
      headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        p_name: f.name, p_whatsapp: f.whatsapp, p_email: f.email, p_company: f.company, p_vehicle: f.vehicle, p_seats: Number(f.seats),
        p_model: f.model, p_plate: f.plate, p_photos: keys, p_languages: langs, p_cities: cities,
      }),
    }).catch(() => null);
    if (res?.ok) { setState("done"); return; }
    const m = String((await res?.json().catch(() => null))?.message ?? "");
    setState("idle");
    setErr(m.includes("too_many") ? t("errTooMany") : m.includes("bad_whatsapp") ? t("errWhatsapp") : m.includes("bad_email") ? t("errEmail") : t("errSend"));
  }

  if (state === "done") return (
    <div className="notice dj-done">
      <b>{t("doneTitle")}</b>
      <p>{t("doneText", { email: f.email })}</p>
      <Link className="btn sm" href="/login">{t("ctaLogin")}</Link>
    </div>
  );

  return (
    <form onSubmit={send} className="acc-form dj-form">
      <fieldset className="acc-fs">
        <legend><span className="dj-num sm">1</span> {t("fContact")}</legend>
        <div className="acc-row">
          <label>{t("fName")}<input required minLength={2} maxLength={80} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
          <label>WhatsApp<input required type="tel" value={f.whatsapp} onChange={(e) => setF({ ...f, whatsapp: e.target.value })} placeholder="+996 555 123 456" /></label>
        </div>
        <label>{t("fEmail")}<input required type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></label>
        <p className="muted small" style={{ margin: 0 }}>{t("fEmailHint")}</p>
      </fieldset>

      <fieldset className="acc-fs">
        <legend><span className="dj-num sm">2</span> {t("fCar")}</legend>
        <div className="dj-radio">
          <label className="acc-check"><input type="radio" checked={!f.company} onChange={() => setF({ ...f, company: false })} />{t("fSolo")}</label>
          <label className="acc-check"><input type="radio" checked={f.company} onChange={() => setF({ ...f, company: true })} />{t("fCompany")}</label>
        </div>
        <div className="acc-row">
          <label>{t("fVehicle")}
            <select value={f.vehicle} onChange={(e) => setF({ ...f, vehicle: e.target.value })}>
              {VEHICLES.map((v) => <option key={v} value={v}>{t(`v.${v}`)}</option>)}
            </select>
          </label>
          <label>{t("fSeats")}
            <select value={f.seats} onChange={(e) => setF({ ...f, seats: e.target.value })}>
              {SEATS.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
        </div>
        <div className="acc-row">
          <label>{t("fModel")}<input required maxLength={80} value={f.model} onChange={(e) => setF({ ...f, model: e.target.value })} placeholder="Toyota Alphard 2015" /></label>
          <label>{t("fPlate")}<input required maxLength={20} value={f.plate} onChange={(e) => setF({ ...f, plate: e.target.value })} placeholder="01KG123ABC" /></label>
        </div>
        <span className="rf-label">{t("fPhotos", { n: MAX_PHOTOS })}</span>
        <div className="rf-photos">
          {photos.map((p, i) => (
            <span key={p.url} className="rf-photo">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.url} alt="" />
              <button type="button" onClick={() => setPhotos(photos.filter((_, j) => j !== i))} aria-label="✕">✕</button>
            </span>
          ))}
          {photos.length < MAX_PHOTOS && <label className="rf-add">＋<input type="file" accept="image/*" multiple onChange={(e) => { addPhotos(e.target.files); e.target.value = ""; }} /></label>}
        </div>
      </fieldset>

      <fieldset className="acc-fs">
        <legend><span className="dj-num sm">3</span> {t("fWhere")}</legend>
        <span className="rf-label">{t("fLangs")}</span>
        <div className="dj-chips">
          {LANGS.map((l) => <button type="button" key={l} className={langs.includes(l) ? "on" : ""} onClick={() => toggle(langs, setLangs, l)}>{l}</button>)}
        </div>
        <span className="rf-label">{t("fCities")}</span>
        <p className="muted small" style={{ margin: 0 }}>{t("fCitiesHint")}</p>
        <div className="dj-chips">
          {PLACES.map((p) => <button type="button" key={p.ru} className={cities.includes(p.ru) ? "on" : ""} onClick={() => toggle(cities, setCities, p.ru)}>{p[locale]}</button>)}
        </div>
      </fieldset>

      <fieldset className="acc-fs">
        <legend><span className="dj-num sm">4</span> {t("fSend")}</legend>
        <label className="acc-check"><input type="checkbox" required checked={f.agree} onChange={(e) => setF({ ...f, agree: e.target.checked })} />
          <span>{t.rich("fAgree", { terms: (c) => <Link href="/terms" target="_blank">{c}</Link> })}</span>
        </label>
        {err && <p className="acc-error" style={{ margin: 0 }}>{err}</p>}
        <button className="btn" disabled={state === "busy"}>{state === "busy" ? "…" : t("ctaSend")}</button>
      </fieldset>
    </form>
  );
}
