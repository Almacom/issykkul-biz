/** Village positions on the schematic lake map (viewBox 0 0 1000 400). */
export const VILLAGE_XY: Record<string, [number, number]> = {
  balykchy: [70, 215],
  tamchy: [215, 112],
  "chok-tal": [262, 104],
  "chon-sary-oy": [292, 99],
  "sary-oy": [316, 96],
  "kara-oy": [342, 93],
  "boz-beshik": [368, 90],
  ornok: [382, 89],
  "cholpon-ata": [410, 86],
  bosteri: [465, 87],
  "bulan-sogottu": [497, 90],
  "baktuu-dolonotu": [522, 93],
  korumdu: [548, 96],
  "kosh-kol": [572, 99],
  chyrpykty: [592, 103],
  ananyevo: [620, 110],
  karakol: [935, 205],
  "altyn-arashan": [960, 240],
  sovetskoe: [970, 185],
  jyrgalan: [985, 195],
  "kyzyl-suu": [800, 300],
  tamga: [560, 330],
  "kadzhi-say": [470, 333],
  "togyz-bulak": [515, 333],
  bokonbaevo: [345, 326],
  baet: [400, 332],
};

/** Villages shown with labels (others get a dot only, to avoid clutter). */
export const LABELLED = new Set(["balykchy", "tamchy", "cholpon-ata", "bosteri", "ananyevo", "karakol", "tamga", "bokonbaevo", "kara-oy"]);

/**
 * Approximate village centres (lat, lng) for the real map in the catalogue (StaysMap): stays without an exact
 * point (data.geo) are shown as one pin per village here. North-shore points sit just inland of the beach.
 */
export const VILLAGE_LATLNG: Record<string, [number, number]> = {
  balykchy: [42.4605, 76.187],
  tamchy: [42.556, 76.655],
  "chok-tal": [42.604, 76.735],
  "chon-sary-oy": [42.625, 76.835],
  "sary-oy": [42.633, 76.9],
  "kara-oy": [42.644, 76.975],
  "boz-beshik": [42.648, 77.015],
  ornok: [42.651, 77.045],
  "cholpon-ata": [42.651, 77.085],
  bosteri: [42.652, 77.19],
  "bulan-sogottu": [42.657, 77.265],
  "baktuu-dolonotu": [42.661, 77.33],
  korumdu: [42.667, 77.395],
  "kosh-kol": [42.675, 77.455],
  chyrpykty: [42.69, 77.52],
  ananyevo: [42.733, 77.665],
  karakol: [42.4907, 78.3936],
  "altyn-arashan": [42.375, 78.62],
  sovetskoe: [42.658, 78.861],
  jyrgalan: [42.617, 78.934],
  "kyzyl-suu": [42.343, 78.005],
  tamga: [42.155, 77.54],
  "togyz-bulak": [42.165, 77.4],
  "kadzhi-say": [42.137, 77.17],
  baet: [42.125, 77.065],
  bokonbaevo: [42.115, 76.99],
};

/** "lat,lng" from the listing editor → numbers, or null when it is not a usable point near Issyk-Kul. */
export function parseGeo(geo: string | null | undefined): [number, number] | null {
  const m = geo?.match(/(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/);
  if (!m) return null;
  const lat = Number(m[1]), lng = Number(m[2]);
  return lat > 41 && lat < 43.5 && lng > 75 && lng < 80 ? [lat, lng] : null;
}
