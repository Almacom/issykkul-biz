"use client";
import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { supabase } from "@/lib/supabase";
import { Login, nextPath } from "./Login";

/**
 * Registration: role (tourist, host or driver), name, e-mail, password → a 6-digit code from the e-mail confirms it.
 * The role goes in the sign-up metadata; handle_new_user() (0016_signup_role.sql) writes it to the profile.
 */
export function Register() {
  const t = useTranslations("account");
  const locale = useLocale();
  const [f, setF] = useState({ role: "", name: "", whatsapp: "", email: "", password: "", password2: "" });
  const [query, setQuery] = useState("");
  // the role is known from where the visitor came: ?role=owner (pricing, footer), ?role=tourist, or the transfer form
  // (?next=/transfers…); then only that card shows, with a link to pick another one
  const [fixed, setFixed] = useState(false);
  useEffect(() => {
    setQuery(location.search);
    const r = new URLSearchParams(location.search).get("role");
    const role = r === "owner" || r === "tourist" || r === "driver" ? r : nextPath().startsWith("/transfers") ? "tourist" : "";
    if (role) { setF((x) => (x.role ? x : { ...x, role })); setFixed(true); }
  }, []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!f.role) { setError(t("pickRole")); return; }
    if (!/^\+?[0-9 ()-]{7,20}$/.test(f.whatsapp.trim()) || f.whatsapp.replace(/\D/g, "").length < 9) { setError(t("waBad")); return; }
    if (f.password.length < 8) { setError(t("pwShort")); return; }
    if (f.password !== f.password2) { setError(t("pwMismatch")); return; }
    setBusy(true); setError("");
    const email = f.email.trim().toLowerCase();
    const { data, error } = await supabase().auth.signUp({
      email, password: f.password,
      options: { data: { role: f.role, full_name: f.name.trim(), phone: f.whatsapp.trim() }, emailRedirectTo: `${location.origin}${locale === "ru" ? "" : `/${locale}`}${nextPath()}` },
    });
    setBusy(false);
    if (error) { setError(error.status === 429 ? t("tooMany") : /password/i.test(error.message) ? t("pwShort") : error.message); return; }
    // an existing confirmed account comes back without identities: send the person to sign in
    if (data.user && data.user.identities?.length === 0) { setError(t("alreadyRegistered")); return; }
    setSent(true);
  }

  if (sent) return <Login initialStep="verify" initialEmail={f.email.trim().toLowerCase()} />;

  const roleCard = (role: "tourist" | "owner" | "driver", icon: string) => (
    <label className={`role-card${f.role === role ? " on" : ""}`}>
      <input type="radio" name="role" value={role} checked={f.role === role} onChange={() => setF({ ...f, role })} />
      <span className="role-ico">{icon}</span>
      <b>{t(`roleCard.${role}.title`)}</b>
      <span className="muted small">{t(`roleCard.${role}.text`)}</span>
    </label>
  );
  return (
    <div className="acc-box">
      <form onSubmit={submit} className="acc-form">
        <h1>{t("registerTitle")}</h1>
        <span className="rf-label">{t("whoAreYou")}</span>
        {fixed && f.role ? (
          <div className="role-fixed">
            <div className="role-cards">{roleCard(f.role as "tourist" | "owner" | "driver", f.role === "owner" ? "🏡" : f.role === "driver" ? "🚐" : "🧳")}</div>
            <button type="button" className="linkbtn small" onClick={() => setFixed(false)}>{t("otherRole")}</button>
          </div>
        ) : <div className="role-cards three">{roleCard("tourist", "🧳")}{roleCard("owner", "🏡")}{roleCard("driver", "🚐")}</div>}
        {f.role === "driver" && (
          <div className="notice">
            <p style={{ margin: "0 0 10px" }}>{t("driverGoForm")}</p>
            <Link className="btn" href="/become-driver#apply">{t("driverGoFormBtn")}</Link>
          </div>
        )}
        {f.role !== "driver" && <>
        <label>{t("fullName")}<input required minLength={2} maxLength={80} autoComplete="name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
        <label>WhatsApp<input type="tel" required autoComplete="tel" value={f.whatsapp} onChange={(e) => setF({ ...f, whatsapp: e.target.value })} placeholder="+996 555 123 456" />
          <span className="muted small">{t("waHint")}</span>
        </label>
        <label>{t("email")}<input type="email" required autoComplete="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} placeholder="name@example.com" /></label>
        <div className="acc-row">
          <label>{t("password")}<input type="password" required minLength={8} autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></label>
          <label>{t("password2")}<input type="password" required minLength={8} autoComplete="new-password" value={f.password2} onChange={(e) => setF({ ...f, password2: e.target.value })} /></label>
        </div>
        <span className="muted small">{t("pwHint")}</span>
        <button className="btn" disabled={busy}>{busy ? "…" : t("registerBtn")}</button>
        </>}
        <p className="login-alt">{t("haveAccount")} <Link href={`/login${query}`}>{t("signIn")}</Link></p>
      </form>
      {error && <p className="acc-error">{error}{error === t("alreadyRegistered") && <> <Link href="/login">{t("signIn")}</Link></>}</p>}
    </div>
  );
}
