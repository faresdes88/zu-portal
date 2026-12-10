// Event photo galleries: public upload link per event + admin review + public gallery.
// Images live in Supabase Storage (same free project as the portal) so they survive restarts;
// local dev falls back to DATA/photos.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const BUCKET = process.env.GAL_BUCKET || 'zu-event-photos';
const MAX_BYTES = 4 * 1024 * 1024;
const MAX_PER_GALLERY = 400;

export function makeGallery(X) {
  const { db, send, json, str, readBody, now, snapshot, headUser, user, brand, verify, DATA } = X;
  const SB = process.env.SUPABASE_URL, SBK = process.env.SUPABASE_KEY;
  const sh = { apikey: SBK, ...(SBK && !SBK.startsWith('sb_') ? { authorization: 'Bearer ' + SBK } : {}) };
  const B2K = process.env.B2_KEY_ID, B2S = process.env.B2_APP_KEY, B2B = process.env.B2_BUCKET || 'zu-event-photos';
  const b2on = !!(B2K && B2S);
  const local = !(SB && SBK) && !b2on;
  let b2 = null; // {token, apiUrl, dl, bucketId, bucketName, exp}
  async function b2auth() {
    if (b2 && Date.now() < b2.exp) return b2;
    const r = await fetch('https://api.backblazeb2.com/b2api/v3/b2_authorize_account', {
      headers: { authorization: 'Basic ' + Buffer.from(B2K + ':' + B2S).toString('base64') },
      signal: AbortSignal.timeout(15000)
    });
    if (!r.ok) throw new Error('b2 auth ' + r.status);
    const j = await r.json(), st = j.apiInfo?.storageApi || {}, al = st.allowed || {};
    b2 = { token: j.authorizationToken, apiUrl: st.apiUrl, dl: st.downloadUrl, bucketId: al.bucketId, bucketName: al.bucketName || B2B, exp: Date.now() + 20 * 3600e3 };
    return b2;
  }
  async function b2put(key, buf, mime) {
    try {
      const a = await b2auth();
      const ur = await fetch(a.apiUrl + '/b2api/v3/b2_get_upload_url?bucketId=' + encodeURIComponent(a.bucketId), { headers: { authorization: a.token }, signal: AbortSignal.timeout(15000) });
      if (!ur.ok) { console.log('[gallery] b2 upload url ' + ur.status); return false; }
      const u = await ur.json();
      const sha1 = crypto.createHash('sha1').update(buf).digest('hex');
      const r = await fetch(u.uploadUrl, {
        method: 'POST',
        headers: { authorization: u.authorizationToken, 'x-bz-file-name': encodeURIComponent(key), 'x-bz-content-sha1': sha1, 'content-type': mime },
        body: buf, signal: AbortSignal.timeout(30000)
      });
      if (!r.ok) { console.log('[gallery] b2 put ' + r.status + ' ' + (await r.text()).slice(0, 160)); return false; }
      return true;
    } catch (e) { console.log('[gallery] b2 put ' + e.message); return false; }
  }
  async function b2del(keys) {
    try {
      const a = await b2auth();
      for (const k of keys) {
        const lr = await fetch(a.apiUrl + '/b2api/v3/b2_list_file_names?bucketId=' + encodeURIComponent(a.bucketId) + '&prefix=' + encodeURIComponent(k) + '&maxFileCount=10', { headers: { authorization: a.token }, signal: AbortSignal.timeout(15000) });
        if (!lr.ok) continue;
        const lj = await lr.json();
        for (const f of (lj.files || [])) {
          if (f.fileName !== k) continue;
          await fetch(a.apiUrl + '/b2api/v3/b2_delete_file_version', { method: 'POST', headers: { authorization: a.token, 'content-type': 'application/json' }, body: JSON.stringify({ fileName: f.fileName, fileId: f.fileId }), signal: AbortSignal.timeout(15000) });
        }
      }
    } catch (e) { console.log('[gallery] b2 del ' + e.message); }
  }

  const PHOTOS = path.join(DATA, 'photos');
  fs.mkdirSync(PHOTOS, { recursive: true });

  db.exec(`
  CREATE TABLE IF NOT EXISTS galleries(id INTEGER PRIMARY KEY, slug TEXT UNIQUE, title TEXT, subtitle TEXT, event_date TEXT, status TEXT DEFAULT 'open', created_by TEXT, created_at TEXT);
  CREATE TABLE IF NOT EXISTS gallery_photos(id INTEGER PRIMARY KEY, gallery_id INTEGER, name TEXT, mime TEXT, size INTEGER, status TEXT DEFAULT 'pending', key TEXT, thumb_key TEXT, ip TEXT, created_at TEXT, reviewed_at TEXT, reviewed_by TEXT);`);

  // ---- storage ----
  let bucketState = null;
  async function ensureBucket() {
    if (b2on) { try { await b2auth(); return true; } catch (e) { console.log('[gallery] b2 ' + e.message); return 'b2 ' + e.message; } }
    if (local) return true;
    if (bucketState === true) return true;
    try {
      const r = await fetch(SB + '/storage/v1/bucket', {
        method: 'POST', headers: { ...sh, 'content-type': 'application/json' },
        body: JSON.stringify({ id: BUCKET, name: BUCKET, public: true, file_size_limit: MAX_BYTES, allowed_mime_types: ['image/jpeg', 'image/png', 'image/webp'] }),
        signal: AbortSignal.timeout(10000)
      });
      const t = (await r.text() || '').slice(0, 200);
      if (r.ok || /already exists|Duplicate/i.test(t)) { bucketState = true; return true; }
      bucketState = 'bucket ' + r.status + ' ' + t; console.log('[gallery] ' + bucketState); return bucketState;
    } catch (e) { bucketState = 'bucket ' + e.message; console.log('[gallery] ' + bucketState); return bucketState; }
  }
  const pubUrl = key => local ? '/api/gal/f/' + key
    : b2on ? (b2 && b2.dl ? b2.dl + '/file/' + encodeURIComponent(b2.bucketName) + '/' + key : 'https://f000.backblazeb2.com/file/' + encodeURIComponent(B2B) + '/' + key)
    : SB + '/storage/v1/object/public/' + BUCKET + '/' + key;
  async function put(key, buf, mime) {
    if (b2on) return b2put(key, buf, mime);
    if (local) { fs.writeFileSync(path.join(PHOTOS, key.replace(/\//g, '__')), buf); return true; }
    if ((await ensureBucket()) !== true) return false;
    try {
      const r = await fetch(SB + '/storage/v1/object/' + BUCKET + '/' + key, {
        method: 'POST', headers: { ...sh, 'content-type': mime, 'x-upsert': 'true', 'cache-control': 'max-age=31536000' },
        body: buf, signal: AbortSignal.timeout(25000)
      });
      if (!r.ok) { console.log('[gallery] put ' + r.status + ' ' + (await r.text()).slice(0, 160)); return false; }
      return true;
    } catch (e) { console.log('[gallery] put ' + e.message); return false; }
  }
  async function del(keys) {
    const ks = keys.filter(Boolean);
    if (!ks.length) return;
    if (b2on) return b2del(ks);
    if (local) { for (const k of ks) fs.rmSync(path.join(PHOTOS, k.replace(/\//g, '__')), { force: true }); return; }
    try { await fetch(SB + '/storage/v1/object/' + BUCKET, { method: 'DELETE', headers: { ...sh, 'content-type': 'application/json' }, body: JSON.stringify({ prefixes: ks }), signal: AbortSignal.timeout(10000) }); } catch {}
  }
  const sniff = b => (b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF) ? 'image/jpeg'
    : (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4E && b[3] === 0x47) ? 'image/png'
    : (b.slice(0, 4).toString() === 'RIFF' && b.slice(8, 12).toString() === 'WEBP') ? 'image/webp' : null;

  // ---- helpers ----
  const hits = new Map();
  function over(key, max, ms) {
    const t = Date.now(), a = (hits.get(key) || []).filter(x => t - x < ms); a.push(t); hits.set(key, a);
    if (hits.size > 4000) hits.clear();
    return a.length > max;
  }
  const ipOf = req => (req.headers['cf-connecting-ip'] || req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').toString().split(',')[0].trim();
  const slugify = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  const newSlug = () => crypto.randomBytes(4).toString('hex');
  const gById = id => db.prepare('SELECT * FROM galleries WHERE id=?').get(+id);
  const gBySlug = s => db.prepare('SELECT * FROM galleries WHERE slug=?').get(String(s || ''));
  const counts = gid => {
    const r = db.prepare("SELECT status, COUNT(*) c FROM gallery_photos WHERE gallery_id=? GROUP BY status").all(gid);
    const o = { pending: 0, approved: 0, rejected: 0 }; for (const x of r) o[x.status] = x.c; return o;
  };
  const photoOut = p => ({ id: p.id, url: pubUrl(p.key), thumb: p.thumb_key ? pubUrl(p.thumb_key) : pubUrl(p.key), at: p.created_at });
  const baseUrl = req => 'https://' + (req.headers['x-forwarded-host'] || req.headers.host || '') + '/e/';
  function adminOf(req) {
    const h = headUser(req);
    if (h) { const k = (db.prepare('SELECT o.key FROM offices o JOIN users x ON x.office_id=o.id WHERE x.id=?').get(h.id) || {}).key; if (k === 'office_media') return { u: h, kind: 'head', name: h.full_name }; return null; }
    const a = user(req);
    if (a && a.role === 'super_admin') return { u: a, kind: 'admin', name: a.full_name };
    return null;
  }

  async function api(req, res, url) {
    const p = url.pathname.replace(/^\/api\/gal/, ''), m = req.method, I = ipOf(req);

    // ---------- public ----------
    if (p === '/f/' || p.startsWith('/f/')) {
      if (local) {
        const f = path.join(PHOTOS, decodeURIComponent(p.slice(3)).replace(/\//g, '__'));
        if (!f.startsWith(PHOTOS) || !fs.existsSync(f)) return send(res, 404, { error: 'غير موجودة' });
        res.writeHead(200, { 'content-type': 'image/jpeg', 'cache-control': 'public, max-age=86400' }); return res.end(fs.readFileSync(f));
      }
      return send(res, 404, {});
    }
    let mm;
    if ((mm = /^\/e\/([A-Za-z0-9_-]{2,40})$/.exec(p)) && m === 'GET') {
      const g = gBySlug(mm[1]); if (!g) return send(res, 404, { error: 'الرابط غير صحيح' });
      const rows = db.prepare("SELECT id,key,thumb_key,created_at FROM gallery_photos WHERE gallery_id=? AND status='approved' ORDER BY id").all(g.id);
      return send(res, 200, { title: g.title, subtitle: g.subtitle || '', date: g.event_date || '', open: g.status === 'open', logo: brand(), photos: rows.map(photoOut), counts: { approved: rows.length } });
    }
    if ((mm = /^\/e\/([A-Za-z0-9_-]{2,40})\/upload$/.exec(p)) && m === 'POST') {
      if (over('up:' + I, 40, 600000)) return send(res, 429, { error: 'محاولات كثيرة، جرّب بعد شوي' });
      const g = gBySlug(mm[1]); if (!g) return send(res, 404, { error: 'الرابط غير صحيح' });
      if (g.status !== 'open') return send(res, 400, { error: 'الرفع مقفول لهذه الفعالية' });
      const ct = (req.headers['content-type'] || '').split(';')[0].trim();
      if (!/^image\/(jpeg|png|webp)$/.test(ct)) return send(res, 400, { error: 'صور JPG أو PNG أو WebP فقط' });
      const thumbFor = url.searchParams.get('pid');
      const buf = await readBody(req, MAX_BYTES + 1024).catch(() => null);
      if (!buf) return send(res, 413, { error: 'الصورة أكبر من 4 ميجا' });
      const real = sniff(buf); if (!real) return send(res, 400, { error: 'الملف مش صورة صحيحة' });
      if (thumbFor) {
        const ph = db.prepare('SELECT * FROM gallery_photos WHERE id=? AND gallery_id=?').get(+thumbFor, g.id);
        if (!ph) return send(res, 404, { error: 'غير موجودة' });
        const k = ph.key.replace(/\.[a-z]+$/, '') + '_t.jpg';
        if (!(await put(k, buf, 'image/jpeg'))) return send(res, 502, { error: 'تعذر حفظ الصورة' });
        db.prepare('UPDATE gallery_photos SET thumb_key=? WHERE id=?').run(k, ph.id); snapshot();
        return send(res, 200, { ok: true });
      }
      const name = str(url.searchParams.get('name'), 40).replace(/[\u0000-\u001f]/g, '');
      if (name.length < 2) return send(res, 400, { error: 'اكتب اسمك' });
      const total = db.prepare('SELECT COUNT(*) c FROM gallery_photos WHERE gallery_id=?').get(g.id).c;
      if (total >= MAX_PER_GALLERY) return send(res, 400, { error: 'المعرض وصل الحد الأقصى' });
      const r = db.prepare('INSERT INTO gallery_photos(gallery_id,name,mime,size,status,ip,created_at) VALUES(?,?,?,?,?,?,?)').run(g.id, name, real, buf.length, 'pending', I, now());
      const id = +r.lastInsertRowid, key = g.slug + '/' + id + (real === 'image/png' ? '.png' : '.jpg');
      if (!(await put(key, buf, real))) { db.prepare('DELETE FROM gallery_photos WHERE id=?').run(id); return send(res, 502, { error: 'تعذر حفظ الصورة، جرّب مرة تانية' }); }
      db.prepare('UPDATE gallery_photos SET key=? WHERE id=?').run(key, id); snapshot();
      return send(res, 200, { ok: true, id });
    }

    // ---------- admin ----------
    if (p === '/admin/login' && m === 'POST') {
      if (over('gl:' + I, 10, 600000)) return send(res, 429, { error: 'محاولات كثيرة، حاول لاحقاً' });
      const b = await json(req); if (!b) return send(res, 400, {});
      const email = str(b.email, 100).toLowerCase(), pw = String(b.password || '');
      const row = db.prepare('SELECT * FROM users WHERE email=?').get(email);
      if (row && /^office_/.test(row.role) && verify(pw, row.pass)) {
        const k = (db.prepare('SELECT o.key FROM offices o JOIN users x ON x.office_id=o.id WHERE x.id=?').get(row.id) || {}).key;
        if (k !== 'office_media') return send(res, 401, { error: 'هذا الحساب ليس لمكتب الإعلام' });
        const sid = crypto.randomBytes(24).toString('hex'); db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(sid, row.id, now());
        return send(res, 200, { ok: true, name: row.full_name }, { 'set-cookie': `hsid=${sid}; HttpOnly; Path=/; SameSite=Lax; Max-Age=1209600${process.env.SECURE ? '; Secure' : ''}` });
      }
      if (row && row.role === 'super_admin' && verify(pw, row.pass)) {
        const sid = crypto.randomBytes(24).toString('hex'); db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(sid, row.id, now());
        return send(res, 200, { ok: true, name: row.full_name }, { 'set-cookie': `sid=${sid}; HttpOnly; Path=/; SameSite=Lax; Max-Age=1209600${process.env.SECURE ? '; Secure' : ''}` });
      }
      return send(res, 401, { error: 'بيانات الدخول غير صحيحة' });
    }
    if (p === '/admin/logout' && m === 'POST') {
      for (const n of ['hsid', 'sid']) { const c = new RegExp('(?:^|; )' + n + '=([a-f0-9]+)').exec(req.headers.cookie || ''); if (c) db.prepare('DELETE FROM sessions WHERE sid=?').run(c[1]); }
      return send(res, 200, { ok: true }, { 'set-cookie': 'hsid=; Path=/; Max-Age=0' });
    }
    if (!p.startsWith('/admin/')) return send(res, 404, { error: 'غير موجود' });
    const A = adminOf(req);
    if (!A) return send(res, 401, { error: 'يلزم تسجيل الدخول' });
    if (p === '/admin/me') return send(res, 200, { name: A.name, kind: A.kind, storage: b2on ? (b2 ? 'b2:' + (b2.bucketName || '') : 'b2:pending') : local ? 'local' : (bucketState === true ? 'ok' : bucketState || 'unknown') });
    if (p === '/admin/galleries' && m === 'GET') {
      const rows = db.prepare('SELECT * FROM galleries ORDER BY id DESC').all();
      return send(res, 200, rows.map(g => ({ id: g.id, slug: g.slug, title: g.title, subtitle: g.subtitle, date: g.event_date, status: g.status, created_at: g.created_at, link: baseUrl(req) + g.slug, counts: counts(g.id) })));
    }
    if (p === '/admin/galleries' && m === 'POST') {
      const b = await json(req); if (!b) return send(res, 400, {});
      const title = str(b.title, 120); if (title.length < 3) return send(res, 400, { error: 'اكتب اسم الفعالية' });
      let slug = slugify(b.slug) || newSlug();
      if (db.prepare('SELECT 1 FROM galleries WHERE slug=?').get(slug)) slug = newSlug();
      const r = db.prepare('INSERT INTO galleries(slug,title,subtitle,event_date,status,created_by,created_at) VALUES(?,?,?,?,?,?,?)').run(slug, title, str(b.subtitle, 160), /^\d{4}-\d{2}-\d{2}$/.test(b.date || '') ? b.date : null, 'open', A.name, now());
      snapshot();
      const g = gById(r.lastInsertRowid);
      return send(res, 200, { id: g.id, slug: g.slug, link: baseUrl(req) + g.slug });
    }
    if ((mm = /^\/admin\/galleries\/(\d+)$/.exec(p))) {
      const g = gById(mm[1]); if (!g) return send(res, 404, { error: 'غير موجود' });
      if (m === 'GET') {
        const rows = db.prepare('SELECT * FROM gallery_photos WHERE gallery_id=? ORDER BY id DESC').all(g.id);
        return send(res, 200, { id: g.id, slug: g.slug, title: g.title, subtitle: g.subtitle, date: g.event_date, status: g.status, link: baseUrl(req) + g.slug, counts: counts(g.id), photos: rows.map(r => ({ ...photoOut(r), name: r.name, status: r.status, size: r.size, reviewed_at: r.reviewed_at })) });
      }
      if (m === 'PATCH') {
        const b = await json(req); if (!b) return send(res, 400, {});
        const st = ['open', 'closed'].includes(b.status) ? b.status : g.status;
        db.prepare('UPDATE galleries SET status=?, title=?, subtitle=? WHERE id=?').run(st, b.title !== undefined ? (str(b.title, 120) || g.title) : g.title, b.subtitle !== undefined ? str(b.subtitle, 160) : g.subtitle, g.id);
        snapshot(); return send(res, 200, { ok: true });
      }
      if (m === 'DELETE') {
        const rows = db.prepare('SELECT key,thumb_key FROM gallery_photos WHERE gallery_id=?').all(g.id);
        await del(rows.flatMap(r => [r.key, r.thumb_key]));
        db.prepare('DELETE FROM gallery_photos WHERE gallery_id=?').run(g.id); db.prepare('DELETE FROM galleries WHERE id=?').run(g.id);
        snapshot(); return send(res, 200, { ok: true });
      }
    }
    if ((mm = /^\/admin\/photos\/(\d+)$/.exec(p))) {
      const ph = db.prepare('SELECT * FROM gallery_photos WHERE id=?').get(+mm[1]); if (!ph) return send(res, 404, { error: 'غير موجودة' });
      if (m === 'PATCH') {
        const b = await json(req); if (!b) return send(res, 400, {});
        if (!['approved', 'rejected', 'pending'].includes(b.status)) return send(res, 400, { error: 'حالة غير معروفة' });
        db.prepare('UPDATE gallery_photos SET status=?, reviewed_at=?, reviewed_by=? WHERE id=?').run(b.status, now(), A.name, ph.id);
        if (b.status === 'rejected') await del([ph.key, ph.thumb_key]);
        snapshot(); return send(res, 200, { ok: true });
      }
      if (m === 'DELETE') {
        await del([ph.key, ph.thumb_key]);
        db.prepare('DELETE FROM gallery_photos WHERE id=?').run(ph.id); snapshot(); return send(res, 200, { ok: true });
      }
    }
    return send(res, 404, { error: 'غير موجود' });
  }

  return { api, ensureBucket, bucket: BUCKET };
}

