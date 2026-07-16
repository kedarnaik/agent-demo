// TypeScript port of travel_agent.py's mock flights/hotels + real weather.
// Mock data uses a seeded PRNG so identical queries return identical results,
// same as the CLI's hashlib.sha256-seeded random.Random.

function hashSeed(...parts: string[]): number {
  const str = parts.join("|");
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (Math.imul(31, h) + str.charCodeAt(i)) | 0;
  }
  return h >>> 0;
}

// mulberry32 PRNG
function mulberry32(seed: number) {
  let a = seed;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(rng: () => number, arr: T[]): T {
  return arr[Math.floor(rng() * arr.length)];
}

function randInt(rng: () => number, min: number, max: number): number {
  return Math.floor(rng() * (max - min + 1)) + min;
}

const AIRLINES = ["Blue Horizon", "Meridian", "Skyline Express", "Northern Wing", "Coral Air"];
const HOTEL_NAMES = ["The Wren Hotel", "Harborview Inn", "Cobalt Suites", "Garden Court", "Union Square Lodge"];
const HOTEL_AREAS = ["Old Town", "Waterfront", "City Center", "Arts District", "Riverside"];

export function searchFlights(origin: string, destination: string, date: string): string {
  const rng = mulberry32(hashSeed("flights", origin.toLowerCase(), destination.toLowerCase(), date));
  const count = randInt(rng, 2, 3);
  const lines: string[] = [];
  for (let i = 0; i < count; i++) {
    const airline = pick(rng, AIRLINES);
    const flightNumber = `${airline[0]}${randInt(rng, 100, 999)}`;
    const departs = `${String(randInt(rng, 6, 21)).padStart(2, "0")}:${pick(rng, ["00", "15", "30", "45"])}`;
    const duration = randInt(rng, 2, 12);
    const stops = pick(rng, [0, 0, 1]);
    const price = randInt(rng, 150, 900);
    lines.push(`${airline} ${flightNumber}: departs ${departs}, ${duration}h, ${stops} stop(s), $${price}`);
  }
  return `MOCK flights for ${origin} -> ${destination} on ${date} (not real bookings):\n${lines.join("\n")}`;
}

export function searchHotels(
  destination: string,
  checkin: string,
  checkout: string,
  maxPricePerNight?: number
): string {
  const rng = mulberry32(hashSeed("hotels", destination.toLowerCase(), checkin, checkout));
  const count = randInt(rng, 2, 3);
  let hotels = Array.from({ length: count }, () => ({
    name: pick(rng, HOTEL_NAMES),
    area: pick(rng, HOTEL_AREAS),
    rating: Math.round((rng() * 1.4 + 3.5) * 10) / 10,
    price: randInt(rng, 90, 320),
  }));

  if (maxPricePerNight !== undefined) {
    hotels = hotels.filter((h) => h.price <= maxPricePerNight);
    if (hotels.length === 0) {
      return `No MOCK hotels in ${destination} under $${maxPricePerNight}/night for ${checkin}-${checkout}.`;
    }
  }

  const lines = hotels.map((h) => `${h.name} (${h.area}): ${h.rating}★, $${h.price}/night`);
  return `MOCK hotels in ${destination}, ${checkin} to ${checkout} (not real bookings):\n${lines.join("\n")}`;
}

export async function getWeather(destination: string, dateStr: string): Promise<string> {
  const geoRes = await fetch(
    `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(destination)}&count=1`
  );
  const geo = await geoRes.json();
  if (!geo.results || geo.results.length === 0) {
    return `Could not find location '${destination}'.`;
  }
  const r = geo.results[0];
  const place = `${r.name}, ${r.country ?? ""}`;

  const target = new Date(dateStr + "T00:00:00");
  const today = new Date(new Date().toDateString());
  const daysOut = Math.round((target.getTime() - today.getTime()) / 86400000);

  let wx: any;
  let label: string;

  if (daysOut >= 0 && daysOut <= 15) {
    const res = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${r.latitude}&longitude=${r.longitude}` +
        `&daily=temperature_2m_max,temperature_2m_min,precipitation_sum&timezone=auto` +
        `&start_date=${dateStr}&end_date=${dateStr}`
    );
    wx = (await res.json()).daily;
    label = "REAL forecast";
  } else {
    const lastYear = new Date(target);
    lastYear.setFullYear(lastYear.getFullYear() - 1);
    const lastYearStr = lastYear.toISOString().slice(0, 10);
    const res = await fetch(
      `https://archive-api.open-meteo.com/v1/archive?latitude=${r.latitude}&longitude=${r.longitude}` +
        `&daily=temperature_2m_max,temperature_2m_min,precipitation_sum&timezone=auto` +
        `&start_date=${lastYearStr}&end_date=${lastYearStr}`
    );
    wx = (await res.json()).daily;
    label = `REAL data, but ESTIMATED from ${lastYearStr} (same date last year)`;
  }

  return (
    `${place} on ${dateStr} [${label}]: ` +
    `${wx.temperature_2m_min[0]}-${wx.temperature_2m_max[0]}°C, ` +
    `${wx.precipitation_sum[0]}mm precipitation`
  );
}
