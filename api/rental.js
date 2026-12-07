// レンタル掲載の管理API（ログイン必須・レンタル権限が必要）
import { body, key, newId, now, redis, send, withAuth } from './_lib.js';
import { SEED_CARS, canRental, carsKey, cleanCar, cleanSettings, cleanTiers, loadCars, loadSettings, photoKey, settingsKey } from './_rental.js';

const MAX_PHOTO = 1_400_000; // base64文字数の上限（約1MB）

export default withAuth(async (req, res, me) => {
  if (!canRental(me)) return send(res, 403, { error: 'レンタル掲載の編集権限がありません' });
  const r = redis();
  const action = req.query?.action || '';

  // ---- 一覧 ----
  if (req.method === 'GET') {
    const [cars, settings] = await Promise.all([loadCars(), loadSettings()]);
    return send(res, 200, { cars, settings });
  }

  // ---- HP設定の保存 ----
  if (req.method === 'PUT' && action === 'settings') {
    const cur = await loadSettings();
    const next = cleanSettings(body(req), cur);
    await r.set(settingsKey(), next);
    return send(res, 200, { settings: next });
  }

  // ---- 並び順（idの配列） ----
  if (req.method === 'POST' && action === 'order') {
    const ids = body(req).ids;
    if (!Array.isArray(ids)) return send(res, 400, { error: '並び順が正しくありません' });
    for (let i = 0; i < ids.length; i++) {
      const c = await r.get(key('rcar', ids[i]));
      if (c) await r.set(key('rcar', c.id), { ...c, order: i });
    }
    return send(res, 200, { cars: await loadCars() });
  }

  // ---- サンプルを入れる（車が1台もないときだけ） ----
  if (req.method === 'POST' && action === 'seed') {
    const existing = await r.scard(carsKey());
    if (existing > 0) return send(res, 400, { error: 'すでに車が登録されています' });
    const stamp = now();
    let order = 0;
    for (const s of SEED_CARS) {
      const id = newId();
      const car = {
        id,
        name: s.name,
        cls: s.cls,
        seats: s.seats,
        bags: s.bags,
        note: s.note || '',
        photoUrl: s.photoUrl || '',
        hasPhoto: false,
        photoVer: 0,
        published: false,
        order: order++,
        extraDay: s.extraDay,
        tiers: cleanTiers(s.t.map(([hours, price]) => ({ hours, price }))),
        createdAt: stamp,
        updatedAt: stamp,
      };
      await r.set(key('rcar', id), car);
      await r.sadd(carsKey(), id);
    }
    return send(res, 200, { cars: await loadCars() });
  }

  // ---- 写真（POST/DELETE ?action=photo&id=） ----
  if (action === 'photo') {
    const id = req.query?.id;
    const car = id ? await r.get(key('rcar', id)) : null;
    if (!car) return send(res, 404, { error: '車が見つかりません' });
    if (req.method === 'PUT') {
      const data = String(body(req).data || '');
      if (!/^data:image\/(png|webp|jpeg);base64,[A-Za-z0-9+/=]+$/.test(data)) return send(res, 400, { error: '画像の形式が正しくありません' });
      if (data.length > MAX_PHOTO) return send(res, 413, { error: '画像が大きすぎます（小さくしてもう一度お試しください）' });
      await r.set(photoKey(id), data);
      const next = { ...car, hasPhoto: true, photoVer: Date.now(), updatedAt: now() };
      await r.set(key('rcar', id), next);
      return send(res, 200, { car: next });
    }
    if (req.method === 'DELETE') {
      await r.del(photoKey(id));
      const next = { ...car, hasPhoto: false, photoUrl: '', photoVer: Date.now(), updatedAt: now() };
      await r.set(key('rcar', id), next);
      return send(res, 200, { car: next });
    }
    return send(res, 405, { error: 'Method Not Allowed' });
  }

  // ---- 車の追加・更新・削除 ----
  if (req.method === 'POST') {
    const input = body(req);
    if (!String(input.name || '').trim()) return send(res, 400, { error: '車名を入力してください' });
    const stamp = now();
    const existing = await loadCars();
    const car = cleanCar(
      { published: false, extraDay: 0, tiers: [], ...input },
      { id: newId(), hasPhoto: false, photoUrl: '', photoVer: 0, order: existing.length, createdAt: stamp, updatedAt: stamp },
    );
    await r.set(key('rcar', car.id), car);
    await r.sadd(carsKey(), car.id);
    return send(res, 201, { car });
  }

  if (req.method === 'PUT') {
    const input = body(req);
    const cur = input.id ? await r.get(key('rcar', input.id)) : null;
    if (!cur) return send(res, 404, { error: '車が見つかりません' });
    const car = cleanCar(input, cur);
    if (!car.name) return send(res, 400, { error: '車名を入力してください' });
    if (car.published && (!car.tiers || car.tiers.length === 0)) return send(res, 400, { error: '公開するには、料金を1つ以上入れてください' });
    car.updatedAt = now();
    await r.set(key('rcar', car.id), car);
    return send(res, 200, { car });
  }

  if (req.method === 'DELETE') {
    const id = req.query?.id || body(req).id;
    if (!id) return send(res, 400, { error: 'IDがありません' });
    await r.del(key('rcar', id));
    await r.del(photoKey(id));
    await r.srem(carsKey(), id);
    return send(res, 200, { ok: true });
  }

  return send(res, 405, { error: 'Method Not Allowed' });
});
