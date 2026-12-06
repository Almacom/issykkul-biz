import { STORAGE_PUBLIC, proxiedStorage } from "./supabase-config";

/** Vehicle types, seats and languages offered in the driver application and the driver's car editor. */
export const VEHICLES = ["sedan", "suv", "minivan", "van", "bus"] as const;
/** Drive type of the car (listings.data.drive). */
export const DRIVES = ["fwd", "rwd", "awd"] as const;
export const SEATS = [2, 3, 4, 5, 6, 7, 8, 12, 16, 18, 20, 30, 50];
export const LANGS = ["Русский", "Кыргызча", "Қазақша", "English", "Türkçe", "中文"];

/** Car photos: application uploads are Storage keys ("apply/<uuid>.jpg"), later ones full URLs. */
export const listingPhotoUrl = (k: string) => (k.startsWith("http") ? proxiedStorage(k) : `${STORAGE_PUBLIC}/listing-photos/${k}`);
