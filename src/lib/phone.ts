/**
 * Digits for a wa.me link. People type numbers in local formats; WhatsApp needs the international one:
 * Kyrgyzstan 0501 922 727 / 501 922 727 → 996501922727, Kazakhstan / Russia 8 771 396 4791 → 77713964791.
 * Same rules as public.phone_digits() in the DB (0039_far_requests.sql, 0041_phone_ru_kz.sql).
 */
export function waNumber(n: string | null | undefined): string {
  const d = (n ?? "").replace(/\D/g, "");
  if (/^0\d{9}$/.test(d)) return "996" + d.slice(1);
  if (/^[2-9]\d{8}$/.test(d)) return "996" + d;
  if (/^8\d{10}$/.test(d)) return "7" + d.slice(1);
  return d;
}
