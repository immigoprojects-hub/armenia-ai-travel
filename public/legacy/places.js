// Places that ship with the app, so «Near me» and «Book» are never empty and work
// without Google and without sending the traveller's location anywhere.
// Data: Overture Maps Foundation, places theme (Meta, Foursquare, Microsoft, AllThePlaces),
// CDLA-Permissive-2.0 / Apache-2.0 / CC0; cleaned copy in ./places.json, see ./places.LICENSE.txt
// Row: [category code, lat, lng, name EN, name RU | 0, address | 0, phone | 0, website | 0]
// There are no hours, prices or ratings in this data, so the app shows none.

// code -> [icon, label EN, label RU]
export const PLACE_KINDS = {
  f: ["food", "Restaurant", "Ресторан"],
  c: ["coffee", "Café", "Кафе"],
  b: ["bar", "Bar", "Бар"],
  w: ["wine", "Wine bar", "Винный бар"],
  n: ["club", "Club", "Клуб"],
  h: ["hookah", "Hookah", "Кальян"],
  k: ["mic", "Karaoke", "Караоке"],
  s: ["church", "Sight", "Что посмотреть"],
  m: ["museum", "Museum or gallery", "Музей или галерея"],
  t: ["arts", "Theatre or cinema", "Театр или кино"],
  p: ["park", "Park", "Парк"],
  g: ["mountain", "Nature", "Природа"],
  z: ["kids", "Family fun", "Для всей семьи"],
  q: ["key", "Quest", "Квест"],
  a: ["spa", "Spa", "Спа"],
  v: ["bags", "Shopping", "Покупки"],
  y: ["winery", "Winery", "Винодельня"],
  x: ["ski", "Ski and ropeways", "Лыжи и канатки"],
  e: ["active", "Active", "Активный отдых"],
  o: ["hotel", "Stay", "Жильё"],
  r: ["car", "Car hire", "Прокат авто"],
  u: ["tours", "Tour company", "Турфирма"],
  $: ["money", "Bank", "Банк"],
  "+": ["pharmacy", "Pharmacy", "Аптека"],
  i: ["sim", "Mobile operator", "Мобильный оператор"],
};
// «Near me» / «Book» section -> category codes
export const PLACE_SECTIONS = {
  near: "fcbwsmtpzavgxeyhq",
  "near-food": "f",
  "near-coffee": "c",
  "near-bars": "bw",
  "near-sights": "smg",
  money: "$",
  pharmacy: "+",
  sim: "i",
  wine: "w",
  clubs: "n",
  hookah: "h",
  karaoke: "k",
  free: "p",
  museums: "m",
  theatre: "t",
  kids: "z",
  quests: "q",
  spa: "a",
  souvenirs: "v",
  winetours: "y",
  sky: "e",
  hiking: "g",
  ski: "x",
  hotels: "o",
  cars: "r",
  agencies: "u",
};
// Where to look from: [id, EN, RU, lat, lng]
export const PLACE_CITIES = [
  ["yerevan", "Yerevan", "Ереван", 40.1811, 44.5136],
  ["dilijan", "Dilijan", "Дилижан", 40.7417, 44.8636],
  ["sevan", "Sevan", "Севан", 40.555, 44.953],
  ["tsaghkadzor", "Tsaghkadzor", "Цахкадзор", 40.533, 44.717],
  ["gyumri", "Gyumri", "Гюмри", 40.787, 43.844],
  ["jermuk", "Jermuk", "Джермук", 39.842, 45.672],
  ["garni", "Garni", "Гарни", 40.119, 44.73],
  ["echmiadzin", "Echmiadzin", "Эчмиадзин", 40.162, 44.291],
  ["ashtarak", "Ashtarak", "Аштарак", 40.299, 44.362],
  ["vanadzor", "Vanadzor", "Ванадзор", 40.813, 44.488],
  ["goris", "Goris and Tatev", "Горис и Татев", 39.511, 46.339],
];
let rows = null;
let pending = null;
export const placesReady = () => rows !== null;
export function loadPlaces() {
  pending ||= fetch("/legacy/places.json")
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error("places"))))
    .then((data) => (rows = data.map(toPlace)))
    .catch(() => {
      pending = null; // try again on the next visit
      return null;
    });
  return pending;
}
export function toPlace([kind, lat, lng, en, ru, address, phone, website]) {
  return { kind, lat, lng, en, ru: ru || en, address, phone, website };
}
const norm = (s) =>
  String(s || "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");
export const inArmeniaBox = (g) => g.lat > 38.8 && g.lat < 41.35 && g.lng > 43.4 && g.lng < 46.7;
// Nearest first. `query` searches every category. `known` = places already on screen (Google):
// the same name within 300 m is not shown twice.
export function findPlaces(section, from, distKm, { query = "", known = [], list = rows } = {}) {
  const codes = PLACE_SECTIONS[section] || "";
  const q = norm(query);
  const taken = known.map((p) => [norm(p.name), p]);
  return (list || [])
    .filter((p) => (q ? norm(p.en).includes(q) || norm(p.ru).includes(q) : codes.includes(p.kind)))
    .filter((p) => !taken.some(([n, k]) => n === norm(p.en) && distKm(k, p) < 0.3))
    .map((p) => ({ ...p, km: distKm(from, p) }))
    .sort((a, b) => a.km - b.km);
}
// Opens the place on a map by name near its point: Yandex for Russian, Google for English.
export function placeMapUrl(p, ru) {
  return ru
    ? `https://yandex.com/maps/?text=${encodeURIComponent(p.ru)}&ll=${p.lng}%2C${p.lat}&z=17`
    : `https://www.google.com/maps/search/${encodeURIComponent(p.en)}/@${p.lat},${p.lng},17z`;
}
