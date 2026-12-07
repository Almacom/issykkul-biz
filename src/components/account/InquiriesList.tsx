"use client";
import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { supabase } from "@/lib/supabase";
import { waNumber } from "@/lib/phone";

interface Inquiry {
  id: number; listing_slug: string; name: string; whatsapp: string; date_from: string | null; date_to: string | null;
  guests: string | null; message: string | null; status: "new" | "answered" | "closed"; created_at: string;
}
const d = (x: string | null) => (x ? new Date(x + "T12:00:00").toLocaleDateString("ru-RU", { day: "numeric", month: "short" }) : "");

/**
 * Tourists' questions about free rooms (inquiries, 0021). A host sees those for his listings (RLS),
 * an admin sees all (`all`). Answer in WhatsApp, then mark as answered.
 */
export function InquiriesList({ all = false, names = {} }: { all?: boolean; names?: Record<string, string> }) {
  const t = useTranslations("inquiry");
  const [rows, setRows] = useState<Inquiry[] | null>(null);
  const load = useCallback(async () => {
    const { data } = await supabase().from("inquiries").select("*").order("created_at", { ascending: false }).limit(all ? 200 : 50);
    setRows((data as Inquiry[]) ?? []);
  }, [all]);
  useEffect(() => { load(); }, [load]);

  async function mark(r: Inquiry, status: Inquiry["status"]) {
    const { error } = await supabase().from("inquiries").update({ status }).eq("id", r.id);
    if (!error) setRows((xs) => (xs ?? []).map((x) => (x.id === r.id ? { ...x, status } : x)));
  }

  if (rows === null) return <p className="muted">…</p>;
  if (!all && rows.length === 0) return null;
  const fresh = rows.filter((r) => r.status === "new").length;
  return (
    <section className="acc-sec" id="inquiries" style={{ scrollMarginTop: 90 }}>
      <h2>{t("listTitle")} {fresh ? <span className="nav-count">{fresh}</span> : null}</h2>
      {rows.length === 0 && <p className="muted">{t("listEmpty")}</p>}
      {rows.map((r) => {
        const wa = `https://wa.me/${waNumber(r.whatsapp)}?text=${encodeURIComponent(t("waReply", { name: r.name }))}`;
        return (
          <div key={r.id} className={`acc-card${r.status === "new" ? " inq-new" : ""}`}>
            <div className="acc-card-head">
              <div>
                <h3 style={{ margin: 0 }}>{r.name} {r.guests ? <span className="muted small">· {r.guests}</span> : null}</h3>
                <p className="muted small" style={{ margin: "4px 0 0" }}>
                  {r.date_from ? `${d(r.date_from)}${r.date_to ? ` — ${d(r.date_to)}` : ""} · ` : ""}
                  {(all || Object.keys(names).length > 1) && <><Link href={`/stays/${r.listing_slug}`} target="_blank">{names[r.listing_slug] ?? r.listing_slug}</Link> · </>}
                  {new Date(r.created_at).toLocaleString("ru-RU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                </p>
              </div>
              <span className={`tag ${r.status === "new" ? "st-pending" : r.status === "answered" ? "st-published" : "st-hidden"}`}>{t(`status.${r.status}`)}</span>
            </div>
            {r.message && <p className="acc-quote">{r.message}</p>}
            <div className="acc-actions">
              <a className="btn sm" href={wa} target="_blank" rel="noopener" onClick={() => r.status === "new" && mark(r, "answered")}>{t("reply")} · {r.whatsapp}</a>
              {r.status !== "closed" && <button className="btn sm ghost" onClick={() => mark(r, "closed")}>{t("close")}</button>}
            </div>
          </div>
        );
      })}
    </section>
  );
}
