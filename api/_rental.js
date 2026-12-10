// レンタカー掲載の共通処理（管理用API・公開用APIの両方で使う）
import { key, newId, redis } from './_lib.js';

export const carsKey = () => key('rcars');
export const settingsKey = () => key('rental', 'settings');
export const photoKey = (id) => key('rphoto', id);

export const canRental = (u) => !!u && (u.role === 'admin' || u.rental === true);

const HM = /^([01]\d|2[0-3]):[0-5]\d$/;
const YMD = /^\d{4}-\d{2}-\d{2}$/;
const num = (v, def = 0, min = 0, max = 100000000) => {
  const n = Number(String(v ?? '').replace(/[^\d.-]/g, ''));
  if (!Number.isFinite(n)) return def;
  return Math.min(max, Math.max(min, n));
};
const text = (v, max = 120) =>
  String(v ?? '')
    .trim()
    .slice(0, max);

export const DEFAULT_SETTINGS = {
  siteOpen: false,
  contact: { shop: 'HayateXレンタカー', tel: '', mail: '', hours: '', closed: '', address: '', license: '' },
  booking: { openFrom: '08:00', openTo: '20:00', stepMin: 30, defaultStart: '10:00', leadHours: 0 },
  news: [],
  discounts: [
    { id: 'd-web', tag: 'Web予約', title: 'Web予約割', percent: 5, minDaysBefore: 0, minHours: 0, desc: 'このサイトからのご予約で、基本料金から割り引きます。', show: true },
    {
      id: 'd-early',
      tag: '早割',
      title: '30日前までの早割',
      percent: 10,
      minDaysBefore: 30,
      minHours: 0,
      desc: 'ご出発の30日前までのご予約で、基本料金から割り引きます。',
      show: true,
    },
    {
      id: 'd-long',
      tag: '長期',
      title: 'ウィークリー・マンスリー',
      percent: 0,
      minDaysBefore: 0,
      minHours: 0,
      big: '1週間〜',
      desc: '出張や長期滞在に。1週間・1か月単位のおトクな料金をご用意します。',
      show: true,
    },
    {
      id: 'd-air',
      tag: '送迎',
      title: '空港受け渡しプラン',
      percent: 0,
      minDaysBefore: 0,
      minHours: 0,
      big: '空港で',
      desc: '到着ロビーでお渡し、出発前に空港でご返却。荷物が多い旅行でも安心です。',
      show: true,
    },
  ],
  seasons: [],
  translations: {},
  cancel: [
    { id: 'c1', label: 'ご出発の7日前まで', percent: 0 },
    { id: 'c2', label: '6日前〜2日前', percent: 20 },
    { id: 'c3', label: '前日', percent: 30 },
    { id: 'c4', label: '当日', percent: 50 },
  ],
};

export function cleanSettings(input, base = DEFAULT_SETTINGS) {
  const s = JSON.parse(JSON.stringify(base));
  if (input.siteOpen !== undefined) s.siteOpen = !!input.siteOpen;
  if (input.contact && typeof input.contact === 'object') {
    for (const k of ['shop', 'tel', 'mail', 'hours', 'closed', 'address', 'license']) {
      if (input.contact[k] !== undefined) s.contact[k] = text(input.contact[k], 200);
    }
  }
  if (input.booking && typeof input.booking === 'object') {
    const b = input.booking;
    if (HM.test(b.openFrom || '')) s.booking.openFrom = b.openFrom;
    if (HM.test(b.openTo || '')) s.booking.openTo = b.openTo;
    if (HM.test(b.defaultStart || '')) s.booking.defaultStart = b.defaultStart;
    if (b.stepMin !== undefined) s.booking.stepMin = [10, 15, 20, 30, 60].includes(Number(b.stepMin)) ? Number(b.stepMin) : 30;
    if (b.leadHours !== undefined) s.booking.leadHours = num(b.leadHours, 0, 0, 720);
  }
  if (Array.isArray(input.news)) {
    s.news = input.news
      .slice(0, 30)
      .map((n) => ({ id: text(n.id, 40) || newId(), date: YMD.test(n.date || '') ? n.date : '', text: text(n.text, 300) }))
      .filter((n) => n.text);
  }
  if (Array.isArray(input.discounts)) {
    s.discounts = input.discounts.slice(0, 20).map((d) => ({
      id: text(d.id, 40) || newId(),
      tag: text(d.tag, 12),
      title: text(d.title, 40),
      percent: num(d.percent, 0, 0, 90),
      minDaysBefore: num(d.minDaysBefore, 0, 0, 365),
      minHours: num(d.minHours, 0, 0, 24 * 365),
      big: text(d.big, 12),
      desc: text(d.desc, 200),
      show: d.show !== false,
    }));
    s.discounts = s.discounts.filter((d) => d.title);
  }
  if (Array.isArray(input.seasons)) {
    s.seasons = input.seasons
      .slice(0, 30)
      .map((x) => ({
        id: text(x.id, 40) || newId(),
        label: text(x.label, 30),
        from: YMD.test(x.from || '') ? x.from : '',
        to: YMD.test(x.to || '') ? x.to : '',
        percent: num(x.percent, 0, -90, 300),
      }))
      .filter((x) => x.label && x.from && x.to && x.from <= x.to && x.percent !== 0);
  }
  if (Array.isArray(input.cancel)) {
    s.cancel = input.cancel
      .slice(0, 10)
      .map((c) => ({ id: text(c.id, 40) || newId(), label: text(c.label, 40), percent: num(c.percent, 0, 0, 100) }))
      .filter((c) => c.label);
  }
  // 多言語：日本語の文 → { en, zh, ko }
  if (input.translations && typeof input.translations === 'object' && !Array.isArray(input.translations)) {
    const out = {};
    for (const [ja, v] of Object.entries(input.translations).slice(0, 400)) {
      const key = text(ja, 300);
      if (!key || !v || typeof v !== 'object') continue;
      const row = {};
      for (const l of ['en', 'zh', 'ko']) {
        const t = text(v[l], 300);
        if (t) row[l] = t;
      }
      if (Object.keys(row).length) out[key] = row;
    }
    s.translations = out;
  }
  return s;
}

export async function loadSettings() {
  const cur = await redis().get(settingsKey());
  if (!cur) return JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
  // 足りない項目は既定で補う
  return cleanSettings(cur, DEFAULT_SETTINGS);
}

// 料金帯：時間は自由。同じ時間は1つにまとめ、時間の短い順に並べる
export function cleanTiers(list) {
  const map = new Map();
  for (const t of Array.isArray(list) ? list : []) {
    const hours = num(t.hours, 0, 0, 24 * 365);
    const price = num(t.price, -1, 0, 10000000);
    if (hours <= 0 || price < 0) continue;
    map.set(hours, { id: text(t.id, 40) || newId(), hours, price: Math.round(price) });
  }
  return [...map.values()].sort((a, b) => a.hours - b.hours).slice(0, 20);
}

export function cleanCar(input, base = {}) {
  const c = { ...base };
  if (input.name !== undefined) c.name = text(input.name, 60);
  if (input.cls !== undefined) c.cls = text(input.cls, 40);
  if (input.seats !== undefined) c.seats = num(input.seats, 0, 0, 99);
  if (input.bags !== undefined) c.bags = num(input.bags, 0, 0, 99);
  if (input.note !== undefined) c.note = text(input.note, 200);
  if (input.published !== undefined) c.published = !!input.published;
  if (input.extraDay !== undefined) c.extraDay = Math.round(num(input.extraDay, 0, 0, 10000000));
  if (input.tiers !== undefined) c.tiers = cleanTiers(input.tiers);
  return c;
}

// 公開用の車データ（管理用の項目は含めない）
export function publicCar(c) {
  const img = c.hasPhoto ? `/api/rental-public?photo=${encodeURIComponent(c.id)}&v=${c.photoVer || 0}` : c.photoUrl || '';
  return {
    id: c.id,
    cls: c.cls || '',
    name: c.name,
    seats: c.seats || 0,
    bags: c.bags || 0,
    note: c.note || '',
    tiers: (c.tiers || []).map((t) => ({ hours: t.hours, price: t.price })),
    extraDay: c.extraDay || 0,
    img,
  };
}

export function publicSettings(s) {
  return {
    contact: s.contact,
    booking: s.booking,
    news: [...s.news].sort((a, b) => String(b.date).localeCompare(String(a.date))),
    discounts: s.discounts,
    seasons: s.seasons,
    cancel: s.cancel,
    translations: s.translations || {},
  };
}

export async function loadCars() {
  const r = redis();
  const ids = await r.smembers(carsKey());
  if (!ids.length) return [];
  const vals = await r.mget(...ids.map((id) => key('rcar', id)));
  return vals.filter(Boolean).sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || String(a.createdAt).localeCompare(String(b.createdAt)));
}

// 初回に入れるサンプル（写真はHPに入っている静的ファイルを使う）
export const SEED_CARS = [
  {
    name: 'アルファード・ヴェルファイア',
    cls: 'ハイクラスミニバン',
    seats: 7,
    bags: 4,
    photoUrl: '/hp/hayatex-rental/cars/alphard.webp',
    t: [
      [6, 16500],
      [12, 20900],
      [24, 25000],
    ],
    extraDay: 22000,
  },
  {
    name: 'メルセデス・ベンツ Eクラス',
    cls: 'ハイクラスセダン',
    seats: 5,
    bags: 3,
    photoUrl: '/hp/hayatex-rental/cars/benz.webp',
    t: [
      [6, 19800],
      [12, 24200],
      [24, 30000],
    ],
    extraDay: 27000,
  },
  {
    name: 'トヨタ ハイエース',
    cls: 'ワゴン（10人乗り）',
    seats: 10,
    bags: 6,
    photoUrl: '/hp/hayatex-rental/cars/hiace.webp',
    t: [
      [6, 13200],
      [12, 16500],
      [24, 20000],
    ],
    extraDay: 18000,
  },
  {
    name: 'トヨタ ヴォクシー',
    cls: 'ミニバン',
    seats: 7,
    bags: 3,
    photoUrl: '',
    t: [
      [6, 8800],
      [12, 11000],
      [24, 13200],
    ],
    extraDay: 11000,
  },
  {
    name: 'シエンタ・タンク・ルーミー',
    cls: 'コンパクト',
    seats: 5,
    bags: 2,
    photoUrl: '',
    t: [
      [6, 5500],
      [12, 6600],
      [24, 7700],
    ],
    extraDay: 6600,
  },
  {
    name: 'BRP スパイダー',
    cls: '三輪モーターサイクル',
    seats: 2,
    bags: 1,
    photoUrl: '/hp/hayatex-rental/cars/spyder.webp',
    t: [
      [6, 19800],
      [12, 24200],
      [24, 27500],
    ],
    extraDay: 24200,
    note: '普通自動車免許で運転できます（要事前確認）',
  },
];
