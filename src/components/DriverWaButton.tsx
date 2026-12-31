"use client";

/** WhatsApp button on a driver card (/transfers); clicks go to contact_clicks as `driver-<slug>`. */
export function DriverWaButton({ slug, wa, text, label }: { slug: string; wa: string; text: string; label: string }) {
  const track = () => { try { navigator.sendBeacon("/api/track", JSON.stringify({ kind: "driver", id: slug, channel: "whatsapp" })); } catch { /* ignore */ } };
  return (
    <a className="btn sm wa rt-drv-wa" href={`https://wa.me/${wa}?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener nofollow" onClick={track} aria-label={label}>
      WhatsApp
    </a>
  );
}
