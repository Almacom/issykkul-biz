"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { supabase } from "@/lib/supabase";
import { RichEditor } from "./RichEditor";
import { withExtraVillages } from "@/lib/villages-extra";

interface PageRow { path: string; section: string; h1: string }
interface Override {
  path: string; section: string | null; h1: string | null; seo_title: string | null; seo_description: string | null;
  html: string | null; hidden: boolean; is_new: boolean; updated_at: string; stay_village?: string | null;
}

const SECTIONS = ["guide", "guide/sela", "guide/ekskursii", "guide/plyazhi", "guide/kak-dobratsya", "guide/kogda-ehat", "guide/tury", "blog", "rasskazy"];
const fileOf = (path: string) => `/content/articles/${path.replace(/^\//, "").replace(/\//g, "__")}.json`;
const slugify = (s: string) => s.toLowerCase().trim().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "");

/** Admin: edit any text page (migrated or new); edits live in page_overrides and reach the site on the next build. */
export function PagesAdmin({ uid }: { uid: string }) {
  const t = useTranslations("pagesAdmin");
  const ts = useTranslations("guide.sections");
  const [pages, setPages] = useState<PageRow[]>([]);
  const [over, setOver] = useState<Record<string, Override>>({});
  const [q, setQ] = useState("");
  const [sec, setSec] = useState("");
  const [edit, setEdit] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [idx, { data }] = await Promise.all([
      fetch("/content/articles/index.json").then((r) => r.json()).catch(() => []),
      supabase().from("page_overrides").select("*"),
    ]);
    const o: Record<string, Override> = {};
    for (const r of (data as Override[]) ?? []) o[r.path] = r;
    const list: PageRow[] = (idx as PageRow[]).map((a) => ({ path: a.path, section: a.section, h1: o[a.path]?.h1 || a.h1 }));
    for (const r of Object.values(o)) if (r.is_new && !list.some((a) => a.path === r.path)) list.push({ path: r.path, section: r.section ?? "guide", h1: r.h1 ?? r.path });
    setPages(list);
    setOver(o);
  }, []);
  useEffect(() => { load(); }, [load]);

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return pages.filter((p) => (!sec || p.section === sec) && (!s || p.h1.toLowerCase().includes(s) || p.path.includes(s))).slice(0, 80);
  }, [pages, q, sec]);

  if (edit) return <PageEditor key={edit} path={edit} override={over[edit]} uid={uid} onClose={() => { setEdit(null); load(); }} />;

  return (
    <section className="acc-sec">
      <p className="muted">{t("lead")}</p>
      <div className="acc-inline" style={{ maxWidth: 820 }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("search")} />
        <select className="f-search" style={{ maxWidth: 220 }} value={sec} onChange={(e) => setSec(e.target.value)}>
          <option value="">{t("allSections")}</option>
          {SECTIONS.map((s) => <option key={s} value={s}>{ts(s)}</option>)}
        </select>
      </div>
      <NewPage uid={uid} onCreated={(p) => { load(); setEdit(p); }} />
      <ul className="acc-list">
        {shown.map((p) => {
          const o = over[p.path];
          return (
            <li key={p.path} style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
              <span>
                <b>{p.h1}</b> <span className="muted small">{p.path}</span>{" "}
                {o?.is_new && <span className="tag st-published">{t("new")}</span>}{" "}
                {o && !o.is_new && !o.hidden && <span className="tag st-pending">{t("edited")}</span>}{" "}
                {o?.hidden && <span className="tag st-hidden">{t("hidden")}</span>}
              </span>
              <span className="acc-actions">
                <a className="btn sm ghost" href={p.path} target="_blank" rel="noopener">{t("open")}</a>
                <button className="btn sm" onClick={() => setEdit(p.path)}>{t("edit")}</button>
              </span>
            </li>
          );
        })}
      </ul>
      {pages.length > shown.length && <p className="muted small">{t("narrow", { n: pages.length })}</p>}
    </section>
  );
}

function NewPage({ uid, onCreated }: { uid: string; onCreated: (path: string) => void }) {
  const t = useTranslations("pagesAdmin");
  const ts = useTranslations("guide.sections");
  const [open, setOpen] = useState(false);
  const [sec, setSec] = useState("guide");
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [err, setErr] = useState("");

  async function create(e: React.FormEvent) {
    e.preventDefault();
    const s = slugify(slug);
    if (!s) { setErr(t("slugHint")); return; }
    const path = `/${sec}/${s}`;
    const { error } = await supabase().from("page_overrides").insert({ path, section: sec, h1: title.trim(), html: "", is_new: true, updated_by: uid });
    if (error) setErr(error.code === "23505" ? t("exists") : error.message);
    else { setOpen(false); onCreated(path); }
  }

  if (!open) return <button className="btn sm ghost" style={{ justifySelf: "start" }} onClick={() => setOpen(true)}>{t("newPage")}</button>;
  return (
    <form className="acc-form acc-card" onSubmit={create}>
      <div className="acc-row">
        <label>{t("section")}
          <select value={sec} onChange={(e) => setSec(e.target.value)}>{SECTIONS.map((s) => <option key={s} value={s}>{ts(s)}</option>)}</select>
        </label>
        <label>{t("title")}<input required value={title} onChange={(e) => setTitle(e.target.value)} /></label>
        <label>{t("slug")}<input required value={slug} onChange={(e) => setSlug(e.target.value)} placeholder="ozero-kol-tor" /></label>
      </div>
      <p className="muted small" style={{ margin: 0 }}>{t("address")}: /{sec}/{slugify(slug) || "…"}</p>
      {err && <p className="acc-error" style={{ margin: 0 }}>{err}</p>}
      <div className="acc-actions">
        <button className="btn sm">{t("create")}</button>
        <button type="button" className="btn sm ghost" onClick={() => setOpen(false)}>{t("cancel")}</button>
      </div>
    </form>
  );
}

function PageEditor({ path, override, uid, onClose }: { path: string; override?: Override; uid: string; onClose: () => void }) {
  const t = useTranslations("pagesAdmin");
  const [base, setBase] = useState<{ h1: string; seoTitle: string; seoDescription: string; html: string; section: string } | null | undefined>(undefined);
  const [f, setF] = useState({ h1: "", seo_title: "", seo_description: "", hidden: false, stay_village: "" });
  const [villages, setVillages] = useState<{ slug: string; name: { ru: string } }[]>([]);
  useEffect(() => {
    fetch("/content/villages.json").then((r) => r.json()).then((xs: { slug: string; name: { ru: string } }[]) => setVillages(withExtraVillages(xs))).catch(() => {});
  }, []);
  const [html, setHtml] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    fetch(fileOf(path)).then((r) => (r.ok ? r.json() : null)).catch(() => null).then((a) => {
      setBase(a);
      setF({
        h1: override?.h1 ?? a?.h1 ?? "", seo_title: override?.seo_title ?? a?.seoTitle ?? "",
        seo_description: override?.seo_description ?? a?.seoDescription ?? "", hidden: override?.hidden ?? false,
        stay_village: override?.stay_village ?? "",
      });
      setHtml(override?.html ?? a?.html ?? "");
    });
  }, [path, override]);

  async function save() {
    setBusy(true);
    const { error } = await supabase().from("page_overrides").upsert({
      path, section: override?.section ?? base?.section ?? (path.split("/").slice(1, -1).join("/") || "guide"),
      h1: f.h1.trim() || null, seo_title: f.seo_title.trim() || null, seo_description: f.seo_description.trim() || null,
      html, hidden: f.hidden, stay_village: f.stay_village || null, is_new: override?.is_new ?? !base, updated_by: uid, updated_at: new Date().toISOString(),
    });
    setBusy(false);
    setMsg(error ? error.message : t("saved"));
  }
  async function reset() {
    if (!confirm(override?.is_new ? t("deleteConfirm") : t("resetConfirm"))) return;
    await supabase().from("page_overrides").delete().eq("path", path);
    onClose();
  }

  if (base === undefined) return <p className="muted">…</p>;
  return (
    <section className="acc-sec">
      <div className="acc-head">
        <div><h2 style={{ margin: 0 }}>{f.h1 || path}</h2><p className="muted small" style={{ margin: 0 }}>{path}</p></div>
        <div className="acc-actions">
          <a className="btn sm ghost" href={path} target="_blank" rel="noopener">{t("open")}</a>
          <button className="btn sm ghost" onClick={onClose}>← {t("back")}</button>
        </div>
      </div>
      <div className="acc-form">
        <label>{t("title")}<input value={f.h1} onChange={(e) => setF({ ...f, h1: e.target.value })} /></label>
        <div className="acc-row">
          <label>{t("seoTitle")}<input value={f.seo_title} onChange={(e) => setF({ ...f, seo_title: e.target.value })} maxLength={120} /></label>
          <label>{t("seoDescription")}<input value={f.seo_description} onChange={(e) => setF({ ...f, seo_description: e.target.value })} maxLength={300} /></label>
        </div>
        <label>{t("content")}</label>
        <RichEditor key={path} value={html} onChange={setHtml} minHeight={420} />
        <label>{t("staysLabel")}
          <select value={f.stay_village} onChange={(e) => setF({ ...f, stay_village: e.target.value })}>
            <option value="">{t("staysAuto")}</option>
            <option value="none">{t("staysNone")}</option>
            {villages.map((v) => <option key={v.slug} value={v.slug}>{v.name.ru}</option>)}
            {f.stay_village.includes(",") && (
              <option value={f.stay_village}>{f.stay_village.split(",").map((x) => villages.find((v) => v.slug === x.trim())?.name.ru ?? x).join(", ")}</option>
            )}
          </select>
        </label>
        <label className="acc-check"><input type="checkbox" checked={f.hidden} onChange={(e) => setF({ ...f, hidden: e.target.checked })} />{t("hideOnSite")}</label>
        <div className="acc-actions">
          <button className="btn" onClick={save} disabled={busy}>{busy ? "…" : t("save")}</button>
          {override && <button className="btn sm ghost" onClick={reset}>{override.is_new ? t("delete") : t("reset")}</button>}
          {msg && <span className="muted small">{msg}</span>}
        </div>
        <p className="muted small" style={{ margin: 0 }}>{t("afterBuild")}</p>
      </div>
    </section>
  );
}
