"use client";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { supabase } from "@/lib/supabase";
import { useAccount } from "./account/useAccount";

/** "Edit" on a stay page — shown only to admins and to the owner of this listing. */
export function EditStayButton({ slug }: { slug: string }) {
  const t = useTranslations("account");
  const { session, profile } = useAccount();
  const [can, setCan] = useState(false);
  useEffect(() => {
    if (!session || !profile) { setCan(false); return; }
    if (profile.role === "admin" || profile.role === "superadmin") { setCan(true); return; }
    supabase().from("listings").select("id").eq("slug", slug).eq("owner_id", session.user.id).maybeSingle()
      .then(({ data }) => setCan(!!data));
  }, [session, profile, slug]);
  if (!can) return null;
  return <Link className="btn sm edit-stay" href={`/cabinet/edit?slug=${encodeURIComponent(slug)}`}>✎ {t("edit")}</Link>;
}
