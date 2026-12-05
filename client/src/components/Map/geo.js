// OpenStreetMap's free Nominatim geocoder. Its policy allows about one request a
// second, which user-triggered searches and clicks stay well under.
const NOMINATIM = 'https://nominatim.openstreetmap.org';

async function nominatim(path) {
  const res = await fetch(`${NOMINATIM}${path}`, {
    headers: { Accept: 'application/json' },
    referrerPolicy: 'strict-origin', // Nominatim requires a referrer from browser apps; send the origin only
  });
  if (!res.ok) throw new Error('The place search isn’t answering. Try again in a moment.');
  return res.json();
}

const cityName = (address = {}) =>
  address.city || address.town || address.municipality || address.village || address.county || address.state || address.country;

/** Places matching `query`: [{ label, lat, lng }]. */
export async function searchPlaces(query) {
  const rows = await nominatim(`/search?format=jsonv2&limit=5&q=${encodeURIComponent(query)}`);
  return rows.map((r) => ({ label: r.display_name, lat: Number(r.lat), lng: Number(r.lon) }));
}

/**
 * The city a point belongs to and that city's center, which books are grouped
 * under when zoomed out. Names are always English so every viewer's books for
 * one city share a group. Street-level lookups name the city reliably (coarser
 * ones return municipalities in some countries); a second lookup finds its center.
 * shortcut: a village counts as a "city"; use a list of large cities if groups should only form around big ones.
 */
export async function cityAt(lat, lng) {
  const r = await nominatim(`/reverse?format=jsonv2&accept-language=en&zoom=14&lat=${lat}&lon=${lng}`);
  if (r.error) return { name: 'Somewhere', lat, lng }; // the open sea
  const name = cityName(r.address) || r.name || 'Somewhere';
  const country = r.address?.country_code ? `&countrycodes=${r.address.country_code}` : '';
  const [center] = await nominatim(`/search?format=jsonv2&limit=1&featureType=city&accept-language=en&city=${encodeURIComponent(name)}${country}`)
    .catch(() => []);
  return center ? { name, lat: Number(center.lat), lng: Number(center.lon) } : { name, lat, lng };
}

/** Pins grouped by their city: [{ key, name, lat, lng, pins }]. */
export function groupByCity(pins) {
  const groups = new Map();
  for (const pin of pins) {
    const { name, lat, lng } = pin.place.city;
    const key = `${name}|${lat.toFixed(2)}|${lng.toFixed(2)}`;
    if (!groups.has(key)) groups.set(key, { key, name, lat, lng, pins: [] });
    groups.get(key).pins.push(pin);
  }
  return [...groups.values()];
}
