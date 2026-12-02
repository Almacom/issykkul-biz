"use client";
import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { supabase } from "@/lib/supabase";
import { formatSom } from "@/lib/data";

interface Req {
  id: number; plan: string; period: "month" | "year"; amount: number; method: string | null; note: string | null;
  status: "pending" | "activated" | "rejected"; created_at: string;
  listings: { name: string; slug: string; kind: string; plan: string; plan_until: string | null } | null;
  profiles: { email: string | null; full_name: string | null; phone: string | null } | null;
}

/** Admin: plan payments reported by hosts and drivers (plan_requests, 0022) — check the money arrived, then activate. */
export function PaymentsAdmin({ onChange }: { onChange: () => void }) {
  const t = useTranslations("planBuy");
  const tp = useTranslations("pricing.plans");
  const [rows, setRows] = useState<Req[] | null>(null);
  const [all, setAll] = useState(false);
  const load = useCallback(async () => {
    let q = supabase().from("plan_requests").select("*, listings(name, slug, kind, plan, plan_until), profiles(email, full_name, phone)").order("created_at", { ascending: false }).limit(100);
    if (!all) q = q.eq("status", "pending");
    const { data } = await q;
    setRows((data as Req[]) ?? []);
  }, [all]);
  useEffect(() => { load(); }, [load]);

  async function decide(r: Req, ok: boolean) {
    if (!ok && !confirm(t("rejectConfirm"))) return;
    const { error } = await supabase().rpc("decide_plan_request", { p_id: r.id, p_activate: ok });
    if (error) alert(error.message); else { load(); onChange(); }
  }

  return (
    <section className="acc-sec">
      <div className="sub-nav">
        <a href="#payments" className={!all ? "on" : ""} onClick={(e) => { e.preventDefault(); setAll(false); }}>{t("adminPending")}</a>
        <a href="#payments" className={all ? "on" : ""} onClick={(e) => { e.preventDefault(); setAll(true); }}>{t("adminAll")}</a>
      </div>
      {rows?.length === 0 && <p className="muted">{t("adminEmpty")}</p>}
      {rows?.map((r) => (
        <div key={r.id} className="acc-card">
          <div className="acc-card-head">
            <div>
              <h3 style={{ margin: 0 }}>{r.listings?.kind === "stay" ? <Link href={`/stays/${r.listings.slug}`} target="_blank">{r.listings.name}</Link> : r.listings?.name}</h3>
              <p style={{ margin: "4px 0 0" }}><b>{tp(`${r.plan}.name`)}</b> · {t(r.period)} · <b>{formatSom(r.amount)} сом</b>{r.method ? ` · ${r.method}` : ""}</p>
              <p className="muted small" style={{ margin: "4px 0 0" }}>
                {[r.profiles?.full_name, r.profiles?.email, r.profiles?.phone].filter(Boolean).join(" · ")} · {new Date(r.created_at).toLocaleString("ru-RU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
              </p>
              {r.listings && r.listings.plan !== "start" && r.listings.plan_until && (
                <p className="muted small" style={{ margin: "4px 0 0" }}>{t("current", { plan: tp(`${r.listings.plan}.name`), date: new Date(r.listings.plan_until).toLocaleDateString("ru-RU") })}</p>
              )}
            </div>
            <span className={`tag ${r.status === "pending" ? "st-pending" : r.status === "activated" ? "st-published" : "st-hidden"}`}>{t(`st.${r.status}`)}</span>
          </div>
          {r.note && <p className="acc-quote">{r.note}</p>}
          {r.status === "pending" && (
            <div className="acc-actions">
              <button className="btn sm" onClick={() => decide(r, true)}>{t("activate")}</button>
              <button className="btn sm ghost" onClick={() => decide(r, false)}>{t("reject")}</button>
            </div>
          )}
        </div>
      ))}
    </section>
  );
}
