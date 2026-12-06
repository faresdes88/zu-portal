import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import qrcode from 'qrcode-generator';

const PORT = +process.env.PORT || 3000;
const DATA = process.env.DATA_DIR || path.resolve('data');
const PUB = path.resolve('public');
fs.mkdirSync(path.join(DATA, 'uploads'), { recursive: true });
const SB = process.env.SUPABASE_URL, SBK = process.env.SUPABASE_KEY;
const sbh = { apikey: SBK, ...(SBK && !SBK.startsWith('sb_') ? { authorization: 'Bearer ' + SBK } : {}), 'content-type': 'application/json' };
if (SB && SBK && !fs.existsSync(path.join(DATA, 'zu.db'))) {
  try {
    const r = await fetch(SB + '/rest/v1/zu_snapshot?id=eq.1&select=data', { headers: sbh });
    const j = await r.json();
    if (j[0]?.data) { const o = JSON.parse(j[0].data); fs.writeFileSync(path.join(DATA, 'zu.db'), Buffer.from(o.db, 'base64')); for (const [n, b] of Object.entries(o.up || {})) fs.writeFileSync(path.join(DATA, 'uploads', path.basename(n)), Buffer.from(b, 'base64')); console.log('restored snapshot'); }
  } catch (e) { console.log('restore failed', e.message); }
}
const db = new DatabaseSync(path.join(DATA, 'zu.db'));
let snapT = null, snapQ = Promise.resolve(), snapState = { ok: null, at: null, err: null, dirty: false };
const doSnap = async () => { if (!SB || !SBK) return true; try {
  db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
  const up = {}; for (const n of fs.readdirSync(path.join(DATA, 'uploads'))) up[n] = fs.readFileSync(path.join(DATA, 'uploads', n)).toString('base64');
  const data = JSON.stringify({ db: fs.readFileSync(path.join(DATA, 'zu.db')).toString('base64'), up });
  const r = await fetch(SB + '/rest/v1/zu_snapshot', { method: 'POST', headers: { ...sbh, prefer: 'resolution=merge-duplicates' }, body: JSON.stringify({ id: 1, data, updated_at: new Date().toISOString() }), signal: AbortSignal.timeout(+process.env.SNAP_TIMEOUT_MS || 8000) });
  if (!r.ok) throw new Error('status ' + r.status);
  snapState = { ok: true, at: new Date().toISOString(), err: null, dirty: false }; return true;
} catch (e) { snapState = { ...snapState, ok: false, err: e.message, dirty: true }; console.log('snapshot failed', e.message); return false; } };
const flush = () => (snapQ = snapQ.then(doSnap));
const snapshot = () => { if (!SB || !SBK) return; snapState.dirty = true; clearTimeout(snapT); snapT = setTimeout(async () => { if (!(await flush())) { snapT = setTimeout(function retry() { flush().then(ok => { if (!ok) snapT = setTimeout(retry, 20000); }); }, 20000); } }, 3000); };
db.exec(`
PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, full_name TEXT, email TEXT UNIQUE, role TEXT, pass TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS sessions(sid TEXT PRIMARY KEY, user_id INTEGER, created_at TEXT);
CREATE TABLE IF NOT EXISTS tickets(id INTEGER PRIMARY KEY, ticket_number TEXT UNIQUE, category TEXT, faculty TEXT, academic_year INTEGER, message TEXT, is_anonymous INTEGER DEFAULT 1, contact_info TEXT, status TEXT DEFAULT 'new', official_reply TEXT, is_public INTEGER DEFAULT 0, public_question TEXT, created_at TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY, title TEXT, description TEXT, organizer TEXT, faculty TEXT, location TEXT, start_time TEXT, end_time TEXT, registration_url TEXT, poster_url TEXT, status TEXT DEFAULT 'upcoming', created_by INTEGER);
CREATE TABLE IF NOT EXISTS settings(k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE IF NOT EXISTS media_requests(id INTEGER PRIMARY KEY, event_name TEXT, organizer_name TEXT, organizer_phone TEXT, event_date TEXT, location TEXT, coverage_types TEXT, notes TEXT, approval_status TEXT DEFAULT 'pending', assigned_member INTEGER, tracking TEXT, created_at TEXT);
`);
const now = () => new Date().toISOString();
for (const c of ['submitted_by INTEGER', 'office TEXT']) { try { db.exec('ALTER TABLE media_requests ADD COLUMN ' + c); } catch {} }
const FACULTIES = ['عام','كلية الحقوق','كلية الإرشاد النفسي','كلية الهندسة المعلوماتية','كلية الاقتصاد','معهد التصميم الجرافيكي','معهد التغذية العلاجية'];
const CATS = { inquiry: 'استفسار', suggestion: 'اقتراح', complaint: 'شكوى', technical: 'مشكلة تقنية' };
const TSTAT = ['new','in_review','forwarded','resolved','published_faq'];
const COVER = ['تصوير فوتوغرافي','فيديو ريلز','خبر صحفي','تصميم بوستر'];
const ROLES = { super_admin: ['tickets','events','requests','users','stats','coverage'], media_editor: ['tickets','events','stats','coverage'], coordinator: ['requests','events','stats','coverage'], office_media: ['coverage'], office_organization: ['coverage'], office_activities: ['coverage'], office_archive: ['coverage'], office_students: ['coverage'] };
const OFFICE = { office_media: 'مكتب الإعلام', office_organization: 'مكتب التنظيم', office_activities: 'مكتب الأنشطة', office_archive: 'مكتب الأرشيف', office_students: 'مكتب قضايا الطلبة' };

// ---------- auth ----------
const hash = (p, salt = crypto.randomBytes(16).toString('hex')) => salt + ':' + crypto.scryptSync(p, salt, 32).toString('hex');
const verify = (p, h) => { const [s, x] = h.split(':'); const y = hash(p, s).split(':')[1]; return crypto.timingSafeEqual(Buffer.from(x), Buffer.from(y)); };
if (!db.prepare('SELECT 1 FROM users').get()) {
  const pw = process.env.ADMIN_PASSWORD || crypto.randomBytes(6).toString('base64url');
  const ins = db.prepare('INSERT INTO users(full_name,email,role,pass,created_at) VALUES(?,?,?,?,?)');
  ins.run('مدير الهيئة الطلابية', 'admin@zu.local', 'super_admin', hash(pw), now());
  fs.writeFileSync(path.join(DATA, 'admin-initial-password.txt'), `admin@zu.local\n${pw}\n`);
  console.log('Seeded admin admin@zu.local /', pw);
  const d = (days, h) => { const t = new Date(Date.now() + days * 864e5); t.setHours(h, 0, 0, 0); return t.toISOString(); };
  const e = db.prepare('INSERT INTO events(title,description,organizer,faculty,location,start_time,end_time,registration_url,status,created_by) VALUES(?,?,?,?,?,?,?,?,?,1)');
  e.run('يوم المهنة السنوي', 'لقاء الخريجين مع شركات التوظيف وورش كتابة السيرة الذاتية.', 'الهيئة الطلابية', 'عام', 'المدرج الرئيسي', d(2, 10), d(2, 14), '', 'upcoming');
  e.run('ورشة الدعم النفسي الأولي', 'تدريب عملي مع شهادة حضور.', 'نادي الإرشاد', 'كلية الإرشاد النفسي', 'قاعة 204', d(3, 12), d(3, 14), '', 'upcoming');
  e.run('مسابقة البرمجة الجامعية', 'فرق من ثلاثة طلاب، جوائز للفائزين.', 'نادي التقنية', 'كلية الهندسة المعلوماتية', 'مخبر الحاسوب', d(5, 9), d(5, 17), '', 'upcoming');
  e.run('ندوة حقوق الطالب', 'حوار مفتوح مع عميد الكلية برعاية الهيئة الطلابية.', 'كلية الحقوق', 'كلية الحقوق', 'قاعة المؤتمرات', d(9, 11), d(9, 13), '', 'upcoming');
  e.run('معرض المشاريع الطلابية', 'عرض مشاريع التخرج لجميع الكليات.', 'كلية الهندسة المعلوماتية', 'عام', 'الساحة الرئيسية', d(14, 10), d(14, 16), '', 'upcoming');
  const us = db.prepare('INSERT INTO users(full_name,email,role,pass,created_at) VALUES(?,?,?,?,?)');
  us.run('سارة العلي', 'sara@zu.local', 'media_editor', hash(crypto.randomBytes(9).toString('hex')), now());
  us.run('محمد الحلبي', 'mohammad@zu.local', 'coordinator', hash(crypto.randomBytes(9).toString('hex')), now());
  us.run('ليلى درويش', 'layla@zu.local', 'media_editor', hash(crypto.randomBytes(9).toString('hex')), now());
  const mr = db.prepare('INSERT INTO media_requests(event_name,organizer_name,organizer_phone,event_date,location,coverage_types,notes,approval_status,assigned_member,tracking,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)');
  const dd = (days, h) => { const t = new Date(Date.now() + days * 864e5); t.setHours(h, 0, 0, 0); return t.toISOString(); };
  const C = a => JSON.stringify(a);
  mr.run('حفل استقبال الطلاب الجدد', 'الهيئة الطلابية', '0900000001', dd(-12, 11), 'المدرج الرئيسي', C(['تصوير فوتوغرافي','فيديو ريلز','خبر صحفي']), 'تغطية كاملة مع مقابلات سريعة.', 'completed', 2, 'MR-DEMO01', dd(-20, 9));
  mr.run('معرض الخط العربي', 'معهد التصميم الجرافيكي', '0900000002', dd(-7, 10), 'الرواق الغربي', C(['تصوير فوتوغرافي','تصميم بوستر']), '', 'completed', 4, 'MR-DEMO02', dd(-15, 9));
  mr.run('بطولة كرة الطاولة بين الكليات', 'النادي الرياضي', '0900000003', dd(-3, 15), 'الصالة الرياضية', C(['فيديو ريلز','خبر صحفي']), '', 'completed', 2, 'MR-DEMO03', dd(-10, 9));
  mr.run('يوم المهنة السنوي', 'الهيئة الطلابية', '0900000004', dd(2, 10), 'المدرج الرئيسي', C(['تصوير فوتوغرافي','فيديو ريلز','خبر صحفي','تصميم بوستر']), 'يرجى تغطية أجنحة الشركات.', 'assigned', 4, 'MR-DEMO04', dd(-6, 9));
  mr.run('مسابقة البرمجة الجامعية', 'نادي التقنية', '0900000005', dd(5, 9), 'مخبر الحاسوب', C(['فيديو ريلز','خبر صحفي']), '', 'assigned', 2, 'MR-DEMO05', dd(-4, 9));
  mr.run('ندوة حقوق الطالب', 'كلية الحقوق', '0900000006', dd(9, 11), 'قاعة المؤتمرات', C(['تصوير فوتوغرافي','خبر صحفي']), '', 'approved', null, 'MR-DEMO06', dd(-2, 9));
  mr.run('معرض المشاريع الطلابية', 'كلية الهندسة المعلوماتية', '0900000007', dd(14, 10), 'الساحة الرئيسية', C(['تصوير فوتوغرافي','فيديو ريلز']), '', 'pending', null, 'MR-DEMO07', dd(-1, 9));
  mr.run('ورشة الدعم النفسي الأولي', 'نادي الإرشاد', '0900000008', dd(3, 12), 'قاعة 204', C(['خبر صحفي']), '', 'pending', null, 'MR-DEMO08', now());
  const t = db.prepare('INSERT INTO tickets(ticket_number,category,faculty,academic_year,message,status,official_reply,is_public,public_question,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)');
  t.run('ZU-2026-0001-DEMO','inquiry','عام',2,'كيف أحصل على كشف علامات رسمي؟','published_faq','يمكنك طلب كشف العلامات من شؤون الطلبة (الطابق الأول) خلال أوقات الدوام، ويُسلَّم خلال يومي عمل.',1,'كيف أحصل على كشف علامات رسمي؟',now(),now());
  t.run('ZU-2026-0002-DEMO','inquiry','عام',1,'متى تبدأ فترة تسجيل المواد؟','published_faq','يُعلن الموعد في بوابة التسجيل وعلى صفحات الجامعة قبل بداية كل فصل بأسبوعين.',1,'متى تبدأ فترة تسجيل المواد؟',now(),now());
  t.run('ZU-2026-0003-DEMO','suggestion','كلية الهندسة المعلوماتية',3,'نقترح زيادة عدد مقاعد الدراسة في المكتبة وقت الامتحانات.','in_review',null,0,null,now(),now());
}

snapshot();
// ---------- helpers ----------
const rate = new Map();
const limited = (ip, key, max, winMs) => { const k = key + ip, t = Date.now(); const a = (rate.get(k) || []).filter(x => t - x < winMs); a.push(t); rate.set(k, a); return a.length > max; };
const send = (res, code, obj, headers = {}) => { const b = typeof obj === 'string' || Buffer.isBuffer(obj) ? obj : JSON.stringify(obj); res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', ...headers }); res.end(b); };
const readBody = (req, max = 1e6) => new Promise((ok, no) => { const c = []; let n = 0; req.on('data', d => { n += d.length; if (n > max) { no(new Error('big')); req.destroy(); } else c.push(d); }); req.on('end', () => ok(Buffer.concat(c))); });
const json = async req => { try { return JSON.parse((await readBody(req, 2e5)).toString() || '{}'); } catch { return null; } };
const str = (v, n) => String(v ?? '').trim().slice(0, n);
const sess = (req, name) => { const m = new RegExp('(?:^|; )' + name + '=([a-f0-9]+)').exec(req.headers.cookie || ''); if (!m) return null; return db.prepare('SELECT u.id,u.full_name,u.email,u.role FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.sid=?').get(m[1]) || null; };
const isHead = r => /^office_/.test(r || '');
const user = req => { const r = sess(req, 'sid'); return r && !isHead(r.role) ? r : null; };
const headUser = req => { const r = sess(req, 'hsid'); return r && isHead(r.role) ? r : null; };
const can = (u, p) => u && ROLES[u.role]?.includes(p);
const notify = async text => { const tk = process.env.TG_TOKEN, ch = process.env.TG_CHAT; if (!tk || !ch) return; try { await fetch(`${process.env.TG_API || "https://api.telegram.org"}/bot${tk}/sendMessage`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chat_id: ch, text }) }); } catch {} };
const ip = req => (req.headers['cf-connecting-ip'] || req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').toString().split(',')[0].trim();
const icsDate = s => new Date(s).toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
const icsEsc = s => String(s || '').replace(/[\\;,]/g, m => '\\' + m).replace(/\n/g, '\\n');
const mime = { '.ttf': 'font/ttf', '.woff2': 'font/woff2', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
const publicTicket = t => ({ ticket_number: t.ticket_number, category: t.category, faculty: t.faculty, status: t.status, official_reply: t.status === 'new' || t.status === 'in_review' || t.status === 'forwarded' ? (t.official_reply || null) : t.official_reply, created_at: t.created_at, updated_at: t.updated_at });

// ---------- api ----------
async function api(req, res, url) {
  const p = url.pathname, m = req.method, u = user(req), hu = headUser(req), I = ip(req);
  const need = perm => { if (!can(u, perm)) { send(res, u ? 403 : 401, { error: u ? 'ليس لديك صلاحية' : 'يلزم تسجيل الدخول' }); return false; } return true; };
  const cu = u || hu;
  const needCov = () => { if (!can(cu, 'coverage')) { send(res, 401, { error: 'يلزم تسجيل الدخول' }); return false; } return true; };

  const logo = () => db.prepare("SELECT v FROM settings WHERE k='logo'").get()?.v || null;
  if (p === '/api/meta') return send(res, 200, { faculties: FACULTIES, categories: CATS, coverage: COVER, me: u, head: hu, telegram: !!process.env.TG_TOKEN, logo: logo(), persistent: !!(SB && SBK), demo: process.env.DEMO !== '0' });
  if (p === '/api/health') return send(res, 200, { persistent: !!(SB && SBK), snapshot: snapState });
  if (p === '/api/pulse') {
    const c = q => db.prepare(q).get().c;
    return send(res, 200, { tickets: c('SELECT COUNT(*) c FROM tickets'), answered: c("SELECT COUNT(*) c FROM tickets WHERE status IN ('resolved','published_faq')"), faq: c("SELECT COUNT(*) c FROM tickets WHERE status='published_faq'"), events: c("SELECT COUNT(*) c FROM events WHERE status!='cancelled' AND end_time>=?".replace('?', "'" + now() + "'")), covered: c("SELECT COUNT(*) c FROM media_requests WHERE approval_status='completed'") });
  }
  if (p === '/api/login' && m === 'POST') {
    if (limited(I, 'login', 8, 600000)) return send(res, 429, { error: 'محاولات كثيرة، حاول لاحقاً' });
    const b = await json(req); const r = b && db.prepare('SELECT * FROM users WHERE email=?').get(str(b.email, 100).toLowerCase());
    if (!r || isHead(r.role) || !verify(String(b.password || ''), r.pass)) return send(res, 401, { error: 'بيانات الدخول غير صحيحة' });
    const sid = crypto.randomBytes(24).toString('hex'); db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(sid, r.id, now());
    return send(res, 200, { ok: true }, { 'set-cookie': `sid=${sid}; HttpOnly; Path=/; SameSite=Lax; Max-Age=1209600${process.env.SECURE ? '; Secure' : ''}` });
  }
  if (p === '/api/heads/login' && m === 'POST') {
    if (limited(I, 'hlogin', 8, 600000)) return send(res, 429, { error: 'محاولات كثيرة، حاول لاحقاً' });
    const b = await json(req); const r = b && db.prepare('SELECT * FROM users WHERE email=?').get(str(b.email, 100).toLowerCase());
    if (!r || !isHead(r.role) || !verify(String(b.password || ''), r.pass)) return send(res, 401, { error: 'بيانات الدخول غير صحيحة' });
    const sid = crypto.randomBytes(24).toString('hex'); db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(sid, r.id, now());
    return send(res, 200, { ok: true }, { 'set-cookie': `hsid=${sid}; HttpOnly; Path=/; SameSite=Lax; Max-Age=1209600${process.env.SECURE ? '; Secure' : ''}` });
  }
  if (p === '/api/heads/logout' && m === 'POST') { const mm = /(?:^|; )hsid=([a-f0-9]+)/.exec(req.headers.cookie || ''); if (mm) db.prepare('DELETE FROM sessions WHERE sid=?').run(mm[1]); return send(res, 200, { ok: true }, { 'set-cookie': 'hsid=; Path=/; Max-Age=0' }); }
  if (p === '/api/heads/password' && m === 'POST') { if (!hu) return send(res, 401, {}); const b = await json(req); if (!b || String(b.password || '').length < 8) return send(res, 400, { error: 'كلمة المرور 8 أحرف على الأقل' }); db.prepare('UPDATE users SET pass=? WHERE id=?').run(hash(String(b.password)), hu.id); return send(res, 200, { ok: true }); }
  if (p === '/api/logout' && m === 'POST') { const mm = /sid=([a-f0-9]+)/.exec(req.headers.cookie || ''); if (mm) db.prepare('DELETE FROM sessions WHERE sid=?').run(mm[1]); return send(res, 200, { ok: true }, { 'set-cookie': 'sid=; Path=/; Max-Age=0' }); }
  if (p === '/api/password' && m === 'POST') { if (!u) return send(res, 401, {}); const b = await json(req); if (!b || String(b.password || '').length < 8) return send(res, 400, { error: 'كلمة المرور 8 أحرف على الأقل' }); db.prepare('UPDATE users SET pass=? WHERE id=?').run(hash(String(b.password)), u.id); return send(res, 200, { ok: true }); }

  // public: tickets
  if (p === '/api/tickets' && m === 'POST') {
    if (limited(I, 'tk', 5, 600000)) return send(res, 429, { error: 'أرسلت رسائل كثيرة، حاول بعد قليل' });
    const b = await json(req); if (!b || b.website) return send(res, 400, { error: 'طلب غير صالح' });
    const message = str(b.message, 3000); if (message.length < 10) return send(res, 400, { error: 'اكتب رسالة لا تقل عن 10 أحرف' });
    const category = CATS[b.category] ? b.category : 'inquiry'; const faculty = FACULTIES.includes(b.faculty) ? b.faculty : 'عام';
    const anon = b.is_anonymous === false ? 0 : 1; const contact = anon ? null : str(b.contact_info, 120) || null;
    const n = db.prepare('SELECT COUNT(*) c FROM tickets').get().c + 1;
    const num = `ZU-${new Date().getFullYear()}-${String(n).padStart(4, '0')}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    db.prepare('INSERT INTO tickets(ticket_number,category,faculty,academic_year,message,is_anonymous,contact_info,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)').run(num, category, faculty, Math.min(7, Math.max(1, +b.academic_year || 1)), message, anon, contact, now(), now());
    if (!(await flush())) { db.prepare('DELETE FROM tickets WHERE ticket_number=?').run(num); return send(res, 503, { error: 'تعذر حفظ رسالتك الآن ولم تُسجَّل. حاول بعد قليل.' }); }
    notify(`تذكرة جديدة ${num}\nالنوع: ${CATS[category]}`);
    return send(res, 200, { ticket_number: num });
  }
  if (p === '/api/track' && m === 'GET') {
    if (limited(I, 'trk', 30, 600000)) return send(res, 429, { error: 'محاولات كثيرة' });
    const t = db.prepare('SELECT * FROM tickets WHERE ticket_number=?').get(str(url.searchParams.get('n'), 40).toUpperCase());
    return t ? send(res, 200, publicTicket(t)) : send(res, 404, { error: 'لا توجد تذكرة بهذا الرقم' });
  }
  if (p === '/api/faq') { const q = '%' + str(url.searchParams.get('q'), 60) + '%'; return send(res, 200, db.prepare("SELECT ticket_number,category,faculty,public_question,message,official_reply,updated_at FROM tickets WHERE is_public=1 AND (public_question LIKE ? OR official_reply LIKE ? OR message LIKE ?) ORDER BY updated_at DESC LIMIT 100").all(q, q, q).map(r => ({ id: r.ticket_number, category: r.category, faculty: r.faculty, question: r.public_question || r.message, answer: r.official_reply, updated_at: r.updated_at }))); }

  // public: events
  if (p === '/api/events' && m === 'GET') return send(res, 200, db.prepare("SELECT id,title,description,organizer,faculty,location,start_time,end_time,registration_url,poster_url,status FROM events WHERE status!='cancelled' OR 1 ORDER BY start_time").all());
  let mm;
  if ((mm = /^\/api\/events\/(\d+)\.ics$/.exec(p))) {
    const e = db.prepare('SELECT * FROM events WHERE id=?').get(+mm[1]); if (!e) return send(res, 404, 'not found');
    const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//ZU Portal//AR', 'CALSCALE:GREGORIAN', 'BEGIN:VEVENT', `UID:zu-event-${e.id}@zu-portal`, `DTSTAMP:${icsDate(now())}`, `DTSTART:${icsDate(e.start_time)}`, `DTEND:${icsDate(e.end_time || e.start_time)}`, `SUMMARY:${icsEsc(e.title)}`, `DESCRIPTION:${icsEsc(e.description)}`, `LOCATION:${icsEsc(e.location)}`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
    return send(res, 200, ics, { 'content-type': 'text/calendar; charset=utf-8', 'content-disposition': `attachment; filename="event-${e.id}.ics"` });
  }
  if (p === '/api/qr') { const d = str(url.searchParams.get('d'), 300); const q = qrcode(0, 'M'); q.addData(d); q.make(); return send(res, 200, q.createSvgTag({ cellSize: 8, margin: 2, scalable: true }), { 'content-type': 'image/svg+xml' }); }

  // public: media request
  if (p === '/api/requests' && m === 'POST') {
    if (!needCov()) return;
    if (limited(I, 'rq', 5, 600000)) return send(res, 429, { error: 'طلبات كثيرة، حاول بعد قليل' });
    const b = await json(req); if (!b || b.website) return send(res, 400, { error: 'طلب غير صالح' });
    const d = new Date(b.event_date); if (isNaN(d)) return send(res, 400, { error: 'حدد تاريخ الفعالية ووقتها' });
    const hours = (d - Date.now()) / 36e5; if (hours < 72) return send(res, 400, { error: `يجب تقديم الطلب قبل موعد الفعالية بـ 72 ساعة على الأقل (المتبقي ${Math.max(0, Math.floor(hours))} ساعة)` });
    const name = str(b.event_name, 150), org = str(b.organizer_name, 100), ph = str(b.organizer_phone, 30);
    if (name.length < 3 || org.length < 2 || ph.replace(/\D/g, '').length < 7) return send(res, 400, { error: 'أكمل اسم الفعالية والجهة المنظمة ورقم الهاتف' });
    const cov = (Array.isArray(b.coverage_types) ? b.coverage_types : []).filter(x => COVER.includes(x)); if (!cov.length) return send(res, 400, { error: 'اختر نوع تغطية واحداً على الأقل' });
    const tr = 'MR-' + crypto.randomBytes(3).toString('hex').toUpperCase();
    db.prepare('INSERT INTO media_requests(event_name,organizer_name,organizer_phone,event_date,location,coverage_types,notes,tracking,created_at,submitted_by,office) VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(name, org, ph, d.toISOString(), str(b.location, 150), JSON.stringify(cov), str(b.notes, 1000), tr, now(), cu.id, OFFICE[cu.role] || null);
    if (!(await flush())) { db.prepare('DELETE FROM media_requests WHERE tracking=?').run(tr); return send(res, 503, { error: 'تعذر حفظ طلبك الآن ولم يُسجَّل. حاول بعد قليل.' }); }
    notify(`طلب تغطية جديد ${tr}`);
    return send(res, 200, { tracking: tr });
  }
  if (p === '/api/coverage') {
    if (!needCov()) return;
    const rows = db.prepare("SELECT r.event_name,r.organizer_name,r.event_date,r.location,r.coverage_types,r.approval_status,r.created_at,u.full_name an FROM media_requests r LEFT JOIN users u ON u.id=r.assigned_member ORDER BY r.event_date DESC").all();
    const items = rows.filter(r => r.approval_status !== 'pending').map(r => ({ event_name: r.event_name, organizer: r.organizer_name, event_date: r.event_date, location: r.location, types: JSON.parse(r.coverage_types), status: r.approval_status, member: r.an ? r.an.split(' ')[0] : null }));
    const t = db.prepare('SELECT COUNT(*) c FROM users WHERE role!=?').get('x').c;
    return send(res, 200, { items, stats: { total: rows.length, completed: rows.filter(r => r.approval_status === 'completed').length, upcoming: items.filter(r => r.status !== 'completed').length, pending: rows.length - items.length, team: t } });
  }
  if (p === '/api/requests/mine') { if (!needCov()) return; return send(res, 200, db.prepare('SELECT event_name,approval_status,event_date,tracking,office,created_at FROM media_requests WHERE submitted_by=? ORDER BY created_at DESC').all(cu.id)); }
  if (p === '/api/requests/track') { if (!needCov()) return; if (limited(I, 'rtrk', 30, 600000)) return send(res, 429, {}); const r = db.prepare('SELECT event_name,approval_status,event_date,tracking FROM media_requests WHERE tracking=? AND (submitted_by=? OR ?)').get(str(url.searchParams.get('n'), 20).toUpperCase(), cu.id, can(cu, 'requests') ? 1 : 0); return r ? send(res, 200, r) : send(res, 404, { error: 'لا يوجد طلب بهذا الرقم' }); }

  // ---------- admin ----------
  if (p.startsWith('/api/admin/')) {
    const a = p.slice(11);
    if (a === 'tickets' && m === 'GET') { if (!need('tickets')) return; return send(res, 200, db.prepare('SELECT * FROM tickets ORDER BY created_at DESC').all()); }
    if ((mm = /^tickets\/(\d+)$/.exec(a)) && m === 'DELETE') { if (!need('users')) return; db.prepare('DELETE FROM tickets WHERE id=?').run(+mm[1]); await flush(); return send(res, 200, { ok: true }); }
    if ((mm = /^tickets\/(\d+)$/.exec(a)) && m === 'PATCH') {
      if (!need('tickets')) return; const b = await json(req); if (!b) return send(res, 400, {}); const t = db.prepare('SELECT * FROM tickets WHERE id=?').get(+mm[1]); if (!t) return send(res, 404, {});
      const status = TSTAT.includes(b.status) ? b.status : t.status; const reply = b.official_reply !== undefined ? str(b.official_reply, 3000) : t.official_reply;
      let pub = b.is_public !== undefined ? (b.is_public ? 1 : 0) : t.is_public; if (pub && !reply) return send(res, 400, { error: 'اكتب رد الهيئة قبل النشر في الصفحة العامة' });
      const pq = b.public_question !== undefined ? str(b.public_question, 500) : t.public_question;
      db.prepare('UPDATE tickets SET status=?,official_reply=?,is_public=?,public_question=?,updated_at=? WHERE id=?').run(pub && status === 'resolved' ? 'published_faq' : status, reply, pub, pq, now(), t.id); return send(res, 200, { ok: true });
    }
    if (a === 'events' && m === 'POST' || (mm = /^events\/(\d+)$/.exec(a)) && (m === 'PUT' || m === 'DELETE')) {
      if (!need('events')) return;
      if (m === 'DELETE') { db.prepare('DELETE FROM events WHERE id=?').run(+mm[1]); return send(res, 200, { ok: true }); }
      const b = await json(req); if (!b) return send(res, 400, {}); const s = new Date(b.start_time), e = new Date(b.end_time || b.start_time);
      if (str(b.title, 150).length < 3 || isNaN(s)) return send(res, 400, { error: 'العنوان والموعد مطلوبان' }); if (e < s) return send(res, 400, { error: 'وقت النهاية قبل البداية' });
      const vals = [str(b.title, 150), str(b.description, 1500), str(b.organizer, 100), FACULTIES.includes(b.faculty) ? b.faculty : 'عام', str(b.location, 120), s.toISOString(), e.toISOString(), str(b.registration_url, 300), str(b.poster_url, 200), ['upcoming', 'ongoing', 'completed', 'cancelled'].includes(b.status) ? b.status : 'upcoming'];
      if (m === 'POST') { const r = db.prepare('INSERT INTO events(title,description,organizer,faculty,location,start_time,end_time,registration_url,poster_url,status,created_by) VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(...vals, u.id); return send(res, 200, { id: Number(r.lastInsertRowid) }); }
      db.prepare('UPDATE events SET title=?,description=?,organizer=?,faculty=?,location=?,start_time=?,end_time=?,registration_url=?,poster_url=?,status=? WHERE id=?').run(...vals, +mm[1]); return send(res, 200, { ok: true });
    }
    if (a === 'logo' && m === 'POST') {
      if (!need('users')) return; const ct = (req.headers['content-type'] || '').split(';')[0]; const ext = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' }[ct]; if (!ext) return send(res, 400, { error: 'صور PNG أو JPG أو WebP فقط' });
      const buf = await readBody(req, 2e6).catch(() => null); if (!buf) return send(res, 413, { error: 'الشعار أكبر من 2MB' });
      const old = logo(); if (old) fs.rmSync(path.join(DATA, old), { force: true });
      const f = '/uploads/logo-' + Date.now() + ext; fs.writeFileSync(path.join(DATA, f), buf);
      db.prepare("INSERT INTO settings(k,v) VALUES('logo',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").run(f); return send(res, 200, { logo: f });
    }
    if (a === 'logo' && m === 'DELETE') { if (!need('users')) return; const old = logo(); if (old) fs.rmSync(path.join(DATA, old), { force: true }); db.prepare("DELETE FROM settings WHERE k='logo'").run(); return send(res, 200, { ok: true }); }
    if (a === 'upload' && m === 'POST') {
      if (!need('events')) return; const ct = req.headers['content-type'] || ''; const ext = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' }[ct]; if (!ext) return send(res, 400, { error: 'صور JPG أو PNG أو WebP فقط' });
      const buf = await readBody(req, 4e6).catch(() => null); if (!buf) return send(res, 413, { error: 'الصورة أكبر من 4MB' });
      const f = crypto.randomBytes(8).toString('hex') + ext; fs.writeFileSync(path.join(DATA, 'uploads', f), buf); return send(res, 200, { url: '/uploads/' + f });
    }
    if (a === 'requests' && m === 'GET') { if (!need('requests')) return; return send(res, 200, db.prepare('SELECT r.*, u.full_name assigned_name, s.full_name submitted_name FROM media_requests r LEFT JOIN users u ON u.id=r.assigned_member LEFT JOIN users s ON s.id=r.submitted_by ORDER BY r.created_at DESC').all().map(r => ({ ...r, coverage_types: JSON.parse(r.coverage_types) }))); }
    if ((mm = /^requests\/(\d+)$/.exec(a)) && m === 'PATCH') {
      if (!need('requests')) return; const b = await json(req); if (!b) return send(res, 400, {}); const r = db.prepare('SELECT * FROM media_requests WHERE id=?').get(+mm[1]); if (!r) return send(res, 404, {});
      let st = ['pending', 'approved', 'assigned', 'completed'].includes(b.approval_status) ? b.approval_status : r.approval_status; let as = b.assigned_member === undefined ? r.assigned_member : (b.assigned_member ? +b.assigned_member : null);
      if (as && !db.prepare('SELECT 1 FROM users WHERE id=?').get(as)) return send(res, 400, { error: 'عضو غير موجود' }); if (as && st === 'approved') st = 'assigned'; if (!as && st === 'assigned') st = 'approved';
      db.prepare('UPDATE media_requests SET approval_status=?,assigned_member=? WHERE id=?').run(st, as, r.id); return send(res, 200, { ok: true });
    }
    if (a === 'team' && m === 'GET') { if (!need('requests')) return; return send(res, 200, db.prepare('SELECT id,full_name,role FROM users').all()); }
    if (a === 'tg-chats' && m === 'GET') { if (!need('users')) return; const tk = process.env.TG_TOKEN; if (!tk) return send(res, 200, { chats: [] }); try { const r = await (await fetch(`${process.env.TG_API || 'https://api.telegram.org'}/bot${tk}/getUpdates`)).json(); const me = await (await fetch(`${process.env.TG_API || 'https://api.telegram.org'}/bot${tk}/getMe`)).json(); const wh = (await (await fetch(`${process.env.TG_API || 'https://api.telegram.org'}/bot${tk}/getWebhookInfo`)).json()).result || {}; const seen = new Map(); for (const x of r.result || []) { const c = (x.message || x.my_chat_member || {}).chat; if (c) seen.set(c.id, { id: c.id, type: c.type, name: c.first_name || c.title || '' }); } return send(res, 200, { chats: [...seen.values()], webhook: { set: !!wh.url, pending: wh.pending_update_count, err: wh.last_error_message || null }, bot: me.result && me.result.username, ok: r.ok, description: r.description || null, updates: (r.result || []).length }); } catch (e) { return send(res, 200, { chats: [], error: String(e && e.message || e).slice(0, 100) }); } }
    if (a === 'users' && m === 'GET') { if (!need('users')) return; return send(res, 200, db.prepare('SELECT id,full_name,email,role,created_at FROM users').all()); }
    if (a === 'users' && m === 'POST') { if (!need('users')) return; const b = await json(req); if (!b || !ROLES[b.role] || String(b.password || '').length < 8 || !/^\S+@\S+$/.test(b.email || '')) return send(res, 400, { error: 'تحقق من الاسم والبريد والدور وكلمة مرور 8 أحرف' }); try { db.prepare('INSERT INTO users(full_name,email,role,pass,created_at) VALUES(?,?,?,?,?)').run(str(b.full_name, 80), str(b.email, 100).toLowerCase(), b.role, hash(String(b.password)), now()); } catch { return send(res, 400, { error: 'البريد مستخدم' }); } return send(res, 200, { ok: true }); }
    if ((mm = /^users\/(\d+)$/.exec(a)) && m === 'DELETE') { if (!need('users')) return; if (+mm[1] === u.id) return send(res, 400, { error: 'لا يمكنك حذف نفسك' }); db.prepare('DELETE FROM users WHERE id=?').run(+mm[1]); db.prepare('DELETE FROM sessions WHERE user_id=?').run(+mm[1]); return send(res, 200, { ok: true }); }
    if (a === 'stats') {
      if (!need('stats')) return; const month = url.searchParams.get('month') || now().slice(0, 7); const like = month + '%';
      const q = (s, ...x) => db.prepare(s).all(...x);
      return send(res, 200, { month,
        tickets_total: q('SELECT COUNT(*) c FROM tickets WHERE created_at LIKE ?', like)[0].c,
        tickets_handled: q("SELECT COUNT(*) c FROM tickets WHERE created_at LIKE ? AND status IN ('forwarded','resolved','published_faq')", like)[0].c,
        by_status: q('SELECT status k, COUNT(*) c FROM tickets WHERE created_at LIKE ? GROUP BY status', like),
        by_category: q('SELECT category k, COUNT(*) c FROM tickets WHERE created_at LIKE ? GROUP BY category', like),
        by_faculty: q('SELECT faculty k, COUNT(*) c FROM tickets WHERE created_at LIKE ? GROUP BY faculty ORDER BY c DESC', like),
        events_month: q('SELECT COUNT(*) c FROM events WHERE start_time LIKE ?', like)[0].c,
        requests_by_status: q('SELECT approval_status k, COUNT(*) c FROM media_requests WHERE created_at LIKE ? GROUP BY approval_status', like),
        covered: q("SELECT COUNT(*) c FROM media_requests WHERE event_date LIKE ? AND approval_status='completed'", like)[0].c,
        months: q('SELECT DISTINCT substr(created_at,1,7) m FROM tickets UNION SELECT DISTINCT substr(created_at,1,7) FROM media_requests ORDER BY 1 DESC') });
    }
    return send(res, 404, { error: 'غير موجود' });
  }
  return send(res, 404, { error: 'غير موجود' });
}

http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    if (req.method !== 'GET' && req.method !== 'HEAD') res.on('finish', snapshot);
    res.setHeader('x-content-type-options', 'nosniff'); res.setHeader('referrer-policy', 'same-origin');
    if (url.pathname.startsWith('/api/')) {
      if (req.method !== 'GET' && req.method !== 'HEAD' && !/^application\/json|^image\//.test(req.headers['content-type'] || '') && req.method !== 'DELETE') { /* allow */ }
      return await api(req, res, url);
    }
    if (url.pathname === '/manifest.json') {
      const lg = db.prepare("SELECT v FROM settings WHERE k='logo'").get()?.v; const ty = lg ? { '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp' }[path.extname(lg)] : null;
      const man = JSON.parse(fs.readFileSync(path.join(PUB, 'manifest.json'), 'utf8')); if (lg) man.icons = [{ src: lg, sizes: '192x192', type: ty }, { src: lg, sizes: '512x512', type: ty }, { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' }];
      res.writeHead(200, { 'content-type': 'application/manifest+json', 'cache-control': 'no-cache' }); return res.end(JSON.stringify(man));
    }
    let f = url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname);
    let base = PUB; if (f.startsWith('/uploads/')) { base = path.join(DATA); }
    const full = path.normalize(path.join(base, f));
    if (!full.startsWith(base) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) { const idx = fs.readFileSync(path.join(PUB, 'index.html')); res.writeHead(200, { 'content-type': mime['.html'] }); return res.end(idx); }
    res.writeHead(200, { 'content-type': mime[path.extname(full)] || 'application/octet-stream', 'cache-control': f === '/sw.js' ? 'no-cache' : 'public, max-age=300' });
    fs.createReadStream(full).pipe(res);
  } catch (e) { console.error(e); if (!res.headersSent) send(res, 500, { error: 'خطأ في الخادم' }); }
}).listen(PORT, () => console.log('ZU portal on', PORT));
