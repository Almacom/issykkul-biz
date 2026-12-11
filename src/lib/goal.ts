import { GA_ID, YM_ID } from "@/components/Analytics";

/**
 * A visitor's real action → a Yandex.Metrika goal (JavaScript event with this identifier) and a GA4 event.
 * Visits with a goal are not counted as bounces. Goals to create in Metrika (Цели → JavaScript-событие):
 * contact_whatsapp, contact_telegram, contact_phone, inquiry_open, inquiry_sent, gallery_open,
 * transfer_request, currency_switch.
 */
export function goal(name: string) {
  try {
    const w = window as unknown as { ym?: (...a: unknown[]) => void; gtag?: (...a: unknown[]) => void };
    w.ym?.(YM_ID, "reachGoal", name);
    if (GA_ID) w.gtag?.("event", name);
  } catch { /* analytics must never break the page */ }
}
