// HP用の公開API（ログイン不要）。公開中の車と、HPの設定だけを返す
import { redis } from './_lib.js';
import { loadCars, loadSettings, photoKey, publicCar, publicSettings } from './_rental.js';

function json(res, status, data, cache) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', cache);
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.end(JSON.stringify(data));
}

export default async function handler(req, res) {
  try {
    if (req.method !== 'GET') return json(res, 405, { error: 'Method Not Allowed' }, 'no-store');

    // 写真：?photo=車ID
    const photo = req.query?.photo;
    if (photo) {
      const data = await redis().get(photoKey(String(photo)));
      const m = /^data:(image\/(?:png|webp|jpeg));base64,(.+)$/.exec(String(data || ''));
      if (!m) {
        res.statusCode = 404;
        return res.end();
      }
      res.statusCode = 200;
      res.setHeader('Content-Type', m[1]);
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.setHeader('Access-Control-Allow-Origin', '*');
      return res.end(Buffer.from(m[2], 'base64'));
    }

    const settings = await loadSettings();
    // 公開オフのときは、連絡先だけ返してHPを「準備中」にする
    if (!settings.siteOpen) return json(res, 200, { open: false, contact: settings.contact }, 'public, s-maxage=10, stale-while-revalidate=30');

    const cars = (await loadCars()).filter((c) => c.published && c.tiers && c.tiers.length > 0);
    return json(res, 200, { open: true, cars: cars.map(publicCar), ...publicSettings(settings) }, 'public, s-maxage=10, stale-while-revalidate=30');
  } catch (e) {
    return json(res, 500, { error: e.message || 'サーバーエラー' }, 'no-store');
  }
}
