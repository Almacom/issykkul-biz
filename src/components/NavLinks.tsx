"use client";
import { useEffect, useState } from "react";
import { Link, usePathname } from "@/i18n/navigation";
import { supabase } from "@/lib/supabase";
import { useAccount } from "./account/useAccount";

type Item = { href: string; label: string };

/**
 * Main menu. A signed-in driver gets a short menu of his own (transfer requests with the number of new ones,
 * his cars, the driver plan) instead of the tourist / host sections.
 */
export function NavLinks({ items, driverItems }: { items: Item[]; driverItems: Item[] }) {
  const path = usePathname();
  const { profile } = useAccount();
  const isDriver = profile?.role === "driver";
  const [fresh, setFresh] = useState(0);
  useEffect(() => {
    if (!isDriver) return;
    supabase().rpc("driver_open_requests").then(({ data }) => {
      setFresh(((data as { my_price: number | null }[]) ?? []).filter((r) => !r.my_price).length);
    });
  }, [isDriver]);
  const list = isDriver ? driverItems : items;
  return (
    <nav className="main">
      {list.map((i, k) => {
        const base = i.href.split("#")[0];
        const on = base === "/" ? path === "/" : path.startsWith(base) && (!isDriver || k === 0);
        return (
          <Link key={i.href} href={i.href} className={on ? "on" : undefined}>
            {i.label}
            {isDriver && k === 0 && fresh > 0 && <span className="nav-count">{fresh}</span>}
          </Link>
        );
      })}
    </nav>
  );
}
