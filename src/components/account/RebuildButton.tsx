"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { supabase } from "@/lib/supabase";

/** /admin: put dashboard edits (listings, pages, reviews, photos) on the live site — starts a rebuild (/api/rebuild). */
export function RebuildButton() {
  const t = useTranslations("rebuild");
  const [state, setState] = useState<"idle" | "busy" | "ok" | "err">("idle");
  const [msg, setMsg] = useState("");

  async function go() {
    if (!confirm(t("confirm"))) return;
    setState("busy");
    const { data } = await supabase().auth.getSession();
    const res = await fetch("/api/rebuild", { method: "POST", headers: { Authorization: `Bearer ${data.session?.access_token ?? ""}` } }).catch(() => null);
    const body = res ? await res.json().catch(() => ({})) : {};
    if (res?.ok) { setState("ok"); setMsg(t("started")); return; }
    setState("err");
    setMsg(body.error === "not_configured" ? t("notConfigured") : body.error === "admins_only" ? t("adminsOnly") : t("failed"));
  }

  return (
    <div className="rebuild">
      <button className="btn sm" onClick={go} disabled={state === "busy" || state === "ok"}>{state === "busy" ? "…" : `⟳ ${t("button")}`}</button>
      {msg && <span className={`small ${state === "err" ? "acc-error" : "muted"}`}>{msg}</span>}
    </div>
  );
}
