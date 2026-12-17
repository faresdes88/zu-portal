// Event photo galleries: public upload link per event + admin review + public gallery.
// Images live in Supabase Storage (same free project as the portal) so they survive restarts;
// local dev falls back to DATA/photos.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const BUCKET = process.env.GAL_BUCKET || 'zu-event-photos';
const MAX_BYTES = 8 * 1024 * 1024;
const MIMES = ['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/quicktime', 'video/webm', 'video/x-m4v'];
const MAX_VIDEO = 45 * 1024 * 1024;
const MAX_VIDEOS = 20;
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
  CREATE TABLE IF NOT EXISTS gallery_photos(id INTEGER PRIMARY KEY, gallery_id INTEGER, name TEXT, mime TEXT, size INTEGER, status TEXT DEFAULT 'pending', key TEXT, thumb_key TEXT, ip TEXT, created_at TEXT, reviewed_at TEXT, reviewed_by TEXT);
  CREATE TABLE IF NOT EXISTS flags(k TEXT PRIMARY KEY);`);
  for (const [c, d] of [['kind', "TEXT DEFAULT 'photo'"], ['dur', 'REAL']]) { try { db.exec('ALTER TABLE gallery_photos ADD COLUMN ' + c + ' ' + d); } catch {} }
  try { db.exec('ALTER TABLE galleries ADD COLUMN qr_label TEXT'); } catch {}

  // ---- storage ----
  let bucketState = null;
  async function ensureBucket() {
    if (b2on) { try { await b2auth(); return true; } catch (e) { console.log('[gallery] b2 ' + e.message); return 'b2 ' + e.message; } }
    if (local) return true;
    if (bucketState === true) return true;
    try {
      const bbody = JSON.stringify({ id: BUCKET, name: BUCKET, public: false, file_size_limit: MAX_VIDEO, allowed_mime_types: MIMES });
      const r = await fetch(SB + '/storage/v1/bucket', {
        method: 'POST', headers: { ...sh, 'content-type': 'application/json' },
        body: bbody, signal: AbortSignal.timeout(10000)
      });
      const t = (await r.text() || '').slice(0, 200);
      // the bucket may already exist: always push the current limits and mime list
      const u = await fetch(SB + '/storage/v1/bucket/' + BUCKET, {
        method: 'PUT', headers: { ...sh, 'content-type': 'application/json' },
        body: bbody, signal: AbortSignal.timeout(10000)
      });
      if (u.ok || r.ok || /already exists|Duplicate/i.test(t)) { bucketState = true; return true; }
      bucketState = 'bucket ' + u.status + ' ' + (await u.text() || '').slice(0, 160); console.log('[gallery] ' + bucketState); return bucketState;
    } catch (e) { bucketState = 'bucket ' + e.message; console.log('[gallery] ' + bucketState); return bucketState; }
  }
  const pubUrl = key => local ? '/api/gal/f/' + key
    : b2on ? (b2 && b2.dl ? b2.dl + '/file/' + encodeURIComponent(b2.bucketName) + '/' + key : 'https://f000.backblazeb2.com/file/' + encodeURIComponent(B2B) + '/' + key)
    : SB + '/storage/v1/object/public/' + BUCKET + '/' + key;
  // the bucket is private: media is only reachable through short-lived signed links
  async function sign(key) {
    if (!key) return null;
    if (local) return '/api/gal/f/' + key;
    if (b2on) return pubUrl(key);
    try {
      const r = await fetch(SB + '/storage/v1/object/sign/' + BUCKET + '/' + key, {
        method: 'POST', headers: { ...sh, 'content-type': 'application/json' },
        body: JSON.stringify({ expiresIn: 3600 }), signal: AbortSignal.timeout(8000)
      });
      if (!r.ok) { console.log('[gallery] sign ' + r.status); return null; }
      const j = await r.json();
      return j.signedURL ? SB + '/storage/v1' + j.signedURL : null;
    } catch (e) { console.log('[gallery] sign ' + e.message); return null; }
  }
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
  const sniffVid = b => (b.length > 12 && b.slice(4, 8).toString() === 'ftyp') ? 'video/mp4'
    : (b[0] === 0x1A && b[1] === 0x45 && b[2] === 0xDF && b[3] === 0xA3) ? 'video/webm' : null;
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
    const r = db.prepare("SELECT status, kind, COUNT(*) c, COALESCE(SUM(size),0) b FROM gallery_photos WHERE gallery_id=? AND status!='archived' GROUP BY status, kind").all(gid);
    const o = { pending: 0, approved: 0, rejected: 0, archived: 0, videos: 0, bytes: 0 };
    for (const x of r) { o[x.status] = (o[x.status] || 0) + x.c; if (x.kind === 'video') o.videos += x.c; o.bytes += x.b; }
    return o;
  };
  const photoOut = async p => ({ id: p.id, url: await sign(p.key), thumb: await sign(p.thumb_key || (p.kind === 'video' ? null : p.key)), kind: p.kind || 'photo', dur: p.dur || null, at: p.created_at });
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
      if (!adminOf(req)) return send(res, 401, { error: 'غير مصرّح' });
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
      // photos stay private: the public link only carries the event header, never media
      return send(res, 200, { title: g.title, subtitle: g.subtitle || '', date: g.event_date || '', open: g.status === 'open', logo: brand(), photos: [], counts: { approved: 0 } });
    }
    if ((mm = /^\/e\/([A-Za-z0-9_-]{2,40})\/upload$/.exec(p)) && m === 'POST') {
      if (over('up:' + I, 40, 600000)) return send(res, 429, { error: 'محاولات كثيرة، جرّب بعد شوي' });
      const g = gBySlug(mm[1]); if (!g) return send(res, 404, { error: 'الرابط غير صحيح' });
      const adm = adminOf(req);
      if (!adm && g.status !== 'open') return send(res, 400, { error: 'الرفع مقفول لهذه الفعالية' });
      const ct = (req.headers['content-type'] || '').split(';')[0].trim();
      const isVid = /^video\//.test(ct);
      if (!isVid && !/^image\/(jpeg|png|webp)$/.test(ct)) return send(res, 400, { error: 'الصيغة مو مدعومة — صور JPG أو PNG أو WebP. إذا صورتك من الآيفون بصيغة HEIC: افتح الرابط من سفاري، أو خلّي الكاميرا تحفظ JPEG (الإعدادات ← الكاميرا ← الصيغ ← الأكثر توافقاً).' });
      const thumbFor = url.searchParams.get('pid');
      const buf = await readBody(req, isVid ? MAX_VIDEO + 1024 : MAX_BYTES + 1024).catch(() => null);
      if (!buf) return send(res, 413, { error: isVid ? 'المقطع أكبر من 45 ميجا' : 'الصورة أكبر من 8 ميجا' });
      const real = isVid ? sniffVid(buf) : sniff(buf);
      if (!real) return send(res, 400, { error: isVid ? 'صيغة الفيديو غير مدعومة (MP4 أو WebM)' : 'الملف مش صورة صحيحة' });
      if (thumbFor) {
        const ph = db.prepare('SELECT * FROM gallery_photos WHERE id=? AND gallery_id=?').get(+thumbFor, g.id);
        if (!ph) return send(res, 404, { error: 'غير موجودة' });
        const k = ph.key.replace(/\.[a-z]+$/, '') + '_t.jpg';
        if (!(await put(k, buf, 'image/jpeg'))) return send(res, 502, { error: 'تعذر حفظ الصورة' });
        db.prepare('UPDATE gallery_photos SET thumb_key=? WHERE id=?').run(k, ph.id); snapshot();
        return send(res, 200, { ok: true });
      }
      let name = str(url.searchParams.get('name'), 40).replace(/[\u0000-\u001f]/g, '');
      if (adm) name = name.length >= 2 ? name : (adm.name || 'مكتب الإعلام');
      else if (name.length < 2) return send(res, 400, { error: 'اكتب اسمك' });
      const total = db.prepare('SELECT COUNT(*) c FROM gallery_photos WHERE gallery_id=?').get(g.id).c;
      if (total >= MAX_PER_GALLERY) return send(res, 400, { error: 'المعرض وصل الحد الأقصى' });
      if (isVid) {
        const vids = db.prepare("SELECT COUNT(*) c FROM gallery_photos WHERE gallery_id=? AND kind='video' AND status!='rejected'").get(g.id).c;
        if (vids >= MAX_VIDEOS) return send(res, 400, { error: 'وصلت الفعالية الحد الأقصى (' + MAX_VIDEOS + ' مقطع)' });
      }
      const dur = isVid ? Math.max(0, Math.min(600, parseFloat(url.searchParams.get('dur') || '0') || 0)) : null;
      const st = adm ? 'approved' : 'pending';
      const r = db.prepare('INSERT INTO gallery_photos(gallery_id,name,mime,size,status,ip,created_at,kind,dur) VALUES(?,?,?,?,?,?,?,?,?)').run(g.id, name, real, buf.length, st, I, now(), isVid ? 'video' : 'photo', dur);
      const id = +r.lastInsertRowid;
      const ext = real === 'image/png' ? '.png' : real === 'image/webp' ? '.webp' : real === 'video/webm' ? '.webm' : isVid ? '.mp4' : '.jpg';
      const key = g.slug + '/' + crypto.randomBytes(12).toString('hex') + ext;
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
    if (p === '/events' && m === 'GET') {
      const rows = db.prepare("SELECT * FROM galleries WHERE status='open' ORDER BY COALESCE(event_date,'') DESC, id DESC").all();
      // media counts are for the office only; visitors get the event header without numbers
      const adm = adminOf(req);
      return send(res, 200, rows.map(g => {
        const base = { slug: g.slug, title: g.title, subtitle: g.subtitle || '', date: g.event_date || '', link: baseUrl(req) + g.slug };
        if (!adm) return base;
        const c = counts(g.id); return { ...base, approved: c.approved, videos: c.videos };
      }));
    }
    if (p === '/admin/account' && m === 'POST') {
      const b = (await json(req)) || {};
      const ad = adminOf(req);
      if (!ad || !ad.u) return send(res, 401, { error: 'لازم تسجّل دخول' });
      const u = db.prepare('SELECT * FROM users WHERE id=?').get(ad.u.id);
      if (!u || !u.pass) return send(res, 400, { error: 'ما في حساب' });
      if (!verify(String(b.current_password || ''), u.pass)) return send(res, 400, { error: 'كلمة المرور الحالية غير صحيحة' });
      const email = b.email !== undefined ? str(b.email, 100).toLowerCase() : u.email;
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(email)) return send(res, 400, { error: 'البريد الإلكتروني غير صحيح' });
      if (email !== u.email && db.prepare('SELECT 1 FROM users WHERE email=? AND id!=?').get(email, u.id)) return send(res, 400, { error: 'هذا البريد مستخدم لحساب تاني' });
      const np = b.new_password ? String(b.new_password) : '';
      if (np && np.length < 8) return send(res, 400, { error: 'كلمة المرور الجديدة لازم 8 أحرف على الأقل' });
      const salt = crypto.randomBytes(16).toString('hex');
      const npHash = np ? salt + ':' + crypto.scryptSync(np, salt, 32).toString('hex') : u.pass;
      db.prepare('UPDATE users SET email=?, pass=? WHERE id=?').run(email, npHash, u.id);
      db.prepare('DELETE FROM sessions WHERE user_id=?').run(u.id);
      snapshot();
      return send(res, 200, { ok: true, relogin: true, email });
    }
    if (!p.startsWith('/admin/')) return send(res, 404, { error: 'غير موجود' });
    const A = adminOf(req);
    if (!A) return send(res, 401, { error: 'يلزم تسجيل الدخول' });
    if (p === '/admin/me') return send(res, 200, { name: A.name, email: (A.u && A.u.email) || '', kind: A.kind, storage: b2on ? (b2 ? 'b2:' + (b2.bucketName || '') : 'b2:pending') : local ? 'local' : (bucketState === true ? 'ok' : bucketState || 'unknown') });
    // ---------- unified media-office dashboard: tickets, calendar, stats ----------
    const ST_AR = { new: 'جديدة', in_review: 'قيد المراجعة', forwarded: 'محوّلة', resolved: 'منجزة', published_faq: 'منشورة' };
    const CAT_AR = { inquiry: 'استفسار', suggestion: 'اقتراح', complaint: 'شكوى', technical: 'مشكلة تقنية' };
    if (p === '/admin/tickets' && m === 'GET') {
      const rows = db.prepare("SELECT id,ticket_number,category,faculty,academic_year,message,status,official_reply,is_public,public_question,created_at,updated_at FROM tickets ORDER BY (status='new') DESC, created_at DESC LIMIT 200").all();
      return send(res, 200, rows.map(t => ({ id: t.id, number: t.ticket_number, category: t.category, category_ar: CAT_AR[t.category] || t.category, faculty: t.faculty, year: t.academic_year, message: t.message, status: t.status, status_ar: ST_AR[t.status] || t.status, reply: t.official_reply || '', is_public: !!t.is_public, public_question: t.public_question || '', at: t.created_at, updated: t.updated_at })));
    }
    if ((mm = /^\/admin\/tickets\/(\d+)$/.exec(p)) && m === 'DELETE') {
      const t = db.prepare('SELECT id FROM tickets WHERE id=?').get(+mm[1]); if (!t) return send(res, 404, { error: 'ما في تذكرة' });
      db.prepare('DELETE FROM tickets WHERE id=?').run(t.id); snapshot();
      return send(res, 200, { ok: true });
    }
    if ((mm = /^\/admin\/tickets\/(\d+)$/.exec(p)) && m === 'PATCH') {
      const t = db.prepare('SELECT * FROM tickets WHERE id=?').get(+mm[1]); if (!t) return send(res, 404, { error: 'ما في تذكرة' });
      const b = (await json(req)) || {};
      const st = ['new', 'in_review', 'forwarded', 'resolved', 'published_faq'].includes(b.status) ? b.status : t.status;
      const reply = b.reply !== undefined ? str(b.reply, 4000) : (t.official_reply || '');
      const pub = b.is_public === undefined ? (t.is_public ? 1 : 0) : (b.is_public ? 1 : 0);
      const pq = b.public_question !== undefined ? str(b.public_question, 300) : (t.public_question || null);
      const finalStatus = (pub && (st === 'resolved' || st === 'published_faq') && reply) ? 'published_faq' : st;
      db.prepare('UPDATE tickets SET status=?,official_reply=?,is_public=?,public_question=?,notified=1,updated_at=? WHERE id=?').run(finalStatus, reply || null, pub, pq, now(), t.id);
      snapshot();
      return send(res, 200, { ok: true, status: finalStatus, status_ar: ST_AR[finalStatus] || finalStatus });
    }
    if (p === '/admin/events' && m === 'GET') {
      const rows = db.prepare('SELECT * FROM events ORDER BY start_time DESC LIMIT 200').all();
      return send(res, 200, rows.map(e => ({ id: e.id, title: e.title, description: e.description || '', organizer: e.organizer || '', faculty: e.faculty || 'عام', location: e.location || '', start: e.start_time, end: e.end_time, status: e.status || 'upcoming' })));
    }
    if (p === '/admin/events' && m === 'POST') {
      const b = (await json(req)) || {};
      const title = str(b.title, 160); if (title.length < 3) return send(res, 400, { error: 'اكتب عنوان الفعالية' });
      const st = str(b.start, 40); if (!st) return send(res, 400, { error: 'حدّد الموعد' });
      const en = str(b.end, 40) || st;
      const r = db.prepare('INSERT INTO events(title,description,organizer,faculty,location,start_time,end_time,status,created_by) VALUES(?,?,?,?,?,?,?,?,?)').run(title, str(b.description, 1000), str(b.organizer, 120), str(b.faculty, 60) || 'عام', str(b.location, 160), st, en, 'upcoming', A.name || 'مكتب الإعلام');
      snapshot();
      return send(res, 200, { ok: true, id: r.lastInsertRowid });
    }
    if ((mm = /^\/admin\/events\/(\d+)$/.exec(p)) && (m === 'PATCH' || m === 'DELETE')) {
      const e = db.prepare('SELECT * FROM events WHERE id=?').get(+mm[1]); if (!e) return send(res, 404, { error: 'ما في فعالية' });
      if (m === 'DELETE') { db.prepare('DELETE FROM events WHERE id=?').run(e.id); snapshot(); return send(res, 200, { ok: true }); }
      const b = (await json(req)) || {};
      db.prepare('UPDATE events SET title=?,description=?,organizer=?,faculty=?,location=?,start_time=?,end_time=?,status=? WHERE id=?').run(
        b.title !== undefined ? (str(b.title, 160) || e.title) : e.title,
        b.description !== undefined ? str(b.description, 1000) : e.description,
        b.organizer !== undefined ? str(b.organizer, 120) : e.organizer,
        b.faculty !== undefined ? (str(b.faculty, 60) || 'عام') : e.faculty,
        b.location !== undefined ? str(b.location, 160) : e.location,
        b.start !== undefined && b.start ? str(b.start, 40) : e.start_time,
        b.end !== undefined && b.end ? str(b.end, 40) : e.end_time,
        ['upcoming', 'ongoing', 'done', 'cancelled'].includes(b.status) ? b.status : (e.status || 'upcoming'),
        e.id);
      snapshot();
      return send(res, 200, { ok: true });
    }
    if (p === '/admin/stats' && m === 'GET') {
      const c = (q, ...a) => db.prepare(q).get(...a).c;
      return send(res, 200, {
        photos: c("SELECT COUNT(*) c FROM gallery_photos WHERE kind!='video' AND status='approved'"),
        videos: c("SELECT COUNT(*) c FROM gallery_photos WHERE kind='video' AND status='approved'"),
        pending: c("SELECT COUNT(*) c FROM gallery_photos WHERE status='pending'"),
        events_total: c('SELECT COUNT(*) c FROM events'),
        events_upcoming: c("SELECT COUNT(*) c FROM events WHERE status='upcoming'"),
        galleries: c('SELECT COUNT(*) c FROM galleries'),
        tickets_total: c('SELECT COUNT(*) c FROM tickets'),
        tickets_new: c("SELECT COUNT(*) c FROM tickets WHERE status='new'"),
        tickets_answered: c("SELECT COUNT(*) c FROM tickets WHERE status IN ('resolved','published_faq')"),
        faq: c("SELECT COUNT(*) c FROM tickets WHERE status='published_faq'")
      });
    }
    if (p === '/admin/galleries' && m === 'GET') {
      const rows = db.prepare('SELECT * FROM galleries ORDER BY id DESC').all();
      return send(res, 200, rows.map(g => ({ id: g.id, slug: g.slug, title: g.title, subtitle: g.subtitle, date: g.event_date, status: g.status, created_at: g.created_at, link: baseUrl(req) + g.slug, counts: counts(g.id) })));
    }
    if (p === '/admin/galleries' && m === 'POST') {
      const b = await json(req); if (!b) return send(res, 400, {});
      const title = str(b.title, 120); if (title.length < 3) return send(res, 400, { error: 'اكتب اسم الفعالية' });
      let slug = slugify(b.slug) || newSlug();
      if (db.prepare('SELECT 1 FROM galleries WHERE slug=?').get(slug)) slug = newSlug();
      const r = db.prepare('INSERT INTO galleries(slug,title,subtitle,event_date,status,created_by,created_at,qr_label) VALUES(?,?,?,?,?,?,?,?)').run(slug, title, str(b.subtitle, 160), /^\d{4}-\d{2}-\d{2}$/.test(b.date || '') ? b.date : null, 'open', A.name, now(), str(b.qr_label, 80) || null);
      snapshot();
      const g = gById(r.lastInsertRowid);
      return send(res, 200, { id: g.id, slug: g.slug, title: g.title, qr_label: g.qr_label || '', link: baseUrl(req) + g.slug });
    }
    if ((mm = /^\/admin\/galleries\/(\d+)$/.exec(p))) {
      const g = gById(mm[1]); if (!g) return send(res, 404, { error: 'غير موجود' });
      if (m === 'GET') {
        const rows = db.prepare('SELECT * FROM gallery_photos WHERE gallery_id=? ORDER BY id DESC').all(g.id);
        return send(res, 200, { id: g.id, slug: g.slug, title: g.title, subtitle: g.subtitle, qr_label: g.qr_label || '', date: g.event_date, status: g.status, link: baseUrl(req) + g.slug, counts: counts(g.id), photos: await Promise.all(rows.map(async r => ({ ...(await photoOut(r)), name: r.name, status: r.status, size: r.size, reviewed_at: r.reviewed_at }))) });
      }
      if (m === 'PATCH') {
        const b = await json(req); if (!b) return send(res, 400, {});
        const st = ['open', 'closed'].includes(b.status) ? b.status : g.status;
        const ql = b.qr_label !== undefined ? (str(b.qr_label, 80) || null) : (g.qr_label || null);
        db.prepare('UPDATE galleries SET status=?, title=?, subtitle=?, qr_label=? WHERE id=?').run(st, b.title !== undefined ? (str(b.title, 120) || g.title) : g.title, b.subtitle !== undefined ? str(b.subtitle, 160) : g.subtitle, ql, g.id);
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
    if ((mm = /^\/admin\/galleries\/(\d+)\/archive$/.exec(p)) && m === 'GET') {
      const g = gById(mm[1]); if (!g) return send(res, 404, { error: 'غير موجود' });
      return await sendArchive(res, g);
    }
    if ((mm = /^\/admin\/galleries\/(\d+)\/clear$/.exec(p)) && m === 'POST') {
      const g = gById(mm[1]); if (!g) return send(res, 404, { error: 'غير موجود' });
      const rows = db.prepare("SELECT id,key,thumb_key FROM gallery_photos WHERE gallery_id=? AND status!='archived'").all(g.id);
      await del(rows.flatMap(r => [r.key, r.thumb_key]));
      db.prepare("UPDATE gallery_photos SET status='archived', key=NULL, thumb_key=NULL WHERE gallery_id=?").run(g.id);
      snapshot();
      return send(res, 200, { ok: true, archived: rows.length });
    }
    return send(res, 404, { error: 'غير موجود' });
  }

  // ---- zip archive of one gallery ----
  const crcTable = (() => { const t = new Int32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c; } return t; })();
  const crc32 = b => { let c = -1; for (let i = 0; i < b.length; i++) c = crcTable[(c ^ b[i]) & 0xFF] ^ (c >>> 8); return (c ^ -1) >>> 0; };
  async function bytesOf(key) {
    if (local) { const f = path.join(PHOTOS, key.replace(/\//g, '__')); return fs.existsSync(f) ? fs.readFileSync(f) : null; }
    try { const r = await fetch(SB + '/storage/v1/object/' + BUCKET + '/' + key, { headers: sh, signal: AbortSignal.timeout(60000) }); return r.ok ? Buffer.from(await r.arrayBuffer()) : null; } catch { return null; }
  }
  const safeName = s => String(s || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').slice(0, 40) || 'ملف';
  async function sendArchive(res, g) {
    const rows = db.prepare("SELECT * FROM gallery_photos WHERE gallery_id=? AND status!='archived' AND key IS NOT NULL ORDER BY id").all(g.id);
    const files = [];
    const man = ['أرشيف فعالية: ' + g.title, 'الرابط: /e/' + g.slug, 'تاريخ الأرشيف: ' + new Date().toISOString().slice(0, 16).replace('T', ' '), ''];
    for (const r of rows) {
      const ext = path.extname(r.key || '') || (r.kind === 'video' ? '.mp4' : '.jpg');
      const nm = safeName(r.name) + '-' + r.id + ext;
      files.push({ name: nm, key: r.key });
      man.push([r.id, r.kind === 'video' ? 'فيديو' : 'صورة', r.status === 'approved' ? 'منشور' : r.status === 'pending' ? 'معلّق' : 'مرفوض', r.name, Math.round((r.size || 0) / 1024) + ' كيلو', nm].join(' | '));
    }
    const manBuf = Buffer.from('\ufeff' + man.join('\r\n'), 'utf8');
    const all = [{ name: 'بيانات-الفعالية.txt', buf: manBuf }, ...files];
    res.writeHead(200, {
      'content-type': 'application/zip',
      'content-disposition': 'attachment; filename="' + encodeURIComponent(g.slug) + '.zip"; filename*=UTF-8\'\'' + encodeURIComponent(g.slug) + '.zip',
      'cache-control': 'no-store'
    });
    let off = 0; const central = [];
    const dt = new Date(), dtime = ((dt.getHours() << 11) | (dt.getMinutes() << 5) | (dt.getSeconds() >> 1)) & 0xFFFF, ddate = (((dt.getFullYear() - 1980) << 9) | ((dt.getMonth() + 1) << 5) | dt.getDate()) & 0xFFFF;
    for (const f of all) {
      const data = f.buf || (await bytesOf(f.key));
      if (!data) continue;
      const nameBuf = Buffer.from(f.name, 'utf8'), crc = crc32(data);
      const lh = Buffer.alloc(30);
      lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6); lh.writeUInt16LE(0, 8);
      lh.writeUInt16LE(dtime, 10); lh.writeUInt16LE(ddate, 12); lh.writeUInt32LE(crc, 14);
      lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(nameBuf.length, 26); lh.writeUInt16LE(0, 28);
      res.write(lh); res.write(nameBuf); res.write(data);
      central.push({ nameBuf, crc, size: data.length, off });
      off += 30 + nameBuf.length + data.length;
    }
    const cdStart = off; let cdSize = 0;
    for (const c of central) {
      const ch = Buffer.alloc(46);
      ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800, 8); ch.writeUInt16LE(0, 10);
      ch.writeUInt16LE(dtime, 12); ch.writeUInt16LE(ddate, 14); ch.writeUInt32LE(c.crc, 16);
      ch.writeUInt32LE(c.size, 20); ch.writeUInt32LE(c.size, 24); ch.writeUInt16LE(c.nameBuf.length, 28);
      ch.writeUInt16LE(0, 30); ch.writeUInt16LE(0, 32); ch.writeUInt16LE(0, 34); ch.writeUInt16LE(0, 36);
      ch.writeUInt32LE(0, 38); ch.writeUInt32LE(c.off, 42);
      res.write(ch); res.write(c.nameBuf);
      cdSize += 46 + c.nameBuf.length;
    }
    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(0, 4); eocd.writeUInt16LE(0, 6);
    eocd.writeUInt16LE(central.length, 8); eocd.writeUInt16LE(central.length, 10);
    eocd.writeUInt32LE(cdSize, 12); eocd.writeUInt32LE(cdStart, 16); eocd.writeUInt16LE(0, 20);
    res.end(eocd);
  }

  return { api, ensureBucket, bucket: BUCKET };
}

