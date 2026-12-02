"use client";
import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/navigation";
import { supabase } from "@/lib/supabase";
import { useAccount } from "./useAccount";

type Step = "login" | "verify" | "forgot" | "reset" | "magic" | "magicCode";
const norm = (s: string) => s.trim().toLowerCase();
/** Where to go after signing in: ?next=/path on the same site (e.g. back to the transfer form), else the dashboard. */
export const nextPath = () => {
  if (typeof location === "undefined") return "/cabinet";
  const n = new URLSearchParams(location.search).get("next") ?? "";
  return /^\/(?![/\\])/.test(n) ? n : "/cabinet";
};

/**
 * Sign in with e-mail + password. Also: confirm the e-mail with the code after registration (step "verify"),
 * reset a forgotten password with a code, or sign in with a one-time code without a password.
 */
export function Login({ initialStep = "login", initialEmail = "" }: { initialStep?: Step; initialEmail?: string }) {
  const t = useTranslations("account");
  const locale = useLocale();
  const router = useRouter();
  const { session, loading } = useAccount();
  const [step, setStep] = useState<Step>(initialStep);
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [query, setQuery] = useState(""); // keep ?next= when switching to registration
  useEffect(() => setQuery(location.search), []);
  const redirect = () => `${location.origin}${locale === "ru" ? "" : `/${locale}`}${nextPath()}`;

  useEffect(() => {
    if (!loading && session && step !== "reset") router.replace(nextPath());
  }, [loading, session, router, step]);

  const go = (s: Step) => { setStep(s); setError(""); setInfo(""); setCode(""); };
  const run = async (fn: () => Promise<void>) => { setBusy(true); setError(""); try { await fn(); } finally { setBusy(false); } };
  const errText = (m: string, status?: number) =>
    status === 429 ? t("tooMany") : /invalid login/i.test(m) ? t("badLogin") : /password/i.test(m) && /least|short|weak/i.test(m) ? t("pwShort") : m;

  const signIn = (e: React.FormEvent) => { e.preventDefault(); run(async () => {
    const { error } = await supabase().auth.signInWithPassword({ email: norm(email), password });
    if (!error) { router.replace(nextPath()); return; }
    if (/not confirmed/i.test(error.message)) {
      await supabase().auth.resend({ type: "signup", email: norm(email), options: { emailRedirectTo: redirect() } });
      go("verify"); setInfo(t("notConfirmed")); return;
    }
    setError(errText(error.message, error.status));
  }); };

  const verifySignup = (e: React.FormEvent) => { e.preventDefault(); run(async () => {
    const { error } = await supabase().auth.verifyOtp({ email: norm(email), token: code.trim(), type: "signup" });
    if (error) setError(t("badCode")); else router.replace(nextPath());
  }); };
  const resendSignup = () => run(async () => {
    const { error } = await supabase().auth.resend({ type: "signup", email: norm(email), options: { emailRedirectTo: redirect() } });
    if (error) setError(errText(error.message, error.status)); else setInfo(t("codeResent"));
  });

  const sendReset = (e: React.FormEvent) => { e.preventDefault(); run(async () => {
    const { error } = await supabase().auth.resetPasswordForEmail(norm(email), { redirectTo: redirect() });
    if (error) setError(errText(error.message, error.status)); else go("reset");
  }); };
  const doReset = (e: React.FormEvent) => { e.preventDefault(); run(async () => {
    if (password.length < 8) { setError(t("pwShort")); return; }
    const sb = supabase();
    const { error } = await sb.auth.verifyOtp({ email: norm(email), token: code.trim(), type: "recovery" });
    if (error) { setError(t("badCode")); return; }
    const { error: e2 } = await sb.auth.updateUser({ password });
    if (e2) setError(errText(e2.message, e2.status)); else router.replace(nextPath());
  }); };

  const sendMagic = (e: React.FormEvent) => { e.preventDefault(); run(async () => {
    const { error } = await supabase().auth.signInWithOtp({ email: norm(email), options: { emailRedirectTo: redirect(), shouldCreateUser: false } });
    if (error) setError(/signups not allowed|not found/i.test(error.message) ? t("noAccount") : errText(error.message, error.status)); else go("magicCode");
  }); };
  const verifyMagic = (e: React.FormEvent) => { e.preventDefault(); run(async () => {
    const { error } = await supabase().auth.verifyOtp({ email: norm(email), token: code.trim(), type: "email" });
    if (error) setError(t("badCode")); else router.replace(nextPath());
  }); };

  const emailField = (
    <label>{t("email")}
      <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" />
    </label>
  );
  const codeField = (
    <label>{t("code")}
      <input inputMode="numeric" autoComplete="one-time-code" required value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} maxLength={8} className="code-input" />
    </label>
  );
  const btn = (label: string) => <button className="btn" disabled={busy}>{busy ? "…" : label}</button>;

  return (
    <div className="acc-box">
      {step === "login" && (
        <form onSubmit={signIn} className="acc-form">
          <h1>{t("loginTitle")}</h1>
          {emailField}
          <label>{t("password")}
            <input type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          {btn(t("signIn"))}
          <div className="login-links">
            <button type="button" className="linkbtn" onClick={() => go("forgot")}>{t("forgot")}</button>
            <button type="button" className="linkbtn" onClick={() => go("magic")}>{t("byCode")}</button>
          </div>
          <p className="login-alt">{t("noAccountYet")} <Link href={`/register${query}`}>{t("registerLink")}</Link></p>
        </form>
      )}
      {step === "verify" && (
        <form onSubmit={verifySignup} className="acc-form">
          <h1>{t("verifyTitle")}</h1>
          <p className="muted">{t("verifyLead", { email })}</p>
          {codeField}
          {btn(t("confirm"))}
          <div className="login-links">
            <button type="button" className="linkbtn" onClick={resendSignup} disabled={busy}>{t("resend")}</button>
            <button type="button" className="linkbtn" onClick={() => go("login")}>{t("backToLogin")}</button>
          </div>
        </form>
      )}
      {step === "forgot" && (
        <form onSubmit={sendReset} className="acc-form">
          <h1>{t("forgotTitle")}</h1>
          <p className="muted">{t("forgotLead")}</p>
          {emailField}
          {btn(t("sendCode"))}
          <button type="button" className="linkbtn" onClick={() => go("login")}>{t("backToLogin")}</button>
        </form>
      )}
      {step === "reset" && (
        <form onSubmit={doReset} className="acc-form">
          <h1>{t("resetTitle")}</h1>
          <p className="muted">{t("codeSent", { email })}</p>
          {codeField}
          <label>{t("newPassword")}
            <input type="password" required minLength={8} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          {btn(t("savePassword"))}
          <button type="button" className="linkbtn" onClick={() => go("login")}>{t("backToLogin")}</button>
        </form>
      )}
      {step === "magic" && (
        <form onSubmit={sendMagic} className="acc-form">
          <h1>{t("byCodeTitle")}</h1>
          <p className="muted">{t("byCodeLead")}</p>
          {emailField}
          {btn(t("sendCode"))}
          <button type="button" className="linkbtn" onClick={() => go("login")}>{t("backToLogin")}</button>
        </form>
      )}
      {step === "magicCode" && (
        <form onSubmit={verifyMagic} className="acc-form">
          <h1>{t("byCodeTitle")}</h1>
          <p className="muted">{t("codeSent", { email })}</p>
          {codeField}
          {btn(t("signIn"))}
          <button type="button" className="linkbtn" onClick={() => go("magic")}>{t("otherEmail")}</button>
        </form>
      )}
      {info && <p className="notice" style={{ marginTop: 12 }}>{info}</p>}
      {error && <p className="acc-error">{error}</p>}
    </div>
  );
}
