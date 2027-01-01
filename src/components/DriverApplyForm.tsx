"use client";
import { useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { SUPABASE_KEY, supabaseApiUrl } from "@/lib/supabase-config";
import { PLACES } from "@/lib/transfers";
import { LANGS, SEATS, DRIVES, VEHICLES, YEARS } from "@/lib/drivers";
import { shrinkImage } from "@/lib/image";
import { supabase } from "@/lib/supabase";
import { useAccount } from "./account/useAccount";
import { Login } from "./account/Login";

const MAX_PHOTOS = 5;
/** Steps (owner, Jan 2027, like pro.yandex sign-up): a short first screen, then the car, the places, the account last. */
const STEPS = 4;

/** Application from /become-driver → public.apply_driver() (0014_driver_applications.sql): a pending driver listing. */
export function DriverApplyForm() {
  const t = useTranslations("driverJoin");
  const locale = useLocale() as "ru" | "en" | "ky";
  const { session } = useAccount();
  const [f, setF] = useState({ name: "", whatsapp: "", email: "", password: "", password2: "", company: false, vehicle: "minivan", seats: "6", drive: "", year: "", model: "", plate: "", agree: false });
  const [langs, setLangs] = useState<string[]>(["Русский"]);
  const [cities, setCities] = useState<string[]>([]);
  const [photos, setPhotos] = useState<{ blob: Blob; url: string }[]>([]);
  // "verify": a new account was created, the driver enters the e-mail code; "done": signed in already, or existing account
  const [state, setState] = useState<"idle" | "busy" | "done" | "verify" | "exists">("idle");
  // signed in: the application goes to this account, no password needed
  useEffect(() => {
    if (session?.user.email) setF((x) => (x.email ? x : { ...x, email: session.user.email! }));
  }, [session]);
  // prefill from a posted ride («Зарегистрироваться как водитель» in RidesFeed): ?name=&wa=&model=
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    const name = q.get("name") ?? "", wa = q.get("wa") ?? "", model = q.get("model") ?? "";
    if (name || wa || model) setF((x) => ({ ...x, name: x.name || name, whatsapp: x.whatsapp || wa, model: x.model || model }));
  }, []);
  const [err, setErr] = useState("");
  const [step, setStep] = useState(1);
  const form = useRef<HTMLFormElement>(null);
  const go = (n: number) => {
    setErr(""); setStep(n);
    requestAnimationFrame(() => form.current?.scrollIntoView({ block: "start", behavior: "smooth" }));
  };
  /** «Далее»: the visible fields must be valid; photos and places are checked by hand */
  function next() {
    if (!form.current?.reportValidity()) return;
    if (step === 2 && !photos.length) { setErr(t("errPhotos")); return; }
    if (step === 3 && !cities.length) { setErr(t("errCities")); return; }
    go(step + 1);
  }
  const toggle = (xs: string[], set: (v: string[]) => void, x: string) => set(xs.includes(x) ? xs.filter((y) => y !== x) : [...xs, x]);

  async function addPhotos(files: FileList | null) {
    if (!files) return;
    const picked = [...files].filter((x) => x.type.startsWith("image/")).slice(0, MAX_PHOTOS - photos.length);
    const ready = (await Promise.all(picked.map((x) => shrinkImage(x)))).filter((b): b is Blob => !!b);
    setPhotos((xs) => [...xs, ...ready.map((blob) => ({ blob, url: URL.createObjectURL(blob) }))]);
  }

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (step < STEPS) { next(); return; }
    if (!cities.length) { setErr(t("errCities")); return; }
    if (!photos.length) { setErr(t("errPhotos")); return; }
    if (!session) {
      if (f.password.length < 8) { setErr(t("errPassword")); return; }
      if (f.password !== f.password2) { setErr(t("errPassword2")); return; }
    }
    setErr(""); setState("busy");
    const keys: string[] = [];
    for (const p of photos) {
      const key = `apply/${crypto.randomUUID()}.jpg`;
      const up = await fetch(`${supabaseApiUrl()}/storage/v1/object/listing-photos/${key}`, {
        method: "POST", headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, "Content-Type": "image/jpeg" }, body: p.blob,
      }).catch(() => null);
      if (up?.ok) keys.push(key);
    }
    // the application (a pending driver listing); signed in → it belongs to this account at once,
    // otherwise claim_driver_applications() links it after the e-mail is confirmed
    const args = {
      p_name: f.name, p_whatsapp: f.whatsapp, p_email: f.email, p_company: f.company, p_vehicle: f.vehicle, p_seats: Number(f.seats),
      p_model: f.model, p_plate: f.plate, p_photos: keys, p_languages: langs, p_cities: cities, p_drive: f.drive || null,
    };
    let { error } = await supabase().rpc("apply_driver", { ...args, p_year: f.year ? Number(f.year) : null });
    // DB without 0044_car_year.sql: no p_year argument yet → send the year inside the model name
    if (error?.code === "PGRST202") ({ error } = await supabase().rpc("apply_driver", { ...args, p_model: [f.model.trim(), f.year].filter(Boolean).join(" ") }));
    if (error) {
      const m = error.message;
      setState("idle");
      setErr(m.includes("driver_exists") ? t("errExists") : m.includes("blocked") ? t("errBlocked") : m.includes("too_many") ? t("errTooMany") : m.includes("bad_whatsapp") ? t("errWhatsapp") : m.includes("bad_email") ? t("errEmail") : t("errSend"));
      return;
    }
    if (session) { setState("done"); return; }
    // the driver's account: role "driver", name and WhatsApp in the profile; a 6-digit code confirms the e-mail
    const email = f.email.trim().toLowerCase();
    const { data, error: e2 } = await supabase().auth.signUp({
      email, password: f.password,
      options: { data: { role: "driver", full_name: f.name.trim(), phone: f.whatsapp.trim() }, emailRedirectTo: `${location.origin}${locale === "ru" ? "" : `/${locale}`}/cabinet` },
    });
    if (e2) { setState("exists"); return; } // the application is saved; the account part can be done from /login
    setState(data.user && data.user.identities?.length === 0 ? "exists" : "verify");
  }

  if (state === "verify") return (
    <div className="dj-done">
      <p className="notice"><b>{t("doneTitle")}</b> {t("verifyNote")}</p>
      <Login initialStep="verify" initialEmail={f.email.trim().toLowerCase()} />
    </div>
  );
  if (state === "exists") return (
    <div className="notice dj-done">
      <b>{t("doneTitle")}</b>
      <p>{t("existsText", { email: f.email })}</p>
      <Link className="btn sm" href="/login">{t("ctaLogin")}</Link>
    </div>
  );
  if (state === "done") return (
    <div className="notice dj-done">
      <b>{t("doneTitle")}</b>
      <p>{t("doneSignedIn")}</p>
      <Link className="btn sm" href="/cabinet">{t("ctaCabinet")}</Link>
    </div>
  );

  const nav = (
    <div className="dj-nav">
      {step > 1 && <button type="button" className="btn ghost" onClick={() => go(step - 1)}>{t("back")}</button>}
      {step < STEPS
        ? <button className="btn">{t("next")}</button>
        : <button className="btn" disabled={state === "busy"}>{state === "busy" ? "…" : t("ctaSend")}</button>}
    </div>
  );
  return (
    <form ref={form} onSubmit={send} className="acc-form dj-form">
      <div className="dj-progress" aria-label={t("stepOf", { n: step, total: STEPS })}>
        <span className="muted small">{t("stepOf", { n: step, total: STEPS })}</span>
        <div className="dj-bar"><i style={{ width: `${(step / STEPS) * 100}%` }} /></div>
      </div>

      {step === 1 && (
      <fieldset className="acc-fs">
        <legend>{t("fAbout")}</legend>
        <label>{t("fName")}<input required minLength={2} maxLength={80} autoComplete="name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
        <label>WhatsApp<input required type="tel" autoComplete="tel" value={f.whatsapp} onChange={(e) => setF({ ...f, whatsapp: e.target.value })} placeholder="+996 555 123 456" /></label>
        <label>{t("fModel")}<input required maxLength={80} value={f.model} onChange={(e) => setF({ ...f, model: e.target.value })} placeholder="Toyota Alphard" /></label>
        {!session && <p className="muted small" style={{ margin: 0 }}>{t("fHaveAccount")} <Link href="/login?next=%2Fbecome-driver%23apply">{t("ctaLogin")}</Link></p>}
      </fieldset>
      )}

      {step === 2 && (
      <fieldset className="acc-fs">
        <legend>{t("fCar")}</legend>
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
          <label>{t("fDrive")}
            <select required value={f.drive} onChange={(e) => setF({ ...f, drive: e.target.value })}>
              <option value="" disabled>{t("fDrivePick")}</option>
              {DRIVES.map((d) => <option key={d} value={d}>{t(`d.${d}`)}</option>)}
            </select>
          </label>
          <label>{t("fYear")}
            <select required value={f.year} onChange={(e) => setF({ ...f, year: e.target.value })}>
              <option value="" disabled>{t("fDrivePick")}</option>
              {YEARS.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
          </label>
        </div>
        <label>{t("fPlate")}<input required maxLength={20} value={f.plate} onChange={(e) => setF({ ...f, plate: e.target.value })} placeholder="01KG123ABC" /></label>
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
      )}

      {step === 3 && (
      <fieldset className="acc-fs">
        <legend>{t("fWhere")}</legend>
        <span className="rf-label">{t("fCities")}</span>
        <p className="muted small" style={{ margin: 0 }}>{t("fCitiesHint")}</p>
        <div className="dj-chips">
          {PLACES.map((p) => <button type="button" key={p.ru} className={cities.includes(p.ru) ? "on" : ""} onClick={() => toggle(cities, setCities, p.ru)}>{p[locale]}</button>)}
        </div>
        <span className="rf-label">{t("fLangs")}</span>
        <div className="dj-chips">
          {LANGS.map((l) => <button type="button" key={l} className={langs.includes(l) ? "on" : ""} onClick={() => toggle(langs, setLangs, l)}>{l}</button>)}
        </div>
      </fieldset>
      )}

      {step === 4 && (
      <fieldset className="acc-fs">
        <legend>{t("fAccountStep")}</legend>
        <label>{t("fEmail")}<input required type="email" autoComplete="email" readOnly={!!session} value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></label>
        {!session ? (
          <>
            <div className="acc-row">
              <label>{t("fPassword")}<input type="password" required minLength={8} autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></label>
              <label>{t("fPassword2")}<input type="password" required minLength={8} autoComplete="new-password" value={f.password2} onChange={(e) => setF({ ...f, password2: e.target.value })} /></label>
            </div>
            <p className="muted small" style={{ margin: 0 }}>{t("fAccountHint")} <Link href="/login">{t("ctaLogin")}</Link></p>
          </>
        ) : <p className="muted small" style={{ margin: 0 }}>{t("fSignedInHint")}</p>}
        <label className="acc-check"><input type="checkbox" required checked={f.agree} onChange={(e) => setF({ ...f, agree: e.target.checked })} />
          <span>{t.rich("fAgree", { terms: (c) => <Link href="/terms" target="_blank">{c}</Link> })}</span>
        </label>
      </fieldset>
      )}

      {err && <p className="acc-error" style={{ margin: 0 }}>{err}</p>}
      {nav}
    </form>
  );
}
