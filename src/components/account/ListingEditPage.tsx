"use client";
import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { supabase, type Listing } from "@/lib/supabase";
import { useAccount } from "./useAccount";
import { ListingEditor } from "./ListingEditor";

/** Edits one listing by slug: for admins, or for the owner of that listing (RLS checks it again on save). */
export function ListingEditPage() {
  const t = useTranslations("account");
  const slug = useSearchParams().get("slug") ?? "";
  const { session, profile, loading } = useAccount();
  const [listing, setListing] = useState<Listing | null | undefined>(undefined);

  useEffect(() => {
    if (!session || !slug) return;
    supabase().from("listings").select("*").eq("slug", slug).maybeSingle().then(({ data }) => setListing((data as Listing) ?? null));
  }, [session, slug]);

  if (loading) return <p className="muted">…</p>;
  if (!session) return (
    <div className="acc-box">
      <h1>{t("editListing")}</h1>
      <p className="muted">{t("editNeedLogin")}</p>
      <Link className="btn" href="/login">{t("loginTitle")}</Link>
    </div>
  );
  if (listing === undefined) return <p className="muted">…</p>;
  const isAdmin = profile?.role === "admin" || profile?.role === "superadmin";
  if (!listing || !(isAdmin || listing.owner_id === session.user.id)) return (
    <div className="acc-box">
      <h1>{t("editListing")}</h1>
      <p className="muted">{t("editNoAccess")}</p>
      <Link className="btn" href="/cabinet">{t("cabinet")}</Link>
    </div>
  );
  return (
    <div className="acc">
      <div className="acc-head">
        <div><h1 style={{ margin: 0 }}>{listing.name}</h1><p className="muted small" style={{ margin: 0 }}>{t("editListing")}</p></div>
        <div className="acc-actions">
          {listing.kind === "stay" && <Link className="btn sm ghost" href={`/stays/${listing.slug}`}>{t("editBackToPage")}</Link>}
          <Link className="btn sm ghost" href={isAdmin ? "/admin#all" : "/cabinet"}>{isAdmin ? t("admin") : t("cabinet")}</Link>
        </div>
      </div>
      <ListingEditor listing={listing} onSaved={setListing} />
      <p className="muted small">{t("editAfterBuild")}</p>
    </div>
  );
}
