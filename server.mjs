import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import qrcode from 'qrcode-generator';
import { analyze, draftReply, cluster, narrative, tokens, DEFAULT_KW } from './smart.mjs';
import { buildReport } from './report.mjs';
import { makeWork, MOD, ROLES as ORL } from './work.mjs';
import { makeGallery } from './gallery.mjs';
import { anonymize, retrieve, screen, studentChat, officeAssist, draftWithModel, reportText, workSummary, aiOn, cfg, quota } from './ai.mjs';

const PORT = +process.env.PORT || 3000;
const DATA = process.env.DATA_DIR || path.resolve('data');
const PUB = path.resolve('public');
fs.mkdirSync(path.join(DATA, 'uploads'), { recursive: true });
const SB = process.env.SUPABASE_URL, SBK = process.env.SUPABASE_KEY;
// staging only ever uses snapshot row 2; row 1 is the live portal's and is never read or written here
const SNAP = 2;
const sbh = { apikey: SBK, ...(SBK && !SBK.startsWith('sb_') ? { authorization: 'Bearer ' + SBK } : {}), 'content-type': 'application/json' };
if (SB && SBK && !fs.existsSync(path.join(DATA, 'zu.db'))) {
  try {
    const r = await fetch(SB + '/rest/v1/zu_snapshot?id=eq.' + SNAP + '&select=data', { headers: sbh });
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
  const r = await fetch(SB + '/rest/v1/zu_snapshot', { method: 'POST', headers: { ...sbh, prefer: 'resolution=merge-duplicates' }, body: JSON.stringify({ id: SNAP, data, updated_at: new Date().toISOString() }), signal: AbortSignal.timeout(+process.env.SNAP_TIMEOUT_MS || 8000) });
  if (!r.ok) throw new Error('status ' + r.status);
  snapState = { ok: true, at: new Date().toISOString(), err: null, dirty: false }; return true;
} catch (e) { snapState = { ...snapState, ok: false, err: e.message, dirty: true }; console.log('snapshot failed', e.message); return false; } };
const flush = () => (snapQ = snapQ.then(doSnap));
const snapshot = () => { if (!SB || !SBK) return; snapState.dirty = true; clearTimeout(snapT); snapT = setTimeout(async () => { if (!(await flush())) { snapT = setTimeout(function retry() { flush().then(ok => { if (!ok) snapT = setTimeout(retry, 20000); }); }, 20000); } }, 3000); };
db.exec(`
PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, full_name TEXT, email TEXT UNIQUE, role TEXT, pass TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS sessions(sid TEXT PRIMARY KEY, user_id INTEGER, created_at TEXT);
CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE IF NOT EXISTS tickets(id INTEGER PRIMARY KEY, ticket_number TEXT UNIQUE, category TEXT, faculty TEXT, academic_year INTEGER, message TEXT, is_anonymous INTEGER DEFAULT 1, contact_info TEXT, status TEXT DEFAULT 'new', official_reply TEXT, is_public INTEGER DEFAULT 0, public_question TEXT, created_at TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY, title TEXT, description TEXT, organizer TEXT, faculty TEXT, location TEXT, start_time TEXT, end_time TEXT, registration_url TEXT, poster_url TEXT, status TEXT DEFAULT 'upcoming', created_by INTEGER);
CREATE TABLE IF NOT EXISTS settings(k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE IF NOT EXISTS media_requests(id INTEGER PRIMARY KEY, event_name TEXT, organizer_name TEXT, organizer_phone TEXT, event_date TEXT, location TEXT, coverage_types TEXT, notes TEXT, approval_status TEXT DEFAULT 'pending', assigned_member INTEGER, tracking TEXT, created_at TEXT);
`);
const now = () => new Date().toISOString();
for (const c of ['submitted_by INTEGER', 'office TEXT']) { try { db.exec('ALTER TABLE media_requests ADD COLUMN ' + c); } catch {} }
db.exec('CREATE TABLE IF NOT EXISTS offices(id INTEGER PRIMARY KEY, key TEXT, name TEXT, icon TEXT, keywords TEXT, active INTEGER DEFAULT 1, created_at TEXT)');
for (const c of ['office_id INTEGER', 'priority TEXT', 'summary TEXT', 'kw TEXT', 'sentiment TEXT', 'notified INTEGER DEFAULT 0']) { try { db.exec('ALTER TABLE tickets ADD COLUMN ' + c); } catch {} }
try { db.exec('ALTER TABLE users ADD COLUMN office_id INTEGER'); } catch {}
try { db.exec('ALTER TABLE users ADD COLUMN member_id INTEGER'); } catch {}
const FACULTIES = ['عام','كلية الحقوق','كلية الإرشاد النفسي','كلية الهندسة المعلوماتية','كلية الاقتصاد','معهد التصميم الجرافيكي','معهد التغذية العلاجية'];
const CATS = { inquiry: 'استفسار', suggestion: 'اقتراح', complaint: 'شكوى', technical: 'مشكلة تقنية' };
const TSTAT = ['new','in_review','forwarded','resolved','published_faq'];
const COVER = ['تصوير فوتوغرافي','فيديو ريلز','خبر صحفي','تصميم بوستر'];
const ROLES = { office_head: ['coverage'], super_admin: ['tickets','events','requests','users','stats','coverage','insights','offices'], media_editor: ['tickets','events','stats','coverage','insights'], coordinator: ['requests','events','stats','coverage'], office_media: ['coverage'], office_organization: ['coverage'], office_activities: ['coverage'], office_archive: ['coverage'], office_students: ['coverage'] };
const OFFICE = { office_media: 'مكتب الإعلام', office_organization: 'مكتب التنظيم', office_activities: 'مكتب الأنشطة', office_archive: 'مكتب الأرشيف', office_students: 'مكتب قضايا الطلبة' };

const ICONS = { office_media: 'film', office_organization: 'cal', office_activities: 'star', office_archive: 'news', office_students: 'user' };
if (!db.prepare('SELECT 1 FROM offices').get()) { const io = db.prepare('INSERT INTO offices(key,name,icon,keywords,created_at) VALUES(?,?,?,?,?)'); for (const [k, n] of Object.entries(OFFICE)) io.run(k, n, ICONS[k], DEFAULT_KW[k] || '', new Date().toISOString()); }
db.exec("UPDATE offices SET icon=CASE key WHEN 'office_media' THEN 'film' WHEN 'office_organization' THEN 'cal' WHEN 'office_activities' THEN 'star' WHEN 'office_archive' THEN 'news' WHEN 'office_students' THEN 'user' ELSE icon END WHERE icon NOT IN ('film','cal','star','news','user','pin','chat','cam','brush','shield','clock')");
db.prepare("UPDATE users SET office_id=(SELECT id FROM offices WHERE key=users.role) WHERE office_id IS NULL AND role LIKE 'office\\_%' ESCAPE '\\'").run();
const officesAll = () => db.prepare('SELECT * FROM offices WHERE active=1 ORDER BY id').all();
const officeNameOf = u => { const o = u && db.prepare('SELECT o.name FROM offices o WHERE o.id=(SELECT office_id FROM users WHERE id=?) OR o.key=?').get(u.id, u.role); return (o && o.name) || OFFICE[u && u.role] || null; };
const tagTicket = num => { const t = db.prepare('SELECT * FROM tickets WHERE ticket_number=?').get(num); if (!t) return; const a = analyze(t.message, officesAll(), t.faculty); db.prepare('UPDATE tickets SET office_id=?,priority=?,summary=?,kw=?,sentiment=?,category=? WHERE id=?').run(a.office_id, a.priority, a.summary, a.kw, a.sentiment, t.category, t.id); };
for (const t of db.prepare('SELECT ticket_number FROM tickets WHERE priority IS NULL').all()) tagTicket(t.ticket_number);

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

const seededOnce = () => (db.prepare("SELECT v FROM meta WHERE k='seeded'").get() || {}).v === '1';
if (process.env.STAGING_SEED && !seededOnce()) {
  const markSeeded = () => db.prepare("INSERT OR REPLACE INTO meta(k,v) VALUES('seeded','1')").run();
  if (db.prepare('SELECT COUNT(*) c FROM tickets').get().c >= 10) { markSeeded(); }
  else {
  const D = [
   ['complaint','كلية الحقوق',2,'الدكتور يتأخر عن المحاضرة نصف ساعة كل أسبوع وهذا يضيع وقتنا، نرجو معالجة الموضوع.',20,'resolved'],
   ['complaint','كلية الحقوق',2,'محاضرة القانون المدني تبدأ متأخرة دائماً والدكتور يتأخر كثيراً، مشكلة تتكرر كل أسبوع.',18,'in_review'],
   ['complaint','كلية الاقتصاد',3,'عاجل: علامة الامتحان النهائي فيها خطأ واضح ونحتاج تظلم قبل غد.',4,'new'],
   ['complaint','كلية الاقتصاد',3,'أريد تقديم تظلم على علامة مادة المحاسبة، أعتقد أن هناك خطأ في تصحيح الامتحان.',3,'new'],
   ['inquiry','عام',1,'كيف أحصل على كشف علامات رسمي وكم يستغرق الأمر؟',25,'resolved'],
   ['inquiry','عام',1,'وين بقدر استلم كشف العلامات الرسمي ومتى؟',9,'forwarded'],
   ['technical','كلية الهندسة المعلوماتية',2,'موقع التسجيل لا يفتح من الموبايل ويعطي خطأ عند تسجيل الدخول.',6,'in_review'],
   ['technical','كلية الهندسة المعلوماتية',4,'الواي فاي في المخبر ضعيف جداً ولا يمكن فتح النظام أثناء الدرس.',12,'new'],
   ['suggestion','كلية الهندسة المعلوماتية',3,'نقترح تنظيم مسابقة برمجة بين الكليات وورشة تحضيرية قبلها.',14,'resolved'],
   ['suggestion','معهد التصميم الجرافيكي',2,'اقتراح: نادي للتصوير ورحلة تصوير شهرية للطلاب.',10,'forwarded'],
   ['complaint','عام',2,'الرسوم المطلوبة هذا الفصل أعلى من المعلن وطلبوا مني دفع قسط إضافي بلا توضيح.',7,'in_review'],
   ['inquiry','عام',1,'هل يمكن تقسيط الرسوم؟ وما شروط المنحة الدراسية؟',5,'new'],
   ['suggestion','كلية الاقتصاد',1,'ياريت يتم نشر جدول الامتحانات على صفحة الهيئة بوستر واضح.',16,'resolved'],
   ['complaint','عام',3,'القاعة 204 مزدحمة جداً وحجز القاعات غير منظم وبعض المحاضرات بلا مقاعد.',8,'new'],
   ['inquiry','كلية الإرشاد النفسي',2,'متى موعد ورشة الدعم النفسي القادمة وكيف أسجل حضوري؟',2,'new'],
   ['complaint','عام',4,'تعرضت لموقف تحرش لفظي من زميل في ممر الكلية، أحتاج مساعدة عاجلة.',1,'new'],
   ['suggestion','عام',2,'نتمنى إضافة وثيقة شرح لخطوات تقديم شهادة التخرج في الأرشيف.',11,'forwarded'],
   ['inquiry','كلية الحقوق',3,'كيف أطلب شهادة قيد وأين أسلم الأوراق في الأرشيف؟',13,'resolved']
  ];
  const ins = db.prepare('INSERT INTO tickets(ticket_number,category,faculty,academic_year,message,status,official_reply,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)');
  D.forEach((x, i) => { const c = new Date(Date.now() - x[4] * 864e5).toISOString(), done = x[5] === 'resolved' || x[5] === 'forwarded'; const up = new Date(Date.now() - (x[4] - 1 - (i % 3)) * 864e5).toISOString();
    ins.run(`ZU-2026-S${String(i + 1).padStart(3, '0')}-DEMO`, x[0], x[1], x[2], x[3], x[5], done ? 'تم استلام رسالتك وجرت معالجتها.' : null, c, done ? up : c); });
  for (const t of db.prepare('SELECT ticket_number FROM tickets WHERE priority IS NULL').all()) tagTicket(t.ticket_number);
  markSeeded();
  }
}
snapshot();
const norm2 = s => String(s).replace(/[\u064B-\u065F]/g, '').replace(/[إأآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/[،,]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300);
const CAT_PL = { inquiry: 'استفسارات', suggestion: 'اقتراحات', complaint: 'شكاوى', technical: 'مشاكل تقنية' };
const PRI = { high: 'عاجل', medium: 'متوسط', low: 'عادي' };
const STAT_AR = { new: 'جديدة', in_review: 'قيد المراجعة', forwarded: 'محوّلة', resolved: 'منجزة', published_faq: 'منشورة' };
const isDone = t => ['resolved', 'forwarded', 'published_faq'].includes(t.status);
const hoursOf = t => (new Date(t.updated_at) - new Date(t.created_at)) / 36e5;
function stat(rows) { const dn = rows.filter(isDone), hs = dn.map(hoursOf).filter(x => x >= 0); return { total: rows.length, done: dn.length, open: rows.length - dn.length, high: rows.filter(t => t.priority === 'high' && !isDone(t)).length, avg_hours: hs.length ? hs.reduce((a, b) => a + b, 0) / hs.length : null }; }
function topKw(rows, n = 5) { const f = {}; rows.forEach(t => (t.kw || '').split('،').filter(Boolean).forEach(w => f[w] = (f[w] || 0) + 1)); return Object.entries(f).sort((a, b) => b[1] - a[1]).slice(0, n).map(x => x[0]); }
function insights(days) {
  const since = new Date(Date.now() - days * 864e5).toISOString(); const all = db.prepare('SELECT * FROM tickets ORDER BY created_at DESC').all(); const rows = all.filter(t => t.created_at >= since);
  const cl = cluster(rows); const groups = {}; rows.forEach(t => { const c = cl[t.id]; if (c) (groups[c.cluster] ||= []).push(t); });
  const trend = []; for (let i = 13; i >= 0; i--) { const d = new Date(Date.now() - i * 864e5).toISOString().slice(0, 10); trend.push({ d: d.slice(5), c: all.filter(t => t.created_at.slice(0, 10) === d).length }); }
  const offs = db.prepare('SELECT * FROM offices WHERE active=1 ORDER BY id').all().map(o => ({ id: o.id, name: o.name, icon: o.icon, ...stat(rows.filter(t => t.office_id === o.id)) }));
  const S = stat(rows);
  return { days, ...S, offices: offs, trend, urgent: rows.filter(t => t.priority === 'high' && !isDone(t)).slice(0, 5).map(t => ({ ticket_number: t.ticket_number, summary: t.summary })),
    clusters: Object.values(groups).map(g => ({ size: g.length, title: g[0].summary, tickets: g.map(t => t.ticket_number) })).sort((a, b) => b.size - a.size),
    categories: Object.entries(CAT_PL).map(([k, v]) => ({ k, label: v, c: rows.filter(t => t.category === k).length })), priorities: ['high', 'medium', 'low'].map(k => ({ k, label: PRI[k], c: rows.filter(t => t.priority === k).length })),
    keywords: topKw(rows, 8), summary: narrative({ officeName: 'الهيئة', days, total: S.total, resolved: S.done, open: S.open, avgHours: S.avg_hours, high: S.high, topKw: topKw(rows, 3), cats: Object.fromEntries(Object.entries(CAT_PL).map(([k, v]) => [v, rows.filter(t => t.category === k).length])) }) };
}
function officeReport(o, days, u) {
  const since = new Date(Date.now() - days * 864e5), rows = db.prepare('SELECT * FROM tickets WHERE office_id=? AND created_at>=? ORDER BY created_at DESC').all(o.id, since.toISOString()); const S = stat(rows);
  const f = d => d.toISOString().slice(0, 10);
  return { title: 'التقرير الدوري – ' + o.name, period: `الفترة: ${f(since)} إلى ${f(new Date())}  (${days} يوماً)`, demo: process.env.DEMO !== '0', footer: 'الهيئة الطلابية · تقرير مكتب · سري للهيئة', by: (u && u.full_name) || 'الهيئة', date: f(new Date()),
    kpis: [{ v: S.total, l: 'رسائل مستلمة' }, { v: S.done, l: 'منجزة' }, { v: S.open, l: 'قيد المتابعة' }, { v: S.high, l: 'عاجلة مفتوحة' }, { v: S.avg_hours == null ? '-' : (S.avg_hours < 24 ? Math.round(S.avg_hours) + ' h' : Math.round(S.avg_hours / 24) + ' d'), l: 'متوسط زمن الرد' }],
    summary: narrative({ officeName: o.name, days, total: S.total, resolved: S.done, open: S.open, avgHours: S.avg_hours, high: S.high, topKw: topKw(rows, 3), cats: Object.fromEntries(Object.entries(CAT_PL).map(([k, v]) => [v, rows.filter(t => t.category === k).length])) }),
    themes: topKw(rows, 6), rows: rows.map(t => ({ n: t.ticket_number.replace('ZU-2026-', ''), c: meta2(t.category), p: PRI[t.priority] || '-', s: STAT_AR[t.status] || t.status, m: t.summary || '' })) };
}
const meta2 = c => ({ inquiry: 'استفسار', suggestion: 'اقتراح', complaint: 'شكوى', technical: 'تقني' }[c] || c);

const STATIC_KB = [
  { id: 'kb-voice', title: 'كيف أرسل شكوى أو اقتراح؟', text: 'من صفحة «صوت الطالب» تكتب رسالتك وتختار النوع. الإرسال مجهول افتراضياً، وبتاخد رقم تتبع لتعرف حالة رسالتك دون ذكر اسمك.' },
  { id: 'kb-track', title: 'كيف أتابع رسالتي؟', text: 'اكتب رقم التتبع الذي وصلك في صفحة «صوت الطالب» لتعرف حالتها: جديدة، قيد المراجعة، محوّلة أو منجزة، مع رد الهيئة إن وُجد.' },
  { id: 'kb-cover', title: 'كيف أطلب تغطية إعلامية لفعالية؟', text: 'من صفحة «التغطية» تعبّي الطلب قبل موعد الفعالية بـ 72 ساعة على الأقل. يراجعه مكتب الإعلام ويرد بالموافقة أو الاعتذار.' },
  { id: 'kb-priv', title: 'هل رسائلي سرية؟', text: 'نعم. الإرسال مجهول افتراضياً، ولا نطلب منك اسماً. لا ترسل معلومات شخصية حقيقية في نص الرسالة. كل مكتب يرى رسائل مكتبه فقط.' },
  { id: 'kb-about', title: 'من يدير المنصة؟', text: 'المنصة تتبع الهيئة الطلابية وليست الإدارة الرسمية للجامعة. للأمور الرسمية راجع شؤون الطلبة.' }
];
const kbDocs = () => [...STATIC_KB,
  ...db.prepare("SELECT ticket_number,public_question,message,official_reply FROM tickets WHERE is_public=1 AND official_reply IS NOT NULL").all().map(r => ({ id: r.ticket_number, title: r.public_question || r.message, text: r.official_reply })),
  ...db.prepare("SELECT id,title,description,location,start_time FROM events WHERE status!='cancelled' AND end_time>=?").all(now()).map(e => ({ id: 'ev' + e.id, title: 'فعالية: ' + e.title, text: `${e.title}. ${e.description || ''} المكان: ${e.location || 'يُعلن لاحقاً'}. الموعد: ${String(e.start_time).slice(0, 16).replace('T', ' ')}.` }))];
const staffNames = () => db.prepare('SELECT full_name FROM users').all().flatMap(u => String(u.full_name || '').split(/\s+/)).filter(w => w.length > 2 && !/^(ال|رئيس|مدير|مكتب|هيئة|admin)/i.test(w));
// ---------- office workspace (tasks, periodic reports) ----------
let work;
const initWork = () => { work = makeWork({ hash, flush, faculties: FACULTIES, db, now, send, json, str, snapshot, buildReport, stat, topKw, textFor: (o, facts, local) => workSummary(o, facts, local, staffNames()) }); if (process.env.STAGING_SEED) { try {
    const L = JSON.parse(fs.readFileSync(new URL('./staging-logins.json', import.meta.url), 'utf8'));
    for (const [email, v] of Object.entries(L)) {
      if (!v || !v.pass) continue;
      const has = db.prepare('SELECT id FROM users WHERE email=?').get(email);
      if (has) { db.prepare('UPDATE users SET pass=? WHERE email=?').run(v.pass, email); continue; }
      const oid = v.role && v.role.startsWith('office_') ? (db.prepare('SELECT id FROM offices WHERE key=?').get(v.role) || {}).id : null;
      if (v.role === 'super_admin' || oid) {
        db.prepare('INSERT INTO users(full_name,email,role,pass,created_at,office_id) VALUES(?,?,?,?,?,?)').run(v.name || (email.split('@')[0]), email, v.role, v.pass, now(), oid);
        console.log('logins: created', email);
      }
    }
  } catch (e) { console.log('logins', e.message); } work.seed(); } work.tick().catch(e => console.log('tick', e.message)); setInterval(() => work.tick().catch(() => {}), 30 * 60 * 1000); };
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
  if (p.startsWith('/api/gal/')) return GAL.api(req, res, url);
  const need = perm => { if (!can(u, perm)) { send(res, u ? 403 : 401, { error: u ? 'ليس لديك صلاحية' : 'يلزم تسجيل الدخول' }); return false; } return true; };
  const cu = u || hu;
  const needCov = () => { if (!can(cu, 'coverage')) { send(res, 401, { error: 'يلزم تسجيل الدخول' }); return false; } return true; };

  const logo = () => db.prepare("SELECT v FROM settings WHERE k='logo'").get()?.v || null;
  if (p === '/api/meta') return send(res, 200, { faculties: FACULTIES, categories: CATS, coverage: COVER, me: u, head: hu && { ...hu, office_key: (db.prepare('SELECT o.key FROM offices o JOIN users x ON x.office_id=o.id WHERE x.id=?').get(hu.id) || {}).key || null }, telegram: !!process.env.TG_TOKEN, ai: aiOn() ? 'model' : 'local', logo: logo(), persistent: !!(SB && SBK), demo: process.env.DEMO !== '0' });
  if (p === '/api/health') return send(res, 200, { persistent: !!(SB && SBK), snapshot: snapState });
  if (p === '/api/pulse') {
    const c = q => db.prepare(q).get().c;
    return send(res, 200, { tickets: c('SELECT COUNT(*) c FROM tickets'), answered: c("SELECT COUNT(*) c FROM tickets WHERE status IN ('resolved','published_faq')"), faq: c("SELECT COUNT(*) c FROM tickets WHERE status='published_faq'"), events: c("SELECT COUNT(*) c FROM events WHERE status!='cancelled' AND end_time>=?".replace('?', "'" + now() + "'")), covered: c("SELECT COUNT(*) c FROM media_requests WHERE approval_status='completed'") });
  }
  if (p === '/api/login' && m === 'POST') {
    if (limited(I, 'login', 8, 600000)) return send(res, 429, { error: 'محاولات كثيرة، حاول لاحقاً' });
    const b = await json(req); const r = b && db.prepare('SELECT * FROM users WHERE email=?').get(str(b.email, 100).toLowerCase());
    if (!r || !verify(String(b.password || ''), r.pass)) return send(res, 401, { error: 'بيانات الدخول غير صحيحة' });
    if (isHead(r.role)) return send(res, 403, { error: 'هذا حساب مكتب إعلام — ادخل من لوحة الهيئة /manage', redirect: '/manage' });
    const sid = crypto.randomBytes(24).toString('hex'); db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(sid, r.id, now());
    return send(res, 200, { ok: true }, { 'set-cookie': `sid=${sid}; HttpOnly; Path=/; SameSite=Lax; Max-Age=1209600${process.env.SECURE ? '; Secure' : ''}` });
  }
  if (p === '/api/heads/login' && m === 'POST') {
    if (limited(I, 'hlogin', 8, 600000)) return send(res, 429, { error: 'محاولات كثيرة، حاول لاحقاً' });
    const b = await json(req); const r = b && db.prepare('SELECT * FROM users WHERE email=?').get(str(b.email, 100).toLowerCase());
    if (!r || !isHead(r.role) || !verify(String(b.password || ''), r.pass)) return send(res, 401, { error: 'بيانات الدخول غير صحيحة' });
    if (b.office) { const ok = db.prepare('SELECT 1 FROM offices WHERE id=? AND key=?').get(r.office_id, String(b.office)); if (!ok) return send(res, 401, { error: 'هذا الحساب ليس لهذا المكتب' }); }
    const sid = crypto.randomBytes(24).toString('hex'); db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(sid, r.id, now());
    return send(res, 200, { ok: true }, { 'set-cookie': `hsid=${sid}; HttpOnly; Path=/; SameSite=Lax; Max-Age=1209600${process.env.SECURE ? '; Secure' : ''}` });
  }
  if (p === '/api/heads/logout' && m === 'POST') { const mm = /(?:^|; )hsid=([a-f0-9]+)/.exec(req.headers.cookie || ''); if (mm) db.prepare('DELETE FROM sessions WHERE sid=?').run(mm[1]); return send(res, 200, { ok: true }, { 'set-cookie': 'hsid=; Path=/; Max-Age=0' }); }
  if (p === '/api/heads/password' && m === 'POST') { if (!hu) return send(res, 401, {}); const b = await json(req); if (!b || String(b.password || '').length < 8) return send(res, 400, { error: 'كلمة المرور 8 أحرف على الأقل' }); db.prepare('UPDATE users SET pass=? WHERE id=?').run(hash(String(b.password)), hu.id); return send(res, 200, { ok: true }); }
  // ---------- office head workspace: strictly own office, enforced here ----------
  if (p.startsWith('/api/heads/office')) {
    if (!hu) return send(res, 401, { error: 'يلزم تسجيل الدخول' });
    const mine = db.prepare('SELECT o.* FROM offices o WHERE o.id=(SELECT office_id FROM users WHERE id=?)').get(hu.id);
    if (!mine) return send(res, 403, { error: 'حسابك غير مرتبط بمكتب' });
    const sub = p.slice('/api/heads/office'.length);
    if (hu.role === 'office_member' && !/^\/(work|tasks)(\/|$)/.test(sub)) return send(res, 403, { error: 'غير مسموح لحساب العضو' });
    if (sub === '' || sub === '/') { const rows = db.prepare('SELECT * FROM tickets WHERE office_id=?').all(mine.id); return send(res, 200, { office: { id: mine.id, name: mine.name, icon: mine.icon }, stats: stat(rows) }); }
    if (sub === '/tickets' && m === 'GET') return send(res, 200, db.prepare('SELECT id,ticket_number,category,faculty,message,status,official_reply,created_at,updated_at,priority,summary FROM tickets WHERE office_id=? ORDER BY created_at DESC').all(mine.id));
    let m2;
    if ((m2 = /^\/tickets\/(\d+)$/.exec(sub)) && m === 'PATCH') {
      const t = db.prepare('SELECT * FROM tickets WHERE id=? AND office_id=?').get(+m2[1], mine.id); if (!t) return send(res, 404, { error: 'غير موجودة' });
      const b = await json(req); if (!b) return send(res, 400, {}); const st = ['in_review', 'forwarded', 'resolved'].includes(b.status) ? b.status : t.status; const rp = b.official_reply !== undefined ? str(b.official_reply, 3000) : t.official_reply;
      db.prepare('UPDATE tickets SET status=?,official_reply=?,updated_at=? WHERE id=?').run(st, rp, now(), t.id); await flush(); return send(res, 200, { ok: true });
    }
    if (/^\/(work|members|tasks|items|settings|reports|to-media|tools)(\/|$)/.test(sub)) { if (m !== 'GET' && limited(String(hu.id), 'wk', 200, 3600000)) return send(res, 429, { error: 'عمليات كثيرة، حاول بعد قليل' }); if (sub === '/reports' && m === 'POST' && limited(String(hu.id), 'wr', 10, 3600000)) return send(res, 429, { error: 'حد توليد التقارير' }); return work.head(sub, m, req, res, url, mine, hu); }
    if (sub === '/assistant' && m === 'POST') {
      if (limited(String(hu.id), 'oa', 30, 3600000)) return send(res, 429, { error: 'وصلت للحد الساعي للمساعد' });
      const b = await json(req); const q = str(b && b.q, 400); if (q.length < 2) return send(res, 400, {});
      const sc = screen(q, { scope: 'office' }); if (sc) return send(res, 200, { answer: sc.answer, refs: {}, mode: 'safe' });
      const rows = db.prepare('SELECT * FROM tickets WHERE office_id=? ORDER BY created_at DESC').all(mine.id);
      const tasks = db.prepare('SELECT t.title,t.status,t.due,t.priority,m.name assignee FROM tasks t LEFT JOIN members m ON m.id=t.assignee_id WHERE t.office_id=?').all(mine.id), items = db.prepare('SELECT * FROM items WHERE office_id=?').all(mine.id);
      return send(res, 200, await officeAssist(q, { office: mine, rows, S: stat(rows), topKw, cluster, narrative, extraNames: [...staffNames(), ...db.prepare('SELECT name FROM members').all().map(x => x.name)], tasks, items, mod: MOD[mine.key] || null, faculties: FACULTIES }));
    }
    if ((m2 = /^\/tickets\/(\d+)\/draft$/.exec(sub)) && m === 'POST') {
      if (limited(String(hu.id), 'od', 40, 3600000)) return send(res, 429, { error: 'وصلت للحد الساعي' });
      const t = db.prepare('SELECT * FROM tickets WHERE id=? AND office_id=?').get(+m2[1], mine.id); if (!t) return send(res, 404, { error: 'غير موجودة' });
      let base = draftReply(t, mine.name); if (mine.key === 'office_students') { const sols = db.prepare("SELECT title,a FROM items WHERE office_id=? AND status='active' AND a IS NOT NULL").all(mine.id).map(x => ({ id: x.title, title: x.title, text: x.a })); const hit = retrieve(sols, t.message, 1)[0]; if (hit) base = base.replace('\nرقم متابعتك', `\nالإجراء المعتمد: ${hit.d.text}\nرقم متابعتك`); }
      return send(res, 200, await draftWithModel(t, mine.name, base, staffNames()));
    }
    if (sub === '/report-ai' && m === 'GET') {
      if (limited(String(hu.id), 'orp', 10, 3600000)) return send(res, 429, { error: 'محاولات كثيرة' });
      const days = Math.min(365, +url.searchParams.get('days') || 30), rep = officeReport(mine, days, hu);
      const rows = db.prepare('SELECT * FROM tickets WHERE office_id=? AND created_at>=?').all(mine.id, new Date(Date.now() - days * 864e5).toISOString());
      const rt = await reportText(mine, stat(rows), rows, rep.summary, staffNames()); rep.summary = rt.text;
      return buildReport(rep, buf => send(res, 200, buf, { 'content-type': 'application/pdf', 'x-ai-mode': rt.mode, 'content-disposition': `attachment; filename="report-ai-${now().slice(0, 10)}.pdf"` }));
    }
    if (sub === '/report' && m === 'GET') { const days = Math.min(365, +url.searchParams.get('days') || 30); return buildReport(officeReport(mine, days, hu), buf => send(res, 200, buf, { 'content-type': 'application/pdf', 'content-disposition': `attachment; filename="report-${now().slice(0, 10)}.pdf"` })); }
    return send(res, 404, {});
  }
  if (p === '/api/logout' && m === 'POST') { const mm = /sid=([a-f0-9]+)/.exec(req.headers.cookie || ''); if (mm) db.prepare('DELETE FROM sessions WHERE sid=?').run(mm[1]); return send(res, 200, { ok: true }, { 'set-cookie': 'sid=; Path=/; Max-Age=0' }); }
  if (p === '/api/password' && m === 'POST') { if (!u) return send(res, 401, {}); const b = await json(req); if (!b || String(b.password || '').length < 8) return send(res, 400, { error: 'كلمة المرور 8 أحرف على الأقل' }); db.prepare('UPDATE users SET pass=? WHERE id=?').run(hash(String(b.password)), u.id); return send(res, 200, { ok: true }); }

  // ---------- AI: student chat (public, grounded, rate limited) ----------
  if (p === '/api/chat' && m === 'POST') {
    if (limited(I, 'ch', 10, 600000) || limited(I, 'chd', 40, 864e5)) return send(res, 429, { error: 'وصلت للحد المسموح حالياً. جرّب بعد قليل أو اقرأ أرشيف الأسئلة.' });
    const b = await json(req); const q = str(b && b.q, 500); if (q.length < 3) return send(res, 400, { error: 'اكتب سؤالك' });
    const sc = screen(q); if (sc) return send(res, 200, { answer: sc.answer, sources: [], mode: 'safe', refused: sc.stop });
    // 1) جواب رسمي منشور من الهيئة فقط — ما في جواب مولّد
    const words = [...new Set(q.replace(/[^\u0600-\u06FFa-zA-Z0-9 ]/g, ' ').split(/\s+/).filter(w => w.length >= 4))].slice(0, 4);
    const pubs = db.prepare("SELECT ticket_number,public_question,message,official_reply FROM tickets WHERE is_public=1 AND official_reply IS NOT NULL").all();
    let best = null, bestScore = 0;
    for (const t of pubs) { const hay = (t.public_question || '') + ' ' + t.message + ' ' + t.official_reply; let c = 0; for (const w of words) if (hay.includes(w)) c++; const r = words.length ? c / words.length : 0; if (r > bestScore) { bestScore = r; best = t; } }
    if (best && bestScore >= 0.6) return send(res, 200, { answer: best.official_reply, sources: [{ id: best.ticket_number, title: best.public_question || best.message }], mode: 'published', grounded: true, ticket_number: best.ticket_number });
    // 2) ما في جواب منشور → السؤال بيروح للهيئة، والجواب بينشر بعدين
    const n = db.prepare('SELECT COUNT(*) c FROM tickets').get().c + 1;
    const num = `ZU-${new Date().getFullYear()}-${String(n).padStart(4, '0')}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    db.prepare('INSERT INTO tickets(ticket_number,category,faculty,academic_year,message,is_anonymous,contact_info,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)').run(num, 'inquiry', 'عام', 1, q, 1, null, now(), now());
    tagTicket(num); await flush();
    notify(`سؤال جديد من «اسأل الهيئة» ${num}`);
    return send(res, 200, { answer: `ما في جواب منشور لهالسؤال بعد. سؤالك وصل الهيئة الطلابية، وبينشر الجواب هون وبأرشيف «أنت تسأل» بعد ما ترد الهيئة. رقم المتابعة: ${num}`, sources: [], mode: 'routed', grounded: false, routed: true, ticket_number: num });
  }
  if (p === '/api/chat/pdf' && m === 'POST') {
    if (limited(I, 'chp', 6, 600000)) return send(res, 429, { error: 'محاولات كثيرة' });
    const b = await json(req); const text = str(b && b.text, 3000); if (text.length < 5) return send(res, 400, {});
    return buildReport({ title: str(b.title, 80) || 'ملف من مساعد الهيئة', period: now().slice(0, 10), demo: process.env.DEMO !== '0', footer: 'الهيئة الطلابية · منصة طلابية لا تمثّل إدارة الجامعة', plain: true, heading: 'النص', kpis: [], summary: text, themes: [], rows: [] }, buf => send(res, 200, buf, { 'content-type': 'application/pdf', 'content-disposition': 'attachment; filename="answer.pdf"' }));
  }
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
    tagTicket(num); if (!(await flush())) { db.prepare('DELETE FROM tickets WHERE ticket_number=?').run(num); return send(res, 503, { error: 'تعذر حفظ رسالتك الآن ولم تُسجَّل. حاول بعد قليل.' }); }
    notify(`تذكرة جديدة ${num}\nالنوع: ${CATS[category]}`);
    return send(res, 200, { ticket_number: num });
  }
  if (p === '/api/track' && m === 'GET') {
    if (limited(I, 'trk', 30, 600000)) return send(res, 429, { error: 'محاولات كثيرة' });
    const t = db.prepare('SELECT * FROM tickets WHERE ticket_number=?').get(str(url.searchParams.get('n'), 40).toUpperCase());
    return t ? send(res, 200, publicTicket(t)) : send(res, 404, { error: 'لا توجد تذكرة بهذا الرقم' });
  }
  if (p === '/api/faq') { const q = '%' + str(url.searchParams.get('q'), 60) + '%'; return send(res, 200, db.prepare("SELECT ticket_number,category,faculty,public_question,message,official_reply,updated_at FROM tickets WHERE is_public=1 AND (public_question LIKE ? OR official_reply LIKE ? OR message LIKE ?) ORDER BY updated_at DESC LIMIT 100").all(q, q, q).map(r => ({ id: r.ticket_number, category: r.category, faculty: r.faculty, question: r.public_question || r.message, answer: r.official_reply, updated_at: r.updated_at }))); }

  // ---------- hook (agent): أسئلة الطلاب تروح للهيئة ----------
  if (p.startsWith('/api/hook/')) {
    const KEY = process.env.NOTIFY_KEY;
    const k = req.headers['x-hook-key'] || url.searchParams.get('k') || '';
    if (!KEY) return send(res, 503, { error: 'الربط موقوف' });
    if (k !== KEY) return send(res, 401, { error: 'مفتاح غير صحيح' });
    if (p === '/api/hook/pending' && m === 'GET') {
      const rows = db.prepare("SELECT ticket_number,category,faculty,academic_year,message,created_at,status FROM tickets WHERE COALESCE(notified,0)=0 AND status='new' ORDER BY created_at ASC LIMIT 50").all();
      return send(res, 200, { count: rows.length, questions: rows.map(r => ({ number: r.ticket_number, category: CATS[r.category] || r.category, faculty: r.faculty, year: r.academic_year, text: r.message, at: r.created_at })) });
    }
    if (p === '/api/hook/ack' && (m === 'POST' || m === 'GET')) {
      const b = m === 'GET' ? { numbers: String(url.searchParams.get('numbers') || '').split(',').filter(Boolean) } : await json(req);
      const list = Array.isArray(b && b.numbers) ? b.numbers.slice(0, 100).map(x => str(x, 40)) : [];
      for (const num of list) db.prepare('UPDATE tickets SET notified=1 WHERE ticket_number=?').run(num);
      await flush(); return send(res, 200, { ok: true, acked: list.length });
    }
    if (p === '/api/hook/answer' && m === 'POST') {
      const b = await json(req); const num = str(b && b.number, 40).toUpperCase(); const reply = str(b && b.reply, 4000);
      if (!num || reply.length < 2) return send(res, 400, { error: 'رقم أو رد ناقص' });
      const t = db.prepare('SELECT * FROM tickets WHERE ticket_number=?').get(num); if (!t) return send(res, 404, { error: 'ما في تذكرة بهالرقم' });
      const pub = b.publish === false ? 0 : 1;
      const pq = str(b && b.public_question, 300) || t.public_question || t.message.slice(0, 200);
      db.prepare('UPDATE tickets SET status=?,official_reply=?,is_public=?,public_question=?,notified=1,updated_at=? WHERE id=?').run(pub ? 'published_faq' : 'resolved', reply, pub, pq, now(), t.id);
      await flush(); return send(res, 200, { ok: true, number: num, published: !!pub });
    }
    return send(res, 404, {});
  }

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
    db.prepare('INSERT INTO media_requests(event_name,organizer_name,organizer_phone,event_date,location,coverage_types,notes,tracking,created_at,submitted_by,office) VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(name, org, ph, d.toISOString(), str(b.location, 150), JSON.stringify(cov), str(b.notes, 1000), tr, now(), cu.id, officeNameOf(cu));
    if (!(await flush())) { db.prepare('DELETE FROM media_requests WHERE tracking=?').run(tr); return send(res, 503, { error: 'تعذر حفظ طلبك الآن ولم يُسجَّل. حاول بعد قليل.' }); }
    notify(`طلب تغطية جديد ${tr}`);
    return send(res, 200, { tracking: tr });
  }
  if (p === '/api/offices/public') return send(res, 404, { error: 'غير متاح' });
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
    let mo;
    if ((mo = /^office\/(\d+)(\/.*)?$/.exec(a))) {
      if (!need('offices')) return; const off = db.prepare('SELECT * FROM offices WHERE id=?').get(+mo[1]); if (!off) return send(res, 404, {}); const sub = mo[2] || '/';
      if (sub === '/tickets' && m === 'GET') return send(res, 200, db.prepare('SELECT id,ticket_number,category,faculty,message,status,official_reply,created_at,updated_at,priority,summary FROM tickets WHERE office_id=? ORDER BY created_at DESC').all(off.id));
      let ml;
      if ((ml = /^\/members\/(\d+)\/login$/.exec(sub))) {
        const mem = db.prepare('SELECT * FROM members WHERE id=? AND office_id=? AND active=1').get(+ml[1], off.id); if (!mem) return send(res, 404, { error: 'العضو غير موجود' });
        if (m === 'DELETE') { const lu = db.prepare('SELECT id FROM users WHERE member_id=?').get(mem.id); if (lu) { db.prepare('DELETE FROM sessions WHERE user_id=?').run(lu.id); db.prepare('DELETE FROM users WHERE id=?').run(lu.id); } if (!(await flush())) return send(res, 503, { error: 'تعذر الحفظ الآن' }); return send(res, 200, { ok: true }); }
        if (m === 'POST') { const b = await json(req); const em = b && str(b.email, 100).toLowerCase(); if (!em || !/^\S+@\S+$/.test(em) || String(b.password || '').length < 8) return send(res, 400, { error: 'بريد صحيح وكلمة مرور 8 أحرف على الأقل' });
          if (db.prepare('SELECT 1 FROM users WHERE member_id=?').get(mem.id)) return send(res, 400, { error: 'للعضو حساب بالفعل' });
          try { db.prepare('INSERT INTO users(full_name,email,role,pass,created_at,office_id,member_id) VALUES(?,?,?,?,?,?,?)').run(mem.name, em, 'office_member', hash(String(b.password)), now(), off.id, mem.id); } catch { return send(res, 400, { error: 'البريد مستخدم' }); }
          if (!(await flush())) return send(res, 503, { error: 'تعذر الحفظ الآن' }); return send(res, 200, { ok: true }); }
      }
      if (/^\/(work|members|tasks|items|settings|reports|to-media|tools)(\/|$)/.test(sub)) return work.head(sub, m, req, res, url, off, { id: u.id, full_name: u.full_name, role: 'admin' });
      return send(res, 404, {});
    }
    if (a === 'tickets' && m === 'GET') { if (!need('tickets')) return; const rows = db.prepare('SELECT * FROM tickets ORDER BY created_at DESC').all(); const cl = cluster(rows); const on = Object.fromEntries(db.prepare('SELECT id,name FROM offices').all().map(o => [o.id, o.name]));
      return send(res, 200, rows.map(t => ({ ...t, office_name: on[t.office_id] || null, cluster: cl[t.id] || null, draft: draftReply(t, on[t.office_id] || 'مكتب قضايا الطلبة') }))); }
    if (a === 'offices' && m === 'GET') { if (!can(u, 'offices') && !can(u, 'tickets')) return send(res, 403, {}); const heads = db.prepare("SELECT id,full_name,email,office_id FROM users WHERE office_id IS NOT NULL AND role!='office_member'").all(); return send(res, 200, db.prepare('SELECT * FROM offices ORDER BY id').all().map(o => ({ ...o, heads: heads.filter(h => h.office_id === o.id), tickets: db.prepare('SELECT COUNT(*) c FROM tickets WHERE office_id=?').get(o.id).c }))); }
    if (a === 'offices' && m === 'POST') {
      if (!need('offices')) return; const b = await json(req); const name = b && str(b.name, 60); if (!name || name.length < 3) return send(res, 400, { error: 'اكتب اسم المكتب' });
      const kws = norm2(b.keywords || ''); const r = db.prepare('INSERT INTO offices(key,name,icon,keywords,created_at) VALUES(?,?,?,?,?)').run('custom_' + crypto.randomBytes(3).toString('hex'), name, str(b.icon, 8) || 'star', kws, now()); const oid = Number(r.lastInsertRowid);
      if (b.head_email) { if (!/^\S+@\S+$/.test(b.head_email) || String(b.head_password || '').length < 8) { db.prepare('DELETE FROM offices WHERE id=?').run(oid); return send(res, 400, { error: 'بريد رئيس المكتب وكلمة مرور 8 أحرف' }); }
        try { db.prepare('INSERT INTO users(full_name,email,role,pass,created_at,office_id) VALUES(?,?,?,?,?,?)').run(str(b.head_name, 80) || 'رئيس ' + name, str(b.head_email, 100).toLowerCase(), 'office_head', hash(String(b.head_password)), now(), oid); } catch { db.prepare('DELETE FROM offices WHERE id=?').run(oid); return send(res, 400, { error: 'البريد مستخدم' }); } }
      if (!(await flush())) return send(res, 503, { error: 'تعذر الحفظ الآن' }); return send(res, 200, { ok: true, id: oid });
    }
    if ((mm = /^offices\/(\d+)\/heads$/.exec(a)) && m === 'POST') {
      if (!need('offices')) return; const oid = +mm[1]; if (!db.prepare('SELECT 1 FROM offices WHERE id=?').get(oid)) return send(res, 404, {});
      const b = await json(req); const em = b && str(b.email, 100).toLowerCase(); if (!em || !/^\S+@\S+$/.test(em) || String(b.password || '').length < 8) return send(res, 400, { error: 'بريد صحيح وكلمة مرور 8 أحرف على الأقل' });
      try { db.prepare('INSERT INTO users(full_name,email,role,pass,created_at,office_id) VALUES(?,?,?,?,?,?)').run(str(b.name, 80) || 'رئيس المكتب', em, 'office_head', hash(String(b.password)), now(), oid); } catch { return send(res, 400, { error: 'البريد مستخدم' }); }
      if (!(await flush())) return send(res, 503, { error: 'تعذر الحفظ الآن' }); return send(res, 200, { ok: true });
    }
    if ((mm = /^heads\/(\d+)$/.exec(a)) && (m === 'PATCH' || m === 'DELETE')) {
      if (!need('offices')) return; const id = +mm[1]; const hu2 = db.prepare('SELECT * FROM users WHERE id=? AND office_id IS NOT NULL').get(id); if (!hu2 || !isHead(hu2.role)) return send(res, 404, {});
      if (m === 'DELETE') { db.prepare('DELETE FROM sessions WHERE user_id=?').run(id); db.prepare('DELETE FROM users WHERE id=?').run(id); if (!(await flush())) return send(res, 503, { error: 'تعذر الحفظ الآن' }); return send(res, 200, { ok: true }); }
      const b = await json(req); if (!b) return send(res, 400, {});
      if (b.email !== undefined) { const em = str(b.email, 100).toLowerCase(); if (!/^\S+@\S+$/.test(em)) return send(res, 400, { error: 'بريد غير صحيح' }); try { db.prepare('UPDATE users SET email=? WHERE id=?').run(em, id); } catch { return send(res, 400, { error: 'البريد مستخدم' }); } }
      if (b.name) db.prepare('UPDATE users SET full_name=? WHERE id=?').run(str(b.name, 80), id);
      if (b.password !== undefined) { if (String(b.password).length < 8) return send(res, 400, { error: 'كلمة المرور 8 أحرف على الأقل' }); db.prepare('UPDATE users SET pass=? WHERE id=?').run(hash(String(b.password)), id); db.prepare('DELETE FROM sessions WHERE user_id=?').run(id); }
      if (!(await flush())) return send(res, 503, { error: 'تعذر الحفظ الآن' }); return send(res, 200, { ok: true });
    }
    if ((mm = /^offices\/(\d+)$/.exec(a)) && (m === 'PATCH' || m === 'DELETE')) {
      if (!need('offices')) return; const id = +mm[1];
      if (m === 'DELETE') { if (db.prepare('SELECT 1 FROM tickets WHERE office_id=?').get(id)) { db.prepare('UPDATE offices SET active=0 WHERE id=?').run(id); } else db.prepare('DELETE FROM offices WHERE id=?').run(id); await flush(); return send(res, 200, { ok: true }); }
      const b = await json(req); if (!b) return send(res, 400, {}); if (b.keywords !== undefined) db.prepare('UPDATE offices SET keywords=? WHERE id=?').run(norm2(b.keywords), id); if (b.name) db.prepare('UPDATE offices SET name=? WHERE id=?').run(str(b.name, 60), id); if (b.active !== undefined) db.prepare('UPDATE offices SET active=? WHERE id=?').run(b.active ? 1 : 0, id); await flush(); return send(res, 200, { ok: true });
    }
    if (a === 'insights' && m === 'GET') { if (!need('insights')) return; return send(res, 200, insights(+url.searchParams.get('days') || 30)); }
    if (a === 'report' && m === 'GET') {
      if (!need('insights')) return; const oid = +url.searchParams.get('office'), days = Math.min(365, +url.searchParams.get('days') || 30); const o = db.prepare('SELECT * FROM offices WHERE id=?').get(oid); if (!o) return send(res, 404, { error: 'مكتب غير موجود' });
      const d = officeReport(o, days, u); return buildReport(d, buf => send(res, 200, buf, { 'content-type': 'application/pdf', 'content-disposition': `attachment; filename="report-office-${oid}-${now().slice(0, 10)}.pdf"` }));
    }
    if ((mm = /^tickets\/(\d+)$/.exec(a)) && m === 'DELETE') { if (!need('users')) return; db.prepare('DELETE FROM tickets WHERE id=?').run(+mm[1]); await flush(); return send(res, 200, { ok: true }); }
    if ((mm = /^tickets\/(\d+)$/.exec(a)) && m === 'PATCH') {
      if (!need('tickets')) return; const b = await json(req); if (!b) return send(res, 400, {}); const t = db.prepare('SELECT * FROM tickets WHERE id=?').get(+mm[1]); if (!t) return send(res, 404, {});
      if (b.office_id !== undefined && db.prepare('SELECT 1 FROM offices WHERE id=?').get(+b.office_id)) db.prepare('UPDATE tickets SET office_id=? WHERE id=?').run(+b.office_id, t.id);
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
    if (a === 'users' && m === 'POST') { if (!need('users')) return; const b = await json(req); if (!b || !ROLES[b.role] || b.role === 'office_head' || String(b.password || '').length < 8 || !/^\S+@\S+$/.test(b.email || '')) return send(res, 400, { error: 'تحقق من الاسم والبريد والدور وكلمة مرور 8 أحرف' }); try { db.prepare('INSERT INTO users(full_name,email,role,pass,created_at,office_id) VALUES(?,?,?,?,?,(SELECT id FROM offices WHERE key=?))').run(str(b.full_name, 80), str(b.email, 100).toLowerCase(), b.role, hash(String(b.password)), now(), b.role); } catch { return send(res, 400, { error: 'البريد مستخدم' }); } return send(res, 200, { ok: true }); }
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

const GAL = makeGallery({ db, send, json, str, readBody, now, snapshot, headUser, user, verify, DATA, brand: () => db.prepare("SELECT v FROM settings WHERE k='logo'").get()?.v || null });
if (process.env.SUPABASE_URL && process.env.SUPABASE_KEY) GAL.ensureBucket().catch(() => {});
initWork();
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
    if (url.pathname === '/manage' || /^\/e\/[A-Za-z0-9_-]{2,40}\/?$/.test(url.pathname)) {
      const pg = url.pathname === '/manage' ? 'manage.html' : 'event.html';
      res.writeHead(200, { 'content-type': mime['.html'], 'cache-control': 'no-cache' });
      return res.end(fs.readFileSync(path.join(PUB, pg)));
    }
    let f = url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname);
    let base = PUB; if (f.startsWith('/uploads/')) { base = path.join(DATA); }
    const full = path.normalize(path.join(base, f));
    if (!full.startsWith(base) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) { const idx = fs.readFileSync(path.join(PUB, 'index.html')); res.writeHead(200, { 'content-type': mime['.html'] }); return res.end(idx); }
    const noCache = f.endsWith('.js') || f === '/sw.js';
    res.writeHead(200, { 'content-type': mime[path.extname(full)] || 'application/octet-stream', 'cache-control': noCache ? 'no-cache' : 'public, max-age=300' });
    fs.createReadStream(full).pipe(res);
  } catch (e) { console.error(e); if (!res.headersSent) send(res, 500, { error: 'خطأ في الخادم' }); }
}).listen(PORT, () => console.log('ZU portal on', PORT));
