"use client";
import { useCallback, useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase, type Profile } from "@/lib/supabase";

/** Current session and profile; `loading` is true until the stored session has been read. */
export function useAccount() {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  const loadProfile = useCallback(async (s: Session | null) => {
    if (!s) { setProfile(null); return; }
    try {
      const { data } = await supabase().from("profiles").select("*").eq("id", s.user.id).maybeSingle();
      setProfile((data as Profile) ?? null);
    } catch { setProfile(null); }
  }, []);

  useEffect(() => {
    const sb = supabase();
    let alive = true;
    // never leave the page on «…»: if the stored session cannot be read (slow network, in-app browser), show the page anyway
    const giveUp = setTimeout(() => { if (alive) setLoading(false); }, 8000);
    sb.auth.getSession()
      .then(async ({ data }) => {
        if (!alive) return;
        setSession(data.session);
        await loadProfile(data.session);
      })
      .catch(() => {})
      .finally(() => { clearTimeout(giveUp); if (alive) setLoading(false); });
    // Supabase runs this callback while it holds its auth lock: calling Supabase inside it directly deadlocks
    // (sign-in hangs on «…»), so the profile is loaded right after the callback returns.
    const { data: sub } = sb.auth.onAuthStateChange((_e, s) => {
      setSession(s);
      setTimeout(() => { if (alive) loadProfile(s); }, 0);
    });
    return () => { alive = false; clearTimeout(giveUp); sub.subscription.unsubscribe(); };
  }, [loadProfile]);

  return { session, profile, loading, reloadProfile: () => loadProfile(session) };
}
