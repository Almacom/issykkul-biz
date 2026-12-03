"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { supabase } from "@/lib/supabase";
import { reviewPhotoUrl } from "@/lib/review-photos";

export interface PendingReview {
  id: number; listing_slug: string; author: string; from_place: string | null; traveled_with: string | null;
  stay_month: string | null; rating: number; title: string | null; text: string; created_at: string; photos?: string[]; status?: string;
  reply?: string | null; reply_by?: "owner" | "service" | null;
}
interface OldReview { id: number; author: string; from: string; rating: number; date: string; title: string; text: string; with: string }
interface Override { review_id: number; listing_slug: string; author: string | null; title: string | null; text: string | null; rating: number | null; hidden: boolean; reply?: string | null; reply_by?: "owner" | "service" | null }
interface StayRow { slug: string; name: string; reviewCount: number }

/** One row of the "all reviews" list: a migrated review (with the admin's edits) or one written on the new site. */
type Row = { key: string; kind: "old" | "new"; id: number; author: string; title: string; text: string; rating: number; date: string; hidden: boolean; edited: boolean; photos: string[];
  reply: string; reply_by: "owner" | "service" };

const PER_PAGE = 30;

/** Admin: reviews waiting for approval, and every review of a stay (old ones included) to edit or hide. */
export function ReviewsAdmin({ uid, pending, onDecide, total }: {
  uid: string; pending: PendingReview[]; onDecide: (id: number, status: "published" | "rejected") => void; total: number;
}) {
  const t = useTranslations("account");
  const [mode, setMode] = useState<"pending" | "all">(pending.length ? "pending" : "all");
  return (
    <section className="acc-sec">
      <div className="sub-nav">
        <a href="#reviews" className={mode === "pending" ? "on" : ""} onClick={(e) => { e.preventDefault(); setMode("pending"); }}>{t("revPending")} ({pending.length})</a>
        <a href="#reviews" className={mode === "all" ? "on" : ""} onClick={(e) => { e.preventDefault(); setMode("all"); }}>{t("revAll")} ({total.toLocaleString("ru-RU")})</a>
      </div>
      {mode === "pending" ? <PendingList pending={pending} onDecide={onDecide} /> : <AllReviews uid={uid} />}
    </section>
  );
}

function Photos({ keys }: { keys: string[] }) {
  if (!keys.length) return null;
  return (
    <div className="review-photos">
      {keys.map((k) => (
        <a key={k} href={reviewPhotoUrl(k)} target="_blank" rel="noopener">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={reviewPhotoUrl(k)} alt="" />
        </a>
      ))}
    </div>
  );
}

function PendingList({ pending, onDecide }: { pending: PendingReview[]; onDecide: (id: number, status: "published" | "rejected") => void }) {
  const t = useTranslations("account");
  if (!pending.length) return <p className="muted">{t("empty")}</p>;
  return (
    <>
      {pending.map((r) => (
        <div key={r.id} className="acc-card">
          <h3><Link href={`/stays/${r.listing_slug}`} target="_blank">{r.listing_slug}</Link> · {"★".repeat(r.rating)}<span className="muted">{"★".repeat(5 - r.rating)}</span></h3>
          <p><b>{r.author}</b>{[r.from_place, r.traveled_with, r.stay_month].filter(Boolean).map((x) => ` · ${x}`).join("")}</p>
          {r.title && <p><b>{r.title}</b></p>}
          <p className="acc-quote">{r.text}</p>
          <Photos keys={r.photos ?? []} />
          <ReplyBox reply={r.reply ?? ""} by={r.reply_by ?? "owner"} onSave={async (reply, by) => {
            const { error } = await supabase().from("reviews").update({
              reply: reply.trim() || null, reply_by: reply.trim() ? by : null, reply_at: reply.trim() ? new Date().toISOString() : null,
            }).eq("id", r.id);
            if (error) { alert(error.message); return false; }
            r.reply = reply.trim() || null; r.reply_by = by;
            return true;
          }} />
          <p className="muted small">{new Date(r.created_at).toLocaleString("ru-RU")}</p>
          <div className="acc-actions">
            <button className="btn sm" onClick={() => onDecide(r.id, "published")}>{t("publish")}</button>
            <button className="btn sm ghost" onClick={() => onDecide(r.id, "rejected")}>{t("reject")}</button>
          </div>
        </div>
      ))}
      <p className="muted small">{t("reviewsHint")}</p>
    </>
  );
}

function AllReviews({ uid }: { uid: string }) {
  const t = useTranslations("account");
  const [stays, setStays] = useState<StayRow[]>([]);
  const [slug, setSlug] = useState("");
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [page, setPage] = useState(0);
  const [edit, setEdit] = useState<string | null>(null);

  useEffect(() => {
    fetch("/content/stays/index.json").then((r) => r.json()).then((xs: StayRow[]) =>
      setStays(xs.filter((s) => s.reviewCount > 0).sort((a, b) => b.reviewCount - a.reviewCount))).catch(() => {});
  }, []);

  const load = useCallback(async (s: string) => {
    if (!s) { setRows(null); return; }
    const sb = supabase();
    const [old, { data: over }, { data: fresh }] = await Promise.all([
      fetch(`/content/reviews/${s}.json`).then((r) => (r.ok ? r.json() : [])).catch(() => []) as Promise<OldReview[]>,
      sb.from("review_overrides").select("*").eq("listing_slug", s),
      sb.from("reviews").select("*").eq("listing_slug", s).in("status", ["published", "rejected"]).order("created_at", { ascending: false }),
    ]);
    const o = new Map(((over as Override[]) ?? []).map((x) => [x.review_id, x]));
    setRows([
      ...((fresh as PendingReview[]) ?? []).map((r): Row => ({
        key: `n${r.id}`, kind: "new", id: r.id, author: r.author, title: r.title ?? "", text: r.text, rating: r.rating,
        date: r.created_at.slice(0, 10), hidden: r.status === "rejected", edited: false, photos: r.photos ?? [],
        reply: r.reply ?? "", reply_by: r.reply_by ?? "owner",
      })),
      ...old.map((r): Row => {
        const x = o.get(r.id);
        return {
          key: `o${r.id}`, kind: "old", id: r.id, author: x?.author ?? r.author, title: x?.title ?? r.title, text: x?.text ?? r.text,
          rating: x?.rating ?? r.rating, date: r.date, hidden: !!x?.hidden, edited: !!x, photos: [],
          reply: x?.reply ?? "", reply_by: x?.reply_by ?? "owner",
        };
      }),
    ]);
    setPage(0);
  }, []);
  useEffect(() => { load(slug); }, [slug, load]);

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (rows ?? []).filter((r) => !s || r.author.toLowerCase().includes(s) || r.text.toLowerCase().includes(s) || r.title.toLowerCase().includes(s));
  }, [rows, q]);
  const pages = Math.max(1, Math.ceil(shown.length / PER_PAGE));

  async function save(r: Row, patch: Partial<Row>) {
    const sb = supabase();
    const next = { ...r, ...patch };
    const { error } = r.kind === "old"
      ? await sb.from("review_overrides").upsert({
          review_id: r.id, listing_slug: slug, author: next.author, title: next.title, text: next.text, rating: next.rating,
          hidden: next.hidden, updated_by: uid, updated_at: new Date().toISOString(),
          reply: next.reply.trim() || null, reply_by: next.reply.trim() ? next.reply_by : null, reply_at: next.reply.trim() ? new Date().toISOString() : null,
        })
      : await sb.from("reviews").update({
          author: next.author, title: next.title || null, text: next.text, rating: next.rating, status: next.hidden ? "rejected" : "published",
          reply: next.reply.trim() || null, reply_by: next.reply.trim() ? next.reply_by : null, reply_at: next.reply.trim() ? new Date().toISOString() : null,
        }).eq("id", r.id);
    if (error) { alert(error.message); return false; }
    setRows((xs) => (xs ?? []).map((x) => (x.key === r.key ? { ...next, edited: r.kind === "old" ? true : x.edited } : x)));
    return true;
  }
  async function reset(r: Row) {
    if (!confirm(t("revResetConfirm"))) return;
    const { error } = await supabase().from("review_overrides").delete().eq("review_id", r.id);
    if (error) alert(error.message); else load(slug);
  }

  return (
    <>
      <div className="acc-inline" style={{ flexWrap: "wrap" }}>
        <select className="f-search" style={{ maxWidth: 360 }} value={slug} onChange={(e) => setSlug(e.target.value)}>
          <option value="">{t("revPickStay")}</option>
          {stays.map((s) => <option key={s.slug} value={s.slug}>{s.name} ({s.reviewCount})</option>)}
        </select>
        {rows && <input value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} placeholder={t("revSearch")} />}
      </div>
      {rows && (
        <div className="acc-actions" style={{ justifyContent: "space-between", alignItems: "center" }}>
          <span className="muted small">{t("foundN", { n: shown.length })} · <Link href={`/stays/${slug}`} target="_blank">{t("open")}</Link></span>
          {pages > 1 && (
            <span className="acc-actions" style={{ alignItems: "center" }}>
              <button className="btn sm ghost" disabled={page === 0} onClick={() => setPage(page - 1)}>←</button>
              <span className="muted small">{t("pageOf", { n: page + 1, of: pages })}</span>
              <button className="btn sm ghost" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>→</button>
            </span>
          )}
        </div>
      )}
      {shown.slice(page * PER_PAGE, (page + 1) * PER_PAGE).map((r) => (
        <div key={r.key} className="acc-card" style={r.hidden ? { opacity: 0.6 } : undefined}>
          {edit === r.key ? (
            <ReviewEditor row={r} onCancel={() => setEdit(null)} onSave={async (p) => { if (await save(r, p)) setEdit(null); }} />
          ) : (
            <>
              <p style={{ margin: 0 }}>
                <b>{r.author}</b> · {"★".repeat(r.rating)}<span className="muted">{"★".repeat(Math.max(0, 5 - r.rating))}</span>
                <span className="muted small"> · {r.date}</span>{" "}
                {r.kind === "new" && <span className="tag st-published">{t("revNew")}</span>}{" "}
                {r.edited && <span className="tag st-pending">{t("edited")}</span>}{" "}
                {r.hidden && <span className="tag st-hidden">{t("status.hidden")}</span>}
              </p>
              {r.title && <p style={{ margin: "6px 0 0" }}><b>{r.title}</b></p>}
              <p className="acc-quote">{r.text}</p>
              <Photos keys={r.photos} />
              <ReplyBox reply={r.reply} by={r.reply_by} onSave={(reply, by) => save(r, { reply, reply_by: by })} />
              <div className="acc-actions">
                <button className="btn sm" onClick={() => setEdit(r.key)}>{t("edit")}</button>
                <button className="btn sm ghost" onClick={() => save(r, { hidden: !r.hidden })}>{r.hidden ? t("publish") : t("hide")}</button>
                {r.kind === "old" && r.edited && <button className="btn sm ghost" onClick={() => reset(r)}>{t("revReset")}</button>}
              </div>
            </>
          )}
        </div>
      ))}
      {rows && <p className="muted small">{t("afterBuildReviews")}</p>}
    </>
  );
}

function ReviewEditor({ row, onSave, onCancel }: { row: Row; onSave: (p: Partial<Row>) => void; onCancel: () => void }) {
  const t = useTranslations("account");
  const [f, setF] = useState({ author: row.author, title: row.title, text: row.text, rating: row.rating || 5 });
  return (
    <form className="acc-form" onSubmit={(e) => { e.preventDefault(); onSave(f); }}>
      <div className="acc-row">
        <label>{t("revAuthor")}<input required maxLength={80} value={f.author} onChange={(e) => setF({ ...f, author: e.target.value })} /></label>
        <label>{t("revRating")}
          <select value={f.rating} onChange={(e) => setF({ ...f, rating: Number(e.target.value) })}>
            {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{"★".repeat(n)}</option>)}
          </select>
        </label>
      </div>
      <label>{t("revTitle")}<input maxLength={200} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
      <label>{t("revText")}<textarea required rows={8} maxLength={10000} value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} /></label>
      <div className="acc-actions">
        <button className="btn sm">{t("save")}</button>
        <button type="button" className="btn sm ghost" onClick={onCancel}>{t("cancel")}</button>
      </div>
    </form>
  );
}

/** Public reply under a review (host or service); shown on the site after the next build. */
function ReplyBox({ reply, by, onSave }: { reply: string; by: "owner" | "service"; onSave: (reply: string, by: "owner" | "service") => Promise<boolean> | boolean }) {
  const t = useTranslations("account");
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(reply);
  const [who, setWho] = useState(by);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setText(reply); setWho(by); }, [reply, by]);
  if (!open) return (
    <div className="rev-reply-admin">
      {reply ? (
        <div className="review-reply"><b>{by === "owner" ? t("revReplyOwner") : t("revReplyService")}</b><p>{reply}</p></div>
      ) : null}
      <button type="button" className="btn sm ghost" onClick={() => setOpen(true)}>{reply ? t("edit") + " · " + t("revReply").toLowerCase() : t("revReplyAdd")}</button>
    </div>
  );
  return (
    <div className="acc-form rev-reply-admin">
      <label>{t("revReply")}<textarea rows={3} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} placeholder={t("revReplyPh")} /></label>
      <label>{t("revReplyBy")}
        <select value={who} onChange={(e) => setWho(e.target.value as "owner" | "service")}>
          <option value="owner">{t("revReplyOwner")}</option>
          <option value="service">{t("revReplyService")}</option>
        </select>
      </label>
      <div className="acc-actions">
        <button type="button" className="btn sm" disabled={busy} onClick={async () => { setBusy(true); const ok = await onSave(text, who); setBusy(false); if (ok) setOpen(false); }}>{t("revReplySave")}</button>
        <button type="button" className="btn sm ghost" onClick={() => { setText(reply); setWho(by); setOpen(false); }}>{t("cancel")}</button>
      </div>
    </div>
  );
}
