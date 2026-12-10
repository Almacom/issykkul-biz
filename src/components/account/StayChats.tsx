"use client";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { supabase } from "@/lib/supabase";

interface Row {
  id: number; slug: string; stay: string; name: string; status: "new" | "answered" | "booked" | "closed"; booked: boolean;
  role: "host" | "tourist"; date_from: string | null; date_to: string | null; guests: string | null; last_at: string; last: string | null; unread: boolean;
}
const day = (x: string | null) => (x ? new Date(x + "T12:00:00").toLocaleDateString("ru-RU", { day: "numeric", month: "short" }) : "");

/** The signed-in user's stay chats (my_stay_chats(), 0045): questions to their Start-plan stays and their own questions as a tourist. */
export function StayChats() {
  const t = useTranslations("chat");
  const [rows, setRows] = useState<Row[] | null>(null);
  useEffect(() => {
    supabase().rpc("my_stay_chats").then(({ data }) => setRows((data as Row[]) ?? []));
  }, []);
  if (!rows || rows.length === 0) return null;
  const unread = rows.filter((r) => r.unread).length;
  return (
    <section className="acc-sec" id="chats" style={{ scrollMarginTop: 90 }}>
      <h2>{t("listTitle")} {unread ? <span className="nav-count">{unread}</span> : null}</h2>
      {rows.some((r) => r.role === "host" && !r.booked) && <p className="muted small">{t("listHint")}</p>}
      <div className="chat-list">
        {rows.map((r) => (
          <Link key={r.id} href={`/chat?id=${r.id}`} className={`chat-row${r.unread ? " unread" : ""}`}>
            <div>
              <b>{r.role === "host" ? r.name : r.stay}</b>
              <span className="muted small"> · {[r.role === "host" ? r.stay : "", r.date_from ? `${day(r.date_from)}${r.date_to ? ` — ${day(r.date_to)}` : ""}` : "", r.guests].filter(Boolean).join(" · ")}</span>
              {r.last && <div className="muted small chat-last">{r.last}</div>}
            </div>
            <span className={`tag ${r.status === "booked" ? "st-published" : r.status === "closed" ? "st-hidden" : "st-pending"}`}>{t(`status.${r.status}`)}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
