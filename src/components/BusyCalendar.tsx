"use client";
import { useEffect, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { SUPABASE_KEY, supabaseApiUrl } from "@/lib/supabase-config";
import { effectivePlan, type DbListing } from "@/lib/listings";

const MONTHS_AHEAD = 12;
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const LOCALES = { ru: "ru-RU", en: "en-GB", ky: "ky-KG" } as const;

/** Month grids (Mon-first) from `from` for `count` months; busy nights marked, past days dimmed; clickable in edit mode. */
export function MonthGrid({ busy, start, count, onToggle }: { busy: Set<string>; start: number; count: number; onToggle?: (day: string) => void }) {
  const locale = useLocale() as keyof typeof LOCALES;
  const loc = LOCALES[locale] ?? "ru-RU";
  const today = iso(new Date());
  const now = new Date();
  const wd = Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(loc, { weekday: "short" }));
  return (
    <div className="cal-months">
      {Array.from({ length: count }, (_, k) => {
        const first = new Date(now.getFullYear(), now.getMonth() + start + k, 1);
        const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
        const pad = (first.getDay() + 6) % 7;
        return (
          <div key={k} className="cal-month">
            <div className="cal-title">{first.toLocaleDateString(loc, { month: "long", year: "numeric" })}</div>
            <div className="cal-grid">
              {wd.map((w) => <span key={w} className="cal-wd">{w}</span>)}
              {Array.from({ length: pad }, (_, i) => <span key={`p${i}`} />)}
              {Array.from({ length: days }, (_, i) => {
                const day = iso(new Date(first.getFullYear(), first.getMonth(), i + 1));
                const past = day < today;
                const cls = `cal-day${past ? " past" : busy.has(day) ? " busy" : " free"}${day === today ? " today" : ""}`;
                return onToggle && !past
                  ? <button type="button" key={day} className={cls} onClick={() => onToggle(day)} aria-pressed={busy.has(day)}>{i + 1}</button>
                  : <span key={day} className={cls}>{i + 1}</span>;
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Host's editor: tap a night to mark it busy / free again. */
export function BusyEditor({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const t = useTranslations("stay.cal");
  const [start, setStart] = useState(0);
  const set = useMemo(() => new Set(value), [value]);
  const toggle = (d: string) => onChange(set.has(d) ? value.filter((x) => x !== d) : [...value, d].sort());
  return (
    <div className="cal">
      <div className="cal-nav">
        <button type="button" className="btn sm ghost" disabled={start === 0} onClick={() => setStart(start - 1)}>←</button>
        <span className="muted small">{t("editHint")}</span>
        <button type="button" className="btn sm ghost" disabled={start >= MONTHS_AHEAD - 2} onClick={() => setStart(start + 1)}>→</button>
      </div>
      <MonthGrid busy={set} start={start} count={2} onToggle={toggle} />
      <Legend />
    </div>
  );
}

function Legend() {
  const t = useTranslations("stay.cal");
  return (
    <p className="cal-legend small muted">
      <span className="cal-day free">1</span> {t("free")} <span className="cal-day busy">1</span> {t("busy")}
    </p>
  );
}

/** Stay page: the Premium host's busy nights, read live (changes show without a rebuild). Nothing for other plans. */
export function BusyCalendar({ slug }: { slug: string }) {
  const t = useTranslations("stay.cal");
  const locale = useLocale() as keyof typeof LOCALES;
  const [state, setState] = useState<{ busy: string[]; updated?: string } | null>(null);
  const [start, setStart] = useState(0);
  useEffect(() => {
    fetch(`${supabaseApiUrl()}/rest/v1/listings?slug=eq.${encodeURIComponent(slug)}&select=plan,plan_until,busy:data->busy,updated:data->>busyUpdated`, {
      headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` },
    })
      .then((r) => (r.ok ? r.json() : []))
      .then((rows: (Pick<DbListing, "plan" | "plan_until"> & { busy: string[] | null; updated: string | null })[]) => {
        const r = rows[0];
        if (r && effectivePlan(r) === "premium" && r.updated) setState({ busy: r.busy ?? [], updated: r.updated });
      })
      .catch(() => {});
  }, [slug]);
  const set = useMemo(() => new Set(state?.busy ?? []), [state]);
  if (!state) return null;
  return (
    <div className="cal">
      <h2 style={{ fontSize: 22, marginBottom: 6 }}>{t("title")}</h2>
      <p className="note" style={{ margin: "0 0 10px" }}>
        {t("updated", { date: new Date(state.updated!).toLocaleDateString(LOCALES[locale] ?? "ru-RU", { day: "numeric", month: "long" }) })}
      </p>
      <div className="cal-nav">
        <button type="button" className="btn sm ghost" disabled={start === 0} onClick={() => setStart(start - 1)} aria-label="←">←</button>
        <button type="button" className="btn sm ghost" disabled={start >= MONTHS_AHEAD - 2} onClick={() => setStart(start + 1)} aria-label="→">→</button>
      </div>
      <MonthGrid busy={set} start={start} count={2} />
      <Legend />
    </div>
  );
}
