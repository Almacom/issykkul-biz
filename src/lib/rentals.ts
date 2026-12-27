/**
 * Car rental catalogue (/arenda-avto, /arenda-avto-karakol; 0053_car_rental.sql). Each car is a listing with
 * kind = "rental"; it shows while published and either the free period runs or its "rental" plan is active.
 * Read at build time like the other listings, so a plan that ends disappears with the next build.
 */
import { getDbListings, type DbListing } from "./listings";
import { FALLBACK_RATES } from "./currency";

/** Cars are listed free until this date (exclusive), then only with a paid "rental" plan. */
export const RENTAL_FREE_UNTIL = "2027-02-01";
export const rentalFreeNow = () => new Date().toISOString().slice(0, 10) < RENTAL_FREE_UNTIL;

/** Where cars are handed over (catalogue filter). Labels: messages rent.city.<key>. */
export const RENTAL_CITIES = ["bishkek", "manas", "cholpon-ata", "bosteri", "balykchy", "tamchy", "karakol", "bokonbaevo"] as const;
export const RENTAL_TYPES = ["suv", "crossover", "sedan", "minivan"] as const;
export const RENTAL_DRIVES = ["4wd", "awd", "fwd", "rwd"] as const;
export const RENTAL_SEATS = ["2", "4", "5", "7", "8"] as const;

/** Catalogue pages: path → city filter (null = all). Their text lives in page_overrides like other pages. */
export const RENTAL_LANDINGS: Record<string, string | null> = { "arenda-avto": null, "arenda-avto-karakol": "karakol" };

export interface RentalCar {
  slug: string; name: string; firm?: string; year?: string; type?: string; transmission?: string; drive?: string; seats?: string;
  price?: number; currency: "USD" | "KGS"; cities: string[]; photos: string[]; whatsapp?: string; telegram?: string; phone?: string;
  site?: string; terms?: string; description?: string; paid: boolean;
}

/** Price per day in som, for sorting cars priced in dollars and in som together. */
export const priceSom = (c: Pick<RentalCar, "price" | "currency">) => (c.price ? (c.currency === "USD" ? c.price * FALLBACK_RATES.USD : c.price) : Infinity);

export function rentalVisible(r: Pick<DbListing, "kind" | "status" | "plan" | "plan_until">, today = new Date().toISOString().slice(0, 10)) {
  if (r.kind !== "rental" || r.status !== "published") return false;
  const paid = r.plan === "rental" && (!r.plan_until || r.plan_until >= today);
  return paid || today < RENTAL_FREE_UNTIL;
}

export async function getRentalCars(city: string | null = null): Promise<RentalCar[]> {
  const rows = await getDbListings();
  const today = new Date().toISOString().slice(0, 10);
  const out: RentalCar[] = [];
  for (const r of rows.values()) {
    if (!rentalVisible(r, today)) continue;
    const d = r.data as Record<string, unknown>;
    const str = (k: string) => (typeof d[k] === "string" && d[k] ? String(d[k]) : typeof d[k] === "number" ? String(d[k]) : undefined);
    const cities = Array.isArray(d.cities) ? (d.cities as string[]) : [];
    if (city && !cities.includes(city)) continue;
    out.push({
      slug: r.slug, name: r.name, firm: str("firm"), year: str("year"), type: str("vehicle"), transmission: str("transmission"),
      drive: str("drive"), seats: str("seats"), price: typeof d.price === "number" ? d.price : undefined,
      currency: d.currency === "KGS" ? "KGS" : "USD", cities, photos: Array.isArray(d.photos) ? (d.photos as string[]) : [],
      whatsapp: r.whatsapp ?? undefined, telegram: r.telegram ?? undefined, phone: r.phone ?? undefined,
      site: str("site"), terms: str("terms"), description: str("description"),
      paid: r.plan === "rental" && (!r.plan_until || r.plan_until >= today),
    });
  }
  // paid cars first, then by price
  return out.sort((a, b) => +b.paid - +a.paid || priceSom(a) - priceSom(b));
}
