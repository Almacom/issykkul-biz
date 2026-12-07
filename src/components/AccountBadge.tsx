"use client";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import { supabase } from "@/lib/supabase";
import { useAccount } from "./account/useAccount";

type Who = "superadmin" | "admin" | "driver" | "owner" | "tourist" | "user";

/**
 * Header: who is signed in. Guests see «Войти»; signed-in visitors see their role
 * (super admin, admin, driver, host, or no listings yet) and a menu with the dashboard and sign-out.
 */
export function AccountBadge() {
  const t = useTranslations("account");
  const { session, profile, loading } = useAccount();
  const [who, setWho] = useState<Who | null>(null);
  const ref = useRef<HTMLDetailsElement>(null);
  const pathname = usePathname();

  useEffect(() => {
    if (!session || !profile) { setWho(null); return; }
    if (profile.role === "superadmin" || profile.role === "admin") { setWho(profile.role); return; }
    if (profile.role === "tourist") { setWho("tourist"); return; }
    // hosts and drivers: by the listings they own
    supabase().from("listings").select("kind").eq("owner_id", session.user.id).then(({ data }) => {
      const kinds = new Set((data ?? []).map((r: { kind: string }) => r.kind));
      setWho(kinds.has("driver") ? "driver" : kinds.has("stay") ? "owner" : profile.role === "driver" ? "driver" : "user");
    });
  }, [session, profile]);

  // close the menu on navigation
  useEffect(() => { if (ref.current) ref.current.open = false; }, [pathname]);

  if (loading) return <span className="acct-slot" />;
  if (!session) return <Link className="btn sm ghost acct-login" href="/login">{t("signIn")}</Link>;
  const email = session.user.email ?? "";
  const role = who ? t(`who.${who}`) : "…";
  const isAdmin = who === "admin" || who === "superadmin";
  return (
    <details className={`acct acct-${who ?? "user"}`} ref={ref}>
      <summary title={`${role} · ${email}`}>
        <span className="acct-ava">{(email[0] ?? "?").toUpperCase()}</span>
        <span className="acct-role">{role}</span>
      </summary>
      <div className="acct-menu">
        <div className="acct-head"><b>{role}</b><span className="muted small">{email}</span></div>
        {/* admins: one entry — the admin dashboard; their own listings are a button there */}
        <Link href={isAdmin ? "/admin" : "/cabinet"}>{t("cabinet")}</Link>
        {who === "tourist" && <Link href="/transfers">{t("newTransfer")}</Link>}
        <button type="button" onClick={async () => { await supabase().auth.signOut(); location.href = "/"; }}>{t("signOut")}</button>
      </div>
    </details>
  );
}
