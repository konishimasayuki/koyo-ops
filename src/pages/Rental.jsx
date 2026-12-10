import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import { useConfirm } from '../components/Confirm.jsx';

const HP_URL = '/hp/hayatex-rental/index.html';
const CLS_SUGGEST = ['ハイクラスミニバン', 'ハイクラスセダン', 'ワゴン（10人乗り）', 'ミニバン', 'コンパクト', 'SUV', '軽自動車', '三輪モーターサイクル'];
const HOUR_PRESETS = [2, 3, 6, 12, 24];
const yen = (n) => Number(n || 0).toLocaleString('ja-JP');
const uid = () => `n${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const hoursLabel = (h) => (h % 24 === 0 && h >= 24 ? `${h / 24}日（${h}時間）` : `${h}時間`);

// 写真を縮小してdata URLにする（背景透過はそのまま残す）
async function photoToDataUrl(file) {
  const bmp = await createImageBitmap(file);
  let scale = Math.min(1, 1000 / Math.max(bmp.width, bmp.height));
  for (let i = 0; i < 8; i++) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(bmp.width * scale));
    c.height = Math.max(1, Math.round(bmp.height * scale));
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    let url = c.toDataURL('image/webp', 0.86);
    const webp = url.startsWith('data:image/webp');
    if (!webp) url = c.toDataURL('image/png');
    if (url.length <= 1_300_000) return url;
    if (webp) {
      url = c.toDataURL('image/webp', 0.6);
      if (url.length <= 1_300_000) return url;
    }
    scale *= 0.82;
  }
  throw new Error('画像を小さくできませんでした。別の写真でお試しください');
}

export default function Rental({ onAuthError }) {
  const [cars, setCars] = useState([]);
  const [settings, setSettings] = useState(null);
  const [draft, setDraft] = useState(null);
  const [tab, setTab] = useState('cars');
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState(false);

  const flash = (m) => {
    setMsg(m);
    setErr('');
    window.setTimeout(() => setMsg(''), 3000);
  };
  const fail = useCallback(
    (e) => {
      onAuthError(e);
      setErr(e.message);
      setMsg('');
    },
    [onAuthError],
  );

  const load = useCallback(async () => {
    try {
      const r = await api.rental();
      setCars(r.cars);
      setSettings(r.settings);
      setDraft(r.settings);
    } catch (e) {
      fail(e);
    } finally {
      setLoading(false);
    }
  }, [fail]);

  useEffect(() => {
    load();
  }, [load]);

  const dirty = useMemo(() => !!settings && JSON.stringify(settings) !== JSON.stringify(draft), [settings, draft]);

  const saveSettings = async (patch, okMsg = '保存しました') => {
    setBusy(true);
    try {
      const r = await api.saveRentalSettings(patch);
      setSettings(r.settings);
      setDraft(r.settings);
      flash(okMsg);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  const saveAll = () =>
    saveSettings({
      contact: draft.contact,
      booking: draft.booking,
      news: draft.news,
      discounts: draft.discounts,
      seasons: draft.seasons,
      cancel: draft.cancel,
      translations: draft.translations,
    });

  const toggleSite = async () => {
    const next = !settings.siteOpen;
    if (next && cars.filter((c) => c.published).length === 0) {
      setErr('公開中の車がありません。先に車を公開にしてください。');
      return;
    }
    setBusy(true);
    try {
      const r = await api.saveRentalSettings({ siteOpen: next });
      setSettings((x) => ({ ...x, siteOpen: r.settings.siteOpen }));
      setDraft((x) => ({ ...x, siteOpen: r.settings.siteOpen }));
      flash(next ? 'HPを公開しました' : 'HPを非公開にしました（準備中の表示になります）');
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  const setPublished = async (car, on) => {
    try {
      const r = await api.updateRentalCar({ id: car.id, published: on });
      setCars((all) => all.map((x) => (x.id === car.id ? r.car : x)));
    } catch (e) {
      fail(e);
    }
  };

  const move = async (idx, dir) => {
    const to = idx + dir;
    if (to < 0 || to >= cars.length) return;
    const next = [...cars];
    [next[idx], next[to]] = [next[to], next[idx]];
    setCars(next);
    try {
      const r = await api.orderRentalCars(next.map((c) => c.id));
      setCars(r.cars);
    } catch (e) {
      fail(e);
      load();
    }
  };

  const seed = async () => {
    setBusy(true);
    try {
      const r = await api.seedRental();
      setCars(r.cars);
      flash('サンプルの車を6台入れました。内容を確認して、公開にしてください');
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  const saveCar = async (form, pendingPhoto) => {
    let r = form.id ? await api.updateRentalCar(form) : await api.addRentalCar(form);
    let car = r.car;
    if (pendingPhoto) {
      r = await api.putRentalPhoto(car.id, pendingPhoto);
      car = r.car;
    }
    setCars((all) => (form.id ? all.map((x) => (x.id === car.id ? car : x)) : [...all, car]));
    setEditing(null);
    flash(`「${car.name}」を保存しました`);
    return car;
  };

  const removeCar = async (id) => {
    await api.deleteRentalCar(id);
    setCars((all) => all.filter((x) => x.id !== id));
    setEditing(null);
  };

  const photoChanged = (car) => setCars((all) => all.map((x) => (x.id === car.id ? car : x)));

  if (loading) return <p className="muted pad">読み込み中…</p>;
  if (!settings) {
    return (
      <section className="page">
        <p className="form-error" role="alert">
          {err || '読み込めませんでした'}
        </p>
      </section>
    );
  }

  const publishedCount = cars.filter((c) => c.published).length;

  return (
    <section className="page">
      <div className="page-head">
        <div>
          <h1>レンタル掲載</h1>
          <p className="muted">HayateXレンタカーHPの、車・料金・公開を管理します。</p>
        </div>
        <a className="btn ghost" href={HP_URL} target="_blank" rel="noreferrer">
          HPを開く
        </a>
      </div>

      <div className={`rt-site${settings.siteOpen ? ' on' : ''}`}>
        <div>
          <b>{settings.siteOpen ? 'HPは公開中です' : 'HPは非公開（準備中の表示）です'}</b>
          <span>
            公開中の車：{publishedCount}台 ／ 登録：{cars.length}台
          </span>
        </div>
        <label className="rt-switch">
          <input type="checkbox" checked={settings.siteOpen} onChange={toggleSite} disabled={busy} />
          <i />
          <span>{settings.siteOpen ? '公開' : '非公開'}</span>
        </label>
      </div>

      {msg && (
        <p className="form-ok" role="status">
          {msg}
        </p>
      )}
      {err && (
        <p className="form-error" role="alert">
          {err}
        </p>
      )}

      <div className="rt-tabs" role="tablist">
        {[
          ['cars', `車（${cars.length}）`],
          ['price', '割引・繁忙期・キャンセル'],
          ['hp', 'HPの設定'],
          ['lang', '多言語'],
        ].map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'cars' && (
        <>
          <div className="rt-bar">
            <button
              type="button"
              className="btn gold"
              onClick={() =>
                setEditing({
                  name: '',
                  cls: '',
                  seats: 5,
                  bags: 2,
                  note: '',
                  published: false,
                  extraDay: '',
                  tiers: [
                    { id: uid(), hours: 6, price: '' },
                    { id: uid(), hours: 24, price: '' },
                  ],
                })
              }
            >
              ＋ 車を追加
            </button>
          </div>
          {cars.length === 0 ? (
            <div className="empty">
              <p>まだ車が登録されていません。</p>
              <button type="button" className="btn ghost" onClick={seed} disabled={busy}>
                サンプルの車（6台）を入れる
              </button>
            </div>
          ) : (
            <div className="rt-list">
              {cars.map((c, i) => {
                const last = (c.tiers || [])[c.tiers.length - 1];
                const img = c.hasPhoto ? `/api/rental-public?photo=${c.id}&v=${c.photoVer || 0}` : c.photoUrl;
                return (
                  <article key={c.id} className={`rt-car${c.published ? ' pub' : ''}`}>
                    <div className="rt-thumb">{img ? <img src={img} alt="" loading="lazy" /> : <span>写真なし</span>}</div>
                    <div className="rt-main">
                      <b>{c.name}</b>
                      <span className="rt-cls">
                        {c.cls || 'クラス未設定'} ／ {c.seats}名 ／ 荷物{c.bags}個
                      </span>
                      <span className="rt-prices">
                        {(c.tiers || []).length === 0 ? (
                          <em>料金が未設定です</em>
                        ) : (
                          <>
                            {c.tiers.map((t) => (
                              <i key={t.id}>
                                {hoursLabel(t.hours)} {yen(t.price)}円
                              </i>
                            ))}
                            {c.extraDay > 0 && <i>延長1日 {yen(c.extraDay)}円</i>}
                          </>
                        )}
                      </span>
                      {last && <small className="muted">税込の料金</small>}
                    </div>
                    <div className="rt-act">
                      <label className="rt-switch">
                        <input type="checkbox" checked={!!c.published} onChange={(e) => setPublished(c, e.target.checked)} />
                        <i />
                        <span>{c.published ? '公開' : '非公開'}</span>
                      </label>
                      <div className="rt-btns">
                        <button type="button" className="btn ghost sm" onClick={() => move(i, -1)} disabled={i === 0} aria-label="上へ">
                          ▲
                        </button>
                        <button type="button" className="btn ghost sm" onClick={() => move(i, 1)} disabled={i === cars.length - 1} aria-label="下へ">
                          ▼
                        </button>
                        <button type="button" className="btn ghost sm" onClick={() => setEditing(c)}>
                          編集
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}

      {tab === 'price' && <PriceTab draft={draft} setDraft={setDraft} dirty={dirty} busy={busy} onSave={saveAll} />}
      {tab === 'lang' && <LangTab cars={cars} draft={draft} setDraft={setDraft} dirty={dirty} busy={busy} onSave={saveAll} />}
      {tab === 'hp' && <HpTab draft={draft} setDraft={setDraft} dirty={dirty} busy={busy} onSave={saveAll} />}

      {editing && <CarModal car={editing} onClose={() => setEditing(null)} onSave={saveCar} onDelete={removeCar} onPhoto={photoChanged} />}
    </section>
  );
}

/* ---------------- 車の編集 ---------------- */
function CarModal({ car, onClose, onSave, onDelete, onPhoto }) {
  const confirm = useConfirm();
  const [f, setF] = useState({ ...car, tiers: (car.tiers || []).map((t) => ({ ...t })) });
  const [pending, setPending] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const set = (k) => (e) => {
    setF((x) => ({ ...x, [k]: e.target.value }));
    setErr('');
  };

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const setTier = (id, k, v) => setF((x) => ({ ...x, tiers: x.tiers.map((t) => (t.id === id ? { ...t, [k]: v } : t)) }));
  const addTier = (hours = '') => setF((x) => ({ ...x, tiers: [...x.tiers, { id: uid(), hours, price: '' }] }));
  const delTier = (id) => setF((x) => ({ ...x, tiers: x.tiers.filter((t) => t.id !== id) }));

  const savedImg = f.id && f.hasPhoto ? `/api/rental-public?photo=${f.id}&v=${f.photoVer || 0}` : f.photoUrl;
  const shownImg = pending || savedImg;

  const pickPhoto = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErr('');
    try {
      const url = await photoToDataUrl(file);
      if (f.id) {
        setBusy(true);
        const r = await api.putRentalPhoto(f.id, url);
        setF((x) => ({ ...x, ...r.car, tiers: x.tiers }));
        onPhoto(r.car);
        setBusy(false);
      } else {
        setPending(url);
      }
    } catch (e2) {
      setErr(e2.message);
      setBusy(false);
    }
  };

  const removePhoto = async () => {
    if (pending) {
      setPending(null);
      return;
    }
    if (!f.id) return;
    setBusy(true);
    try {
      const r = await api.deleteRentalPhoto(f.id);
      setF((x) => ({ ...x, ...r.car, tiers: x.tiers }));
      onPhoto(r.car);
    } catch (e2) {
      setErr(e2.message);
    }
    setBusy(false);
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!String(f.name).trim()) return setErr('車名を入力してください');
    const tiers = f.tiers.filter((t) => String(t.hours).trim() !== '' || String(t.price).trim() !== '');
    for (const t of tiers) {
      if (!(Number(t.hours) > 0)) return setErr('料金の「時間」は0より大きい数字を入れてください');
      if (String(t.price).trim() === '' || Number(t.price) < 0) return setErr('料金の「金額」を入れてください');
    }
    if (new Set(tiers.map((t) => Number(t.hours))).size !== tiers.length) return setErr('同じ時間の料金が2つあります');
    if (f.published && tiers.length === 0) return setErr('公開するには、料金を1つ以上入れてください');
    setBusy(true);
    try {
      await onSave({ ...f, tiers }, pending);
    } catch (e2) {
      setErr(e2.message);
      setBusy(false);
    }
  };

  const del = async () => {
    if (!(await confirm(`「${f.name}」を削除します。写真も消えます。よろしいですか？`, { ok: '削除する', danger: true }))) return;
    setBusy(true);
    try {
      await onDelete(f.id);
    } catch (e2) {
      setErr(e2.message);
      setBusy(false);
    }
  };

  return (
    <div className="modal-veil" onClick={onClose}>
      <form className="modal rt-modal" onClick={(e) => e.stopPropagation()} onSubmit={submit} noValidate>
        <div className="modal-head">
          <h2>{f.id ? '車の編集' : '車を追加'}</h2>
          <button type="button" className="x" aria-label="閉じる" onClick={onClose}>
            ×
          </button>
        </div>

        <div className="rt-photo">
          <div className="rt-photo-box">{shownImg ? <img src={shownImg} alt="" /> : <span>写真なし</span>}</div>
          <div className="rt-photo-btns">
            <label className="btn ghost sm rt-file">
              写真を選ぶ
              <input type="file" accept="image/*" onChange={pickPhoto} disabled={busy} />
            </label>
            {shownImg && (
              <button type="button" className="btn danger-ghost sm" onClick={removePhoto} disabled={busy}>
                写真を外す
              </button>
            )}
            <small className="muted">背景が透明のPNGだときれいです。自動で小さくします。</small>
          </div>
        </div>

        <div className="grid2">
          <label className="span2">
            車名
            <input value={f.name} onChange={set('name')} placeholder="例）アルファード・ヴェルファイア" autoFocus />
          </label>
          <label>
            クラス（HPの絞り込みに使います）
            <input value={f.cls || ''} onChange={set('cls')} list="rt-cls" placeholder="例）ハイクラスミニバン" />
            <datalist id="rt-cls">
              {CLS_SUGGEST.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </label>
          <label>
            ひと言（任意）
            <input value={f.note || ''} onChange={set('note')} placeholder="例）普通免許で運転できます" />
          </label>
          <label>
            定員（名）
            <input inputMode="numeric" value={f.seats} onChange={set('seats')} />
          </label>
          <label>
            荷物の目安（個）
            <input inputMode="numeric" value={f.bags} onChange={set('bags')} />
          </label>
        </div>

        <div className="rt-tiers">
          <h3>料金（税込）</h3>
          <p className="muted small">「◯時間まで」の料金を、自由な時間で入れられます。例）2時間・6時間・12時間・24時間。</p>
          {f.tiers.map((t) => (
            <div key={t.id} className="rt-tier">
              <input inputMode="decimal" value={t.hours} onChange={(e) => setTier(t.id, 'hours', e.target.value)} aria-label="時間" placeholder="時間" />
              <span>時間まで</span>
              <input inputMode="numeric" value={t.price} onChange={(e) => setTier(t.id, 'price', e.target.value)} aria-label="金額" placeholder="金額" />
              <span>円</span>
              <button type="button" className="x" aria-label="この料金を消す" onClick={() => delTier(t.id)}>
                ×
              </button>
            </div>
          ))}
          <div className="rt-presets">
            <span>追加：</span>
            {HOUR_PRESETS.filter((h) => !f.tiers.some((t) => Number(t.hours) === h)).map((h) => (
              <button key={h} type="button" className="btn ghost sm" onClick={() => addTier(h)}>
                ＋{h}時間
              </button>
            ))}
            <button type="button" className="btn ghost sm" onClick={() => addTier('')}>
              ＋その他
            </button>
          </div>
          <label>
            最後の時間を超えたときの「延長1日」の料金（円）
            <input inputMode="numeric" value={f.extraDay} onChange={set('extraDay')} placeholder="空欄＝いちばん長い料金と同じ" />
          </label>
        </div>

        <label className="switch">
          <input type="checkbox" checked={!!f.published} onChange={(e) => setF((x) => ({ ...x, published: e.target.checked }))} />
          HPに公開する
        </label>

        {err && (
          <p className="form-error" role="alert">
            {err}
          </p>
        )}
        <div className="modal-foot">
          {f.id ? (
            <button type="button" className="btn danger-ghost" onClick={del} disabled={busy}>
              削除
            </button>
          ) : (
            <span />
          )}
          <div className="row-gap">
            <button type="button" className="btn ghost" onClick={onClose}>
              キャンセル
            </button>
            <button type="submit" className="btn gold" disabled={busy}>
              {busy ? '保存中…' : '保存'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

/* ---------------- 割引・繁忙期・キャンセル ---------------- */
function PriceTab({ draft, setDraft, dirty, busy, onSave }) {
  const upd = (list, id, k, v) => setDraft((d) => ({ ...d, [list]: d[list].map((x) => (x.id === id ? { ...x, [k]: v } : x)) }));
  const del = (list, id) => setDraft((d) => ({ ...d, [list]: d[list].filter((x) => x.id !== id) }));
  const add = (list, row) => setDraft((d) => ({ ...d, [list]: [...d[list], { id: uid(), ...row }] }));

  return (
    <div className="rt-stack">
      <div className="card">
        <h2>割引・プラン</h2>
        <p className="muted small">割引率が1以上のものは、料金計算で自動で引きます（当てはまるうち、いちばん大きい割引を1つ）。0にすると、HPのプラン紹介だけに出ます。</p>
        {draft.discounts.map((d) => (
          <div key={d.id} className="rt-row">
            <div className="grid2">
              <label>
                ラベル
                <input value={d.tag} onChange={(e) => upd('discounts', d.id, 'tag', e.target.value)} placeholder="例）早割" />
              </label>
              <label>
                名前
                <input value={d.title} onChange={(e) => upd('discounts', d.id, 'title', e.target.value)} placeholder="例）30日前までの早割" />
              </label>
              <label>
                割引率（％）
                <input inputMode="numeric" value={d.percent} onChange={(e) => upd('discounts', d.id, 'percent', e.target.value)} />
              </label>
              <label>
                何日前までの予約（0＝いつでも）
                <input inputMode="numeric" value={d.minDaysBefore} onChange={(e) => upd('discounts', d.id, 'minDaysBefore', e.target.value)} />
              </label>
              <label>
                何時間以上の利用（0＝制限なし）
                <input inputMode="numeric" value={d.minHours} onChange={(e) => upd('discounts', d.id, 'minHours', e.target.value)} />
              </label>
              <label>
                大きく出す文字（空欄＝割引率）
                <input value={d.big || ''} onChange={(e) => upd('discounts', d.id, 'big', e.target.value)} placeholder="例）1週間〜" />
              </label>
              <label className="span2">
                説明
                <input value={d.desc} onChange={(e) => upd('discounts', d.id, 'desc', e.target.value)} />
              </label>
            </div>
            <div className="rt-row-foot">
              <label className="switch">
                <input type="checkbox" checked={d.show !== false} onChange={(e) => upd('discounts', d.id, 'show', e.target.checked)} />
                HPに出す
              </label>
              <button type="button" className="btn danger-ghost sm" onClick={() => del('discounts', d.id)}>
                削除
              </button>
            </div>
          </div>
        ))}
        <button
          type="button"
          className="btn ghost"
          onClick={() => add('discounts', { tag: '', title: '', percent: 0, minDaysBefore: 0, minHours: 0, big: '', desc: '', show: true })}
        >
          ＋ 割引・プランを追加
        </button>
      </div>

      <div className="card">
        <h2>繁忙期の料金</h2>
        <p className="muted small">出発日がこの期間に入るとき、基本料金を％で増やします（マイナスにすると安くなります）。例）お盆 8/10〜8/16 +20。</p>
        {draft.seasons.map((s) => (
          <div key={s.id} className="rt-season">
            <input value={s.label} onChange={(e) => upd('seasons', s.id, 'label', e.target.value)} placeholder="名前（例：お盆）" aria-label="名前" />
            <input type="date" value={s.from} onChange={(e) => upd('seasons', s.id, 'from', e.target.value)} aria-label="開始日" />
            <span>〜</span>
            <input type="date" value={s.to} onChange={(e) => upd('seasons', s.id, 'to', e.target.value)} aria-label="終了日" />
            <input inputMode="numeric" value={s.percent} onChange={(e) => upd('seasons', s.id, 'percent', e.target.value)} aria-label="増減（％）" placeholder="％" />
            <span>％</span>
            <button type="button" className="x" aria-label="この期間を消す" onClick={() => del('seasons', s.id)}>
              ×
            </button>
          </div>
        ))}
        <button type="button" className="btn ghost" onClick={() => add('seasons', { label: '', from: '', to: '', percent: 20 })}>
          ＋ 期間を追加
        </button>
      </div>

      <div className="card">
        <h2>キャンセル料</h2>
        <p className="muted small">HPの「お支払い方法・キャンセル」に表の形で出ます。</p>
        {draft.cancel.map((c) => (
          <div key={c.id} className="rt-cancel">
            <input value={c.label} onChange={(e) => upd('cancel', c.id, 'label', e.target.value)} placeholder="時期（例：前日）" aria-label="時期" />
            <input inputMode="numeric" value={c.percent} onChange={(e) => upd('cancel', c.id, 'percent', e.target.value)} aria-label="キャンセル料（％）" />
            <span>％</span>
            <button type="button" className="x" aria-label="この行を消す" onClick={() => del('cancel', c.id)}>
              ×
            </button>
          </div>
        ))}
        <button type="button" className="btn ghost" onClick={() => add('cancel', { label: '', percent: 0 })}>
          ＋ 行を追加
        </button>
      </div>

      <div className="rt-save">
        {dirty && <span className="muted small">保存していない変更があります</span>}
        <button type="button" className="btn gold" onClick={onSave} disabled={busy}>
          {busy ? '保存中…' : '保存する'}
        </button>
      </div>
    </div>
  );
}

/* ---------------- HPの設定 ---------------- */
function HpTab({ draft, setDraft, dirty, busy, onSave }) {
  const c = draft.contact;
  const b = draft.booking;
  const setC = (k) => (e) => setDraft((d) => ({ ...d, contact: { ...d.contact, [k]: e.target.value } }));
  const setB = (k) => (e) => setDraft((d) => ({ ...d, booking: { ...d.booking, [k]: e.target.value } }));
  const updN = (id, k, v) => setDraft((d) => ({ ...d, news: d.news.map((x) => (x.id === id ? { ...x, [k]: v } : x)) }));
  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="rt-stack">
      <div className="card">
        <h2>連絡先・店舗</h2>
        <p className="muted small">空欄の項目は、HPで「準備中」と表示されます。電話・メールを入れると、予約の申し込みに「電話する」「メールで送る」が出ます。</p>
        <div className="grid2">
          <label>
            店舗名
            <input value={c.shop} onChange={setC('shop')} />
          </label>
          <label>
            電話番号
            <input value={c.tel} onChange={setC('tel')} inputMode="tel" placeholder="例）096-000-0000" />
          </label>
          <label>
            メール
            <input value={c.mail} onChange={setC('mail')} inputMode="email" autoCapitalize="none" placeholder="例）rental@example.jp" />
          </label>
          <label>
            営業時間
            <input value={c.hours} onChange={setC('hours')} placeholder="例）8:00〜20:00" />
          </label>
          <label>
            定休日
            <input value={c.closed} onChange={setC('closed')} placeholder="例）年中無休" />
          </label>
          <label>
            貸渡の許可番号
            <input value={c.license} onChange={setC('license')} />
          </label>
          <label className="span2">
            所在地
            <input value={c.address} onChange={setC('address')} placeholder="例）熊本県菊池郡大津町…" />
          </label>
        </div>
      </div>

      <div className="card">
        <h2>予約の時間</h2>
        <p className="muted small">HPの「ご利用日時」の選択肢を決めます。</p>
        <div className="grid2">
          <label>
            受付の開始時刻
            <input type="time" value={b.openFrom} onChange={setB('openFrom')} />
          </label>
          <label>
            受付の終了時刻
            <input type="time" value={b.openTo} onChange={setB('openTo')} />
          </label>
          <label>
            時刻の刻み
            <select value={b.stepMin} onChange={setB('stepMin')}>
              {[10, 15, 20, 30, 60].map((m) => (
                <option key={m} value={m}>
                  {m}分ごと
                </option>
              ))}
            </select>
          </label>
          <label>
            最初に選ばれている時刻
            <input type="time" value={b.defaultStart} onChange={setB('defaultStart')} />
          </label>
          <label className="span2">
            何時間後から予約できるか（0＝今すぐ）
            <input inputMode="numeric" value={b.leadHours} onChange={setB('leadHours')} />
          </label>
        </div>
      </div>

      <div className="card">
        <h2>お知らせ</h2>
        {draft.news.map((n) => (
          <div key={n.id} className="rt-news">
            <input type="date" value={n.date} onChange={(e) => updN(n.id, 'date', e.target.value)} aria-label="日付" />
            <input value={n.text} onChange={(e) => updN(n.id, 'text', e.target.value)} placeholder="お知らせの文章" aria-label="お知らせ" />
            <button type="button" className="x" aria-label="このお知らせを消す" onClick={() => setDraft((d) => ({ ...d, news: d.news.filter((x) => x.id !== n.id) }))}>
              ×
            </button>
          </div>
        ))}
        <button type="button" className="btn ghost" onClick={() => setDraft((d) => ({ ...d, news: [{ id: uid(), date: today, text: '' }, ...d.news] }))}>
          ＋ お知らせを追加
        </button>
      </div>

      <div className="rt-save">
        {dirty && <span className="muted small">保存していない変更があります</span>}
        <button type="button" className="btn gold" onClick={onSave} disabled={busy}>
          {busy ? '保存中…' : '保存する'}
        </button>
      </div>
    </div>
  );
}

const LANGS = [
  ['en', 'English'],
  ['zh', '中文（繁體）'],
  ['ko', '한국어'],
];

// HPに出す、管理画面で入力した日本語の文を集める
function collectJa(cars, d) {
  const set = new Set();
  const add = (v) => {
    const t = String(v ?? '').trim();
    if (t) set.add(t);
  };
  for (const c of cars) {
    if (!c.published) continue;
    add(c.name);
    add(c.cls);
    add(c.note);
  }
  for (const k of ['shop', 'hours', 'closed', 'address']) add(d.contact[k]);
  for (const n of d.news) add(n.text);
  for (const x of d.discounts) {
    if (x.show === false) continue;
    add(x.tag);
    add(x.title);
    add(x.big);
    add(x.desc);
  }
  for (const x of d.seasons) add(x.label);
  for (const x of d.cancel) add(x.label);
  return [...set];
}

function LangTab({ cars, draft, setDraft, dirty, busy, onSave }) {
  const tr = draft.translations || {};
  const list = collectJa(cars, draft);
  const set = (ja, l) => (e) =>
    setDraft((d) => {
      const cur = { ...(d.translations || {}) };
      const row = { ...(cur[ja] || {}), [l]: e.target.value };
      cur[ja] = row;
      return { ...d, translations: cur };
    });
  const missing = list.filter((ja) => LANGS.some(([l]) => !tr[ja]?.[l]?.trim())).length;

  return (
    <div className="rt-stack">
      <div className="card">
        <h2>多言語（English・中文・한국어）</h2>
        <p className="muted small">
          HPの言語切り替えで、ここに入れた翻訳が使われます。空欄のところは、標準の翻訳があればそれを、なければ日本語のまま表示します。中文は繁体字（台湾・香港向け）です。
          予約の申し込み文は、お客様の言語に関係なく日本語で届きます。
        </p>
        <p className="small">
          <b>{list.length}</b> 件の文章のうち、3言語そろっていないものが <b>{missing}</b> 件
        </p>
        <div className="rt-stack">
          {list.map((ja) => (
            <div key={ja} className="rt-tr">
              <p className="rt-tr-ja">{ja}</p>
              <div className="grid2">
                {LANGS.map(([l, name]) => (
                  <label key={l}>
                    {name}
                    <input value={tr[ja]?.[l] || ''} onChange={set(ja, l)} maxLength={300} placeholder="標準の翻訳 / 日本語のまま" />
                  </label>
                ))}
              </div>
            </div>
          ))}
          {list.length === 0 && <p className="muted small">翻訳が必要な文章はまだありません。</p>}
        </div>
      </div>
      <div className="rt-save">
        {dirty && <span className="muted small">保存していない変更があります</span>}
        <button type="button" className="btn gold" onClick={onSave} disabled={busy}>
          {busy ? '保存中…' : '保存する'}
        </button>
      </div>
    </div>
  );
}
