// Office workspace: members, task board, comments, periodic reports, head-of-body overview. Every query is scoped by office_id.
const DONE_T = ['resolved', 'forwarded', 'published_faq'];
const ST = { todo: 'للتنفيذ', doing: 'قيد العمل', done: 'منجزة' }, PR = { high: 'عاجلة', medium: 'متوسطة', low: 'عادية' }, REC = { none: 'مرة واحدة', weekly: 'أسبوعية', monthly: 'شهرية' };
const day = d => new Date(d).toISOString().slice(0, 10);
const addDays = (s, n) => day(new Date(new Date(s + 'T00:00:00Z').getTime() + n * 864e5));
const addMonth = s => { const d = new Date(s + 'T00:00:00Z'); d.setUTCMonth(d.getUTCMonth() + 1); return day(d); };
const hrsAr = h => h == null ? '-' : h < 24 ? Math.max(1, Math.round(h)) + ' ساعة' : Math.round(h / 24) + ' يوم';


// Per-office module: what each office manages besides tasks and student messages.
export const MOD = {
  office_media: { tab: 'المحتوى', duty: 'المسؤول المباشر عن الإعلام: خطة المحتوى والتغطيات والنشر', kinds: { post: 'منشور', reel: 'ريلز', poster: 'بوستر', news: 'خبر' }, statuses: { idea: 'فكرة', production: 'قيد الإنتاج', review: 'مراجعة', published: 'منشور' }, a: 'المنصة', dateLabel: 'موعد النشر', done: 'published', words: /محتوى|منشور|ريلز|بوستر|خبر|نشر|إعلام|اعلام/ },
  office_organization: { tab: 'ممثلو الكليات', duty: 'المسؤول المباشر عن ممثلي الكليات: متابعتهم وتكليفهم بالمهام داخل المكاتب', kinds: { college_rep: 'ممثل كلية' }, statuses: { active: 'فعال', inactive: 'غير فعال' }, a: 'الكلية', b: 'الدفعة', roster: true, done: 'inactive', words: /ممثل|مشرف|دفعة|دفعات|كلية|كليات|تنظيم/ },
  office_archive: { tab: 'الأرشيف', duty: 'المسؤول المباشر عن الأرشيف: الوثائق والطلبات والسجلات', kinds: { document: 'وثيقة', request: 'طلب', record: 'سجل' }, statuses: { received: 'مستلم', processing: 'قيد المعالجة', delivered: 'مسلَّم' }, a: 'المرجع', dateLabel: 'الموعد', done: 'delivered', words: /أرشيف|ارشيف|وثيق|وثائق|طلب|سجل|شهادة/ },
  office_activities: { tab: 'جدولة الأنشطة', duty: 'المسؤول المباشر عن الأنشطة والفعاليات', kinds: { event: 'فعالية', workshop: 'ورشة', trip: 'رحلة' }, statuses: { planned: 'مخطط', confirmed: 'مؤكد', done: 'منفذ', cancelled: 'ملغى' }, a: 'المكان', b: 'الحضور المتوقع', dateLabel: 'التاريخ', done: 'done', words: /فعالي|نشاط|أنشطة|انشطة|ورشة|ورش|رحلة|حفل/ },
  office_students: { tab: 'الحلول', duty: 'المسؤول المباشر عن قضايا الطلبة ومشاكلهم وحلولها', kinds: { solution: 'حل جاهز', procedure: 'إجراء معتمد' }, statuses: { active: 'معتمد', draft: 'مسودة' }, a: 'الحل المعتمد', long: true, done: 'active', words: /حل|حلول|مشكلة|مشاكل|إجراء|اجراء|قضية|قضايا/ }
};

export const TL = {
  office_organization: [
    { k: 't_minutes', name: 'محاضر الاجتماعات', st: { draft: 'مسودة', approved: 'معتمد' }, title: 'عنوان الاجتماع', a: 'جدول الأعمال', b: 'القرارات', date: 'تاريخ الاجتماع', long: 1 },
    { k: 't_attend', name: 'سجل الحضور', st: { counted: 'مسجّل' }, title: 'الاجتماع', a: 'الحاضرون (أسماء)', b: 'عدد الحضور', date: 'التاريخ', long: 1 },
    { k: 't_follow', name: 'متابعة ممثلي الكليات', st: { wait: 'بانتظار المتابعة', done: 'تمت المتابعة' }, title: 'الممثل', a: 'الكلية', b: 'ملاحظة المتابعة', date: 'موعد المتابعة' }],
  office_archive: [
    { k: 't_doc', name: 'سجل الوثائق', st: { received: 'مستلم', filed: 'مؤرشف', lent: 'مُعار' }, title: 'اسم الوثيقة', a: 'التصنيف', cats: ['محاضر', 'شهادات', 'مراسلات', 'نماذج', 'تقارير'], b: 'رقم المرجع', date: 'تاريخ الاستلام', search: 1 }],
  office_media: [
    { k: 't_cal', name: 'تقويم المحتوى', st: { planned: 'مجدول', published: 'منشور' }, title: 'المنشور', a: 'المنصة', b: 'المسؤول', date: 'موعد النشر' },
    { k: 't_asset', name: 'الملفات والأصول', st: { raw: 'خام', ready: 'جاهز' }, title: 'اسم الملف', a: 'النوع (صورة، فيديو، تصميم)', b: 'رابط أو مكان الحفظ', search: 1 },
    { k: 't_covq', name: 'طلبات التغطية الواردة', queue: 1 }],
  office_activities: [
    { k: 't_reg', name: 'قوائم التسجيل', st: { reg: 'مسجّل', conf: 'مؤكد', out: 'منسحب' }, title: 'اسم المسجّل', a: 'الفعالية', b: 'الكلية', search: 1 }],
  office_students: [
    { k: 't_case', name: 'سجل القضايا', st: { new: 'جديدة', follow: 'قيد المتابعة', solved: 'محلولة' }, title: 'القضية', a: 'نوعها', cats: ['شكوى', 'استفسار', 'اقتراح'], b: 'ملاحظات', date: 'موعد المتابعة', search: 1 }]
};
export const ROLES = {
  office_organization: ['المسؤول', 'ممثل الكلية', 'ممثل الدفعة', 'سنة أولى', 'سنة ثانية'],
  office_media: ['مصور', 'مصمم', 'كاتب محتوى'],
  office_students: ['عضو'], office_archive: ['عضو'], office_activities: ['عضو']
};

export function makeWork(E) {
  const { hash, flush, db, now, send, json, str, snapshot, buildReport, stat, topKw, textFor } = E;
  const today = () => day(new Date());
  db.exec(`CREATE TABLE IF NOT EXISTS members(id INTEGER PRIMARY KEY, office_id INTEGER, name TEXT, role TEXT, active INTEGER DEFAULT 1);
  CREATE TABLE IF NOT EXISTS tasks(id INTEGER PRIMARY KEY, office_id INTEGER, title TEXT, description TEXT, assignee_id INTEGER, priority TEXT DEFAULT 'medium', status TEXT DEFAULT 'todo', due TEXT, progress INTEGER DEFAULT 0, recurrence TEXT DEFAULT 'none', created_by TEXT, created_at TEXT, done_at TEXT);
  CREATE TABLE IF NOT EXISTS items(id INTEGER PRIMARY KEY, office_id INTEGER, kind TEXT, title TEXT, status TEXT, date TEXT, a TEXT, b TEXT, created_at TEXT, updated_at TEXT);
  CREATE TABLE IF NOT EXISTS task_comments(id INTEGER PRIMARY KEY, task_id INTEGER, office_id INTEGER, author TEXT, body TEXT, created_at TEXT);
  CREATE TABLE IF NOT EXISTS reports(id INTEGER PRIMARY KEY, office_id INTEGER, kind TEXT, rkey TEXT, period_start TEXT, period_end TEXT, created_at TEXT, auto INTEGER DEFAULT 0, status TEXT DEFAULT 'ready', shared_at TEXT, summary TEXT, data TEXT, UNIQUE(office_id, rkey));`);
  for (const [t, c, d] of [['tasks', 'for_role', 'TEXT'], ['offices', 'auto_report', 'INTEGER DEFAULT 1'], ['offices', 'head_phone', 'TEXT'], ['offices', 'report_to', 'TEXT']]) { try { db.exec(`ALTER TABLE ${t} ADD COLUMN ${c} ${d}`); } catch {} }

  const taskRows = oid => db.prepare('SELECT t.*, m.name assignee FROM tasks t LEFT JOIN members m ON m.id=t.assignee_id WHERE t.office_id=? ORDER BY t.id DESC').all(oid);
  const isLate = t => t.status !== 'done' && t.due && t.due < today();
  const daysLate = t => Math.max(0, Math.round((new Date(today()) - new Date(t.due)) / 864e5));
  const tstat = rows => { const done = rows.filter(t => t.status === 'done'); const late = rows.filter(isLate); const onTime = done.filter(t => !t.due || day(t.done_at) <= t.due).length;
    return { total: rows.length, done: done.length, open: rows.length - done.length, late: late.length, doing: rows.filter(t => t.status === 'doing').length, due_soon: rows.filter(t => t.status !== 'done' && t.due && t.due >= today() && t.due <= addDays(today(), 2)).length, unassigned: rows.filter(t => t.status !== 'done' && !t.assignee_id).length, rate: rows.length ? Math.round(done.length / rows.length * 100) : 0, on_time: done.length ? Math.round(onTime / done.length * 100) : null }; };
  const doneTrend = (rows, n = 14) => { const o = []; for (let i = n - 1; i >= 0; i--) { const d = addDays(today(), -i); o.push({ d: d.slice(5), c: rows.filter(t => t.done_at && day(t.done_at) === d).length }); } return o; };
  const workload = (oid, rows) => db.prepare('SELECT * FROM members WHERE office_id=? AND active=1').all(oid).map(m => ({ id: m.id, name: m.name, role: m.role, open: rows.filter(t => t.assignee_id === m.id && t.status !== 'done').length, late: rows.filter(t => t.assignee_id === m.id && isLate(t)).length, done: rows.filter(t => t.assignee_id === m.id && t.status === 'done').length }));
  const tickRows = oid => db.prepare('SELECT * FROM tickets WHERE office_id=?').all(oid);

  const itemRows = oid => db.prepare("SELECT * FROM items WHERE office_id=? AND kind NOT LIKE 't\\_%' ESCAPE '\\' ORDER BY COALESCE(date,'9999'), id DESC").all(oid);
  const cfgOf = o => MOD[o.key] || null;
  function modActions(o, items, A) {
    const c = cfgOf(o); if (!c) return; const t = today(), age = i => (Date.now() - new Date(i.updated_at || i.created_at)) / 864e5;
    if (o.key === 'office_media') { items.filter(i => i.status === 'review' && age(i) > 2).slice(0, 2).forEach(i => A.push({ w: 62, icon: 'brush', tone: 'warn', text: `«${i.title}» ينتظر المراجعة منذ ${Math.round(age(i))} أيام`, act: 'راجعه', go: 'tab:mod' })); items.filter(i => i.status !== 'published' && i.date && i.date < t).slice(0, 2).forEach(i => A.push({ w: 80, icon: 'clock', tone: 'hot', text: `محتوى فات موعد نشره: ${i.title}`, act: 'انشره أو أجّله', go: 'tab:mod' })); }
    if (o.key === 'office_archive') items.filter(i => i.status === 'processing' && age(i) > 3).slice(0, 3).forEach(i => A.push({ w: 72, icon: 'clock', tone: 'warn', text: `«${i.title}» قيد المعالجة منذ ${Math.round(age(i))} أيام`, act: 'أنجزه', go: 'tab:mod' }));
    if (o.key === 'office_activities') items.filter(i => i.status === 'planned' && i.date && i.date >= t && i.date <= addDays(t, 7)).slice(0, 3).forEach(i => A.push({ w: 78, icon: 'cal', tone: 'warn', text: `«${i.title}» بعد أقل من أسبوع وما زالت غير مؤكدة`, act: 'أكّدها', go: 'tab:mod' }));
    if (o.key === 'office_organization') { const cov = new Set(items.filter(i => i.kind === 'college_rep' && i.status === 'active').map(i => i.a)); const miss = (E.faculties || []).filter(f => f !== 'عام' && !cov.has(f)); if (miss.length) A.push({ w: 68, icon: 'user', tone: 'warn', text: `${miss.length} كليات بلا ممثل فعال: ${miss.slice(0, 2).join('، ')}${miss.length > 2 ? '…' : ''}`, act: 'أضف ممثلاً', go: 'tab:mod' }); const bs = items.filter(i => i.kind === 'batch_rep' && i.status === 'active' && !items.some(x => x.kind === 'batch_sup' && x.status === 'active' && x.b === i.b)); if (bs.length) A.push({ w: 58, icon: 'user', tone: 'info', text: `دفعات بلا مشرف: ${[...new Set(bs.map(i => i.b))].slice(0, 3).join('، ')}`, act: 'عيّن مشرفاً', go: 'tab:mod' }); }
    if (o.key === 'office_students') { const sol = items.filter(i => i.status === 'active').length; if (sol < 3) A.push({ w: 45, icon: 'shield', tone: 'info', text: 'مكتبة الحلول الجاهزة صغيرة: أضف حلول المشاكل المتكررة لتسريع الرد', act: 'أضف حلاً', go: 'tab:mod' }); }
  }
  function nextActions(office, rows, tks, ws) {
    const A = []; const S = tstat(rows); modActions(office, itemRows(office.id), A);
    rows.filter(isLate).sort((a, b) => a.due.localeCompare(b.due)).slice(0, 3).forEach(t => A.push({ w: 90 + daysLate(t), icon: 'clock', tone: 'hot', text: `مهمة متأخرة ${daysLate(t)} يوم: ${t.title}`, act: 'أنجزها أو أجّلها', go: 'task:' + t.id }));
    tks.filter(t => t.priority === 'high' && !DONE_T.includes(t.status)).slice(0, 2).forEach(t => A.push({ w: 85, icon: 'shield', tone: 'hot', text: `رسالة عاجلة مفتوحة: ${t.summary || ''}`.slice(0, 110), act: 'افتحها وردّ', go: 'ticket:' + t.id }));
    tks.filter(t => t.status === 'new' && Date.now() - new Date(t.created_at) > 48 * 36e5).slice(0, 2).forEach(t => A.push({ w: 60, icon: 'chat', tone: 'warn', text: `رسالة جديدة بلا متابعة منذ أكثر من يومين: ${t.summary || ''}`.slice(0, 110), act: 'ابدأ المراجعة', go: 'ticket:' + t.id }));
    rows.filter(t => t.status !== 'done' && t.due && t.due >= today() && t.due <= addDays(today(), 2)).slice(0, 2).forEach(t => A.push({ w: 70, icon: 'clock', tone: 'warn', text: `تستحق قريباً (${t.due}): ${t.title}`, act: 'تأكد من التقدم', go: 'task:' + t.id }));
    if (S.unassigned) A.push({ w: 55, icon: 'user', tone: 'warn', text: `${S.unassigned} مهام بلا مسؤول`, act: 'وزّعها على الأعضاء', go: 'tab:tasks' });
    const over = ws.filter(m => m.open >= 4), idle = ws.filter(m => m.open === 0);
    if (over.length && idle.length) A.push({ w: 50, icon: 'user', tone: 'info', text: `${over[0].name} عنده ${over[0].open} مهام مفتوحة و${idle[0].name} بلا مهام`, act: 'أعد التوزيع', go: 'tab:tasks' });
    for (const r of db.prepare("SELECT * FROM reports WHERE office_id=? AND status='ready' ORDER BY created_at DESC LIMIT 2").all(office.id)) A.push({ w: 96, icon: 'info', tone: 'hot', text: `تقريرك ${r.kind === 'monthly' ? 'الشهري' : 'الأسبوعي'} جاهز (${r.period_start} إلى ${r.period_end}) ولم تشاركه بعد`, act: 'شاركه عبر واتساب', go: 'tab:reports' });
    if (!office.head_phone) A.push({ w: 40, icon: 'user', tone: 'info', text: 'ما أدخلت رقم واتساب مستلم التقارير (' + (office.report_to || 'مسؤول مكتب الأرشيف') + ')', act: 'أضفه من الإعدادات', go: 'tab:reports' });
    return A.sort((a, b) => b.w - a.w).slice(0, 6);
  }

  // ---- report data (also shaped for the PDF) ----
  async function buildData(office, start, end, kind, byName) {
    const rows = taskRows(office.id), tks = tickRows(office.id);
    const inP = s => s && s >= start && s < end + 'T99';
    const doneIn = rows.filter(t => t.status === 'done' && t.done_at && day(t.done_at) >= start && day(t.done_at) <= end);
    const lateDone = doneIn.filter(t => t.due && day(t.done_at) > t.due);
    const openEnd = rows.filter(t => t.status !== 'done'); const overdue = openEnd.filter(t => t.due && t.due <= end);
    const created = rows.filter(t => day(t.created_at) >= start && day(t.created_at) <= end);
    const tIn = tks.filter(t => day(t.created_at) >= start && day(t.created_at) <= end);
    const handled = tks.filter(t => DONE_T.includes(t.status) && day(t.updated_at) >= start && day(t.updated_at) <= end);
    const hs = handled.map(t => (new Date(t.updated_at) - new Date(t.created_at)) / 36e5).filter(x => x >= 0); const avg = hs.length ? hs.reduce((a, b) => a + b, 0) / hs.length : null;
    const ws = workload(office.id, rows).map(m => ({ ...m, doneIn: doneIn.filter(t => t.assignee_id === m.id).length }));
    const facts = { office: office.name, start, end, tasks_total: rows.length, created: created.length, done: doneIn.length, late_done: lateDone.length, open: openEnd.length, overdue: overdue.length, tickets_in: tIn.length, tickets_handled: handled.length, avg: avg, high_open: tks.filter(t => t.priority === 'high' && !DONE_T.includes(t.status)).length, top: topKw(tIn, 3), titles: doneIn.slice(0, 8).map(t => t.title), late_titles: overdue.slice(0, 5).map(t => t.title) };
    const local = `خلال الفترة من ${start} إلى ${end} أنجز ${office.name} ${facts.done} مهمة${lateDone.length ? ` (منها ${lateDone.length} بعد موعدها)` : ' ضمن مواعيدها'}، وبقي ${facts.open} مفتوحة${overdue.length ? ` منها ${overdue.length} متأخرة` : ''}. استلم المكتب ${facts.tickets_in} رسالة من الطلاب وعالج ${facts.tickets_handled}${avg == null ? '' : `، بمتوسط زمن ${hrsAr(avg)}`}.${facts.top.length ? ' أبرز المواضيع: ' + facts.top.join('، ') + '.' : ''}${facts.high_open ? ` تنبيه: ${facts.high_open} رسائل عاجلة ما زالت مفتوحة.` : ''}${overdue.length ? ' توصية: إعادة جدولة المهام المتأخرة وتوزيعها على الأعضاء المتاحين.' : ' الأداء ضمن المخطط.'}`;
    const st = await textFor(office, facts, local);
    const MC = cfgOf(office), its = itemRows(office.id); const modSec = [];
    if (MC && its.length) { const bySt = Object.entries(MC.statuses).map(([k, v]) => ({ l: v, v: its.filter(i => i.status === k).length })); modSec.push({ h: `${MC.tab}: توزيع حسب الحالة`, bars: bySt });
      if (MC.roster) { const ks = Object.entries(MC.kinds).map(([k, v]) => ({ l: v, v: its.filter(i => i.kind === k && i.status === 'active').length })); modSec.push({ h: 'عدد الممثلين والمشرفين الفعالين', bars: ks }); }
      else modSec.push({ h: `${MC.tab} (أحدث السجلات)`, table: { cols: [{ k: 't', w: 220, l: 'العنوان' }, { k: 'k', w: 80, l: 'النوع' }, { k: 's', w: 90, l: 'الحالة' }, { k: 'd', w: 125, l: MC.dateLabel || 'التاريخ' }], rows: its.slice(0, 10).map(i => ({ t: i.title, k: MC.kinds[i.kind], s: MC.statuses[i.status], d: i.date || '-' })) } }); }
    const f = x => x == null ? '-' : x;
    const mk = t => ({ t: t.title, a: t.assignee || 'غير محدد', s: ST[t.status] + (isLate(t) ? ' · متأخرة' : ''), d: t.due || '-', p: t.progress + '%' });
    return { mode: st.mode, d: {
      title: (kind === 'monthly' ? 'التقرير الشهري – ' : kind === 'weekly' ? 'التقرير الأسبوعي – ' : 'تقرير المكتب – ') + office.name, period: `الفترة: ${start} إلى ${end}`, demo: process.env.DEMO !== '0', footer: 'الهيئة الطلابية · تقرير مكتب موجّه إلى ' + (office.report_to || 'مسؤول مكتب الأرشيف') + '', by: office.name, date: day(new Date()), heading: 'ملخص ذكي للأداء',
      kpis: [{ v: facts.done, l: 'مهام منجزة' }, { v: facts.open, l: 'مهام مفتوحة' }, { v: facts.overdue, l: 'مهام متأخرة' }, { v: facts.tickets_handled, l: 'رسائل عولجت' }, { v: avg == null ? '-' : avg < 24 ? Math.max(1, Math.round(avg)) : Math.round(avg / 24), l: avg == null ? 'متوسط الرد' : avg < 24 ? 'متوسط الرد (ساعة)' : 'متوسط الرد (يوم)' }],
      summary: st.text, themes: facts.top,
      sections: [...modSec,
        { h: 'إنجاز الأعضاء (مهام منجزة / مفتوحة)', bars: ws.map(m => ({ l: m.name, v: m.doneIn, v2: m.open })) },
        { h: 'المهام المنجزة في الفترة', table: { cols: [{ k: 't', w: 220, l: 'المهمة' }, { k: 'a', w: 90, l: 'المسؤول' }, { k: 's', w: 80, l: 'الحالة' }, { k: 'd', w: 70, l: 'الموعد' }, { k: 'p', w: 55, l: 'التقدم' }], rows: doneIn.slice(0, 12).map(mk) } },
        { h: 'مهام مفتوحة تحتاج متابعة', table: { cols: [{ k: 't', w: 220, l: 'المهمة' }, { k: 'a', w: 90, l: 'المسؤول' }, { k: 's', w: 80, l: 'الحالة' }, { k: 'd', w: 70, l: 'الموعد' }, { k: 'p', w: 55, l: 'التقدم' }], rows: openEnd.sort((a, b) => (a.due || 'z').localeCompare(b.due || 'z')).slice(0, 12).map(mk) } }
      ].filter(s => (s.bars && s.bars.length) || (s.table && s.table.rows.length)), rows: [] }, facts };
  }
  async function createReport(office, kind, start, end, rkey, auto, byName) {
    const { d, mode } = await buildData(office, start, end, kind, byName);
    db.prepare('INSERT OR IGNORE INTO reports(office_id,kind,rkey,period_start,period_end,created_at,auto,status,summary,data) VALUES(?,?,?,?,?,?,?,?,?,?)').run(office.id, kind, rkey, start, end, now(), auto ? 1 : 0, 'ready', d.summary, JSON.stringify(d));
    snapshot();
    return db.prepare('SELECT id FROM reports WHERE office_id=? AND rkey=?').get(office.id, rkey).id;
  }
  async function tick() { // automatic schedule: weekly (every Sunday boundary) and monthly (1st of month)
    const t = today(), dow = new Date(t + 'T00:00:00Z').getUTCDay(); const wEnd = addDays(t, -dow), wStart = addDays(wEnd, -7);
    const m1 = t.slice(0, 8) + '01', mEnd = addDays(m1, -1), mStart = mEnd.slice(0, 8) + '01';
    for (const o of db.prepare('SELECT * FROM offices WHERE active=1 AND COALESCE(auto_report,1)=1').all()) {
      if (!db.prepare('SELECT 1 FROM reports WHERE office_id=? AND rkey=?').get(o.id, 'W-' + wEnd)) await createReport(o, 'weekly', wStart, addDays(wEnd, -1), 'W-' + wEnd, true);
      if (!db.prepare('SELECT 1 FROM reports WHERE office_id=? AND rkey=?').get(o.id, 'M-' + mStart.slice(0, 7))) await createReport(o, 'monthly', mStart, mEnd, 'M-' + mStart.slice(0, 7), true);
    }
  }

  // ---------------- office head API ----------------
  async function head(sub, m, req, res, url, mine, hu) {
    let m2; const oid = mine.id;
    const RL = ROLES[mine.key] || null;
    if (hu.role === 'office_member') {
      const me = db.prepare('SELECT m.* FROM members m JOIN users u ON u.member_id=m.id WHERE u.id=? AND m.office_id=? AND m.active=1').get(hu.id, oid);
      if (!me) return send(res, 403, { error: 'حسابك غير مرتبط بعضو فعّال' });
      const vis = t => t.assignee_id === me.id || (t.for_role && t.for_role === me.role);
      if (sub === '/work' && m === 'GET') { const rows = taskRows(oid).filter(vis); return send(res, 200, { member: { id: me.id, name: me.name, role: me.role }, office: { id: oid, key: mine.key, name: mine.name }, members: [], tasks: rows, stats: tstat(rows), today: today(), roles: RL, mine: true }); }
      let mm2;
      if ((mm2 = /^\/tasks\/(\d+)(\/comments)?$/.exec(sub))) {
        const t = db.prepare('SELECT * FROM tasks WHERE id=? AND office_id=?').get(+mm2[1], oid); if (!t || !vis(t)) return send(res, 404, { error: 'غير موجودة' });
        if (mm2[2] && m === 'GET') return send(res, 200, db.prepare('SELECT id,author,body,created_at FROM task_comments WHERE task_id=? AND office_id=? ORDER BY id').all(t.id, oid));
        if (mm2[2] && m === 'POST') { const b = await json(req); const body = str(b && b.body, 500); if (!body) return send(res, 400, {}); db.prepare('INSERT INTO task_comments(task_id,office_id,author,body,created_at) VALUES(?,?,?,?,?)').run(t.id, oid, hu.full_name, body, now()); snapshot(); return send(res, 200, { ok: true }); }
        if (!mm2[2] && m === 'PATCH') { const b = await json(req); if (!b) return send(res, 400, {}); let st = ST[b.status] ? b.status : t.status, pg = b.progress !== undefined ? Math.max(0, Math.min(100, Math.round(+b.progress) || 0)) : t.progress; if (st === 'done') pg = 100; else if (st === 'todo' && t.status === 'done') pg = 0; db.prepare('UPDATE tasks SET status=?,progress=?,done_at=? WHERE id=?').run(st, pg, st === 'done' ? (t.done_at || now()) : null, t.id); snapshot(); return send(res, 200, { ok: true }); }
      }
      return send(res, 403, { error: 'غير مسموح لحساب العضو' });
    }
    const mem = id => id ? db.prepare('SELECT id FROM members WHERE id=? AND office_id=? AND active=1').get(+id, oid)?.id || null : null;
    if (sub === '/work' && m === 'GET') {
      const rows = taskRows(oid), tks = tickRows(oid), ws = workload(oid, rows);
      const reps = db.prepare('SELECT id,kind,period_start,period_end,created_at,auto,status,shared_at,summary FROM reports WHERE office_id=? ORDER BY created_at DESC LIMIT 30').all(oid);
      return send(res, 200, { office: { id: oid, key: mine.key, name: mine.name, auto_report: mine.auto_report !== 0, head_phone: mine.head_phone || '', report_to: mine.report_to || 'مسؤول مكتب الأرشيف' }, members: ws.map(w => ({ ...w, login: (db.prepare('SELECT email FROM users WHERE member_id=?').get(w.id) || {}).email || null })), roles: RL, tasks: rows, stats: tstat(rows), ticket_stats: stat(tks), trend: doneTrend(rows), actions: nextActions(mine, rows, tks, ws), reports: reps, today: today(), mod: cfgOf(mine) && { ...cfgOf(mine), words: undefined }, items: itemRows(oid) });
    }
    if (sub === '/members' && m === 'POST') { const b = await json(req); const name = str(b && b.name, 40); if (name.length < 2) return send(res, 400, { error: 'اكتب الاسم' }); if (db.prepare('SELECT COUNT(*) c FROM members WHERE office_id=? AND active=1').get(oid).c >= 30) return send(res, 400, { error: 'الحد 30 عضواً' }); const role = str(b.role, 40) || (RL ? RL[0] : 'عضو'); if (RL && !RL.includes(role)) return send(res, 400, { error: 'دور غير معتمد في هذا المكتب' }); const r = db.prepare('INSERT INTO members(office_id,name,role) VALUES(?,?,?)').run(oid, name, role); snapshot(); return send(res, 200, { id: +r.lastInsertRowid }); }
    if (hu.role === 'office_head' && (m2 = /^\/members\/(\d+)\/login$/.exec(sub))) {
      const mem = db.prepare('SELECT * FROM members WHERE id=? AND office_id=? AND active=1').get(+m2[1], oid); if (!mem) return send(res, 404, { error: 'العضو غير موجود' });
      if (m === 'DELETE') { const lu = db.prepare('SELECT id FROM users WHERE member_id=?').get(mem.id); if (lu) { db.prepare('DELETE FROM sessions WHERE user_id=?').run(lu.id); db.prepare('DELETE FROM users WHERE id=?').run(lu.id); } snapshot(); return send(res, 200, { ok: true }); }
      if (m === 'POST') { const b = await json(req); const em = b && str(b.email, 100).toLowerCase(); if (!em || !/^\S+@\S+$/.test(em) || String(b.password || '').length < 8) return send(res, 400, { error: 'بريد صحيح وكلمة مرور 8 أحرف على الأقل' });
        if (db.prepare('SELECT 1 FROM users WHERE member_id=?').get(mem.id)) return send(res, 400, { error: 'للعضو حساب بالفعل' });
        try { db.prepare('INSERT INTO users(full_name,email,role,pass,created_at,office_id,member_id) VALUES(?,?,?,?,?,?,?)').run(mem.name, em, 'office_member', hash(String(b.password)), now(), oid, mem.id); } catch { return send(res, 400, { error: 'البريد مستخدم' }); }
        await flush(); return send(res, 200, { ok: true }); }
    }
    if ((m2 = /^\/members\/(\d+)$/.exec(sub)) && m === 'PATCH') { const b = await json(req); const role = str(b && b.role, 40); if (!role || (RL && !RL.includes(role))) return send(res, 400, { error: 'دور غير معتمد' }); db.prepare('UPDATE members SET role=? WHERE id=? AND office_id=?').run(role, +m2[1], oid); snapshot(); return send(res, 200, { ok: true }); }
    if ((m2 = /^\/members\/(\d+)$/.exec(sub)) && m === 'DELETE') { db.prepare('UPDATE members SET active=0 WHERE id=? AND office_id=?').run(+m2[1], oid); { const lu = db.prepare('SELECT id FROM users WHERE member_id=? AND office_id=?').get(+m2[1], oid); if (lu) { db.prepare('DELETE FROM sessions WHERE user_id=?').run(lu.id); db.prepare('DELETE FROM users WHERE id=?').run(lu.id); } } db.prepare('UPDATE tasks SET assignee_id=NULL WHERE assignee_id=? AND office_id=?').run(+m2[1], oid); snapshot(); return send(res, 200, { ok: true }); }
    if (sub === '/tasks' && m === 'POST') {
      const b = await json(req); const title = str(b && b.title, 120); if (title.length < 3) return send(res, 400, { error: 'اكتب عنوان المهمة' });
      const due = /^\d{4}-\d{2}-\d{2}$/.test(b.due || '') ? b.due : null; const pr = PR[b.priority] ? b.priority : 'medium'; const rec = REC[b.recurrence] ? b.recurrence : 'none';
      if (rec !== 'none' && !due) return send(res, 400, { error: 'المهمة المتكررة تحتاج موعداً' });
      if (db.prepare('SELECT COUNT(*) c FROM tasks WHERE office_id=?').get(oid).c >= 500) return send(res, 400, { error: 'وصلت للحد الأقصى للمهام' });
      const r = db.prepare('INSERT INTO tasks(office_id,title,description,assignee_id,priority,status,due,progress,recurrence,created_by,created_at,for_role) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').run(oid, title, str(b.description, 600), mem(b.assignee_id), pr, 'todo', due, 0, rec, hu.full_name, now(), RL && RL.includes(b.for_role) ? b.for_role : null); snapshot(); return send(res, 200, { id: +r.lastInsertRowid });
    }
    if ((m2 = /^\/tasks\/(\d+)$/.exec(sub))) {
      const t = db.prepare('SELECT * FROM tasks WHERE id=? AND office_id=?').get(+m2[1], oid); if (!t) return send(res, 404, { error: 'غير موجودة' });
      if (m === 'DELETE') { db.prepare('DELETE FROM tasks WHERE id=?').run(t.id); db.prepare('DELETE FROM task_comments WHERE task_id=?').run(t.id); snapshot(); return send(res, 200, { ok: true }); }
      if (m === 'PATCH') {
        const b = await json(req); if (!b) return send(res, 400, {});
        const n = { ...t }; if (b.title !== undefined) n.title = str(b.title, 120) || t.title; if (b.description !== undefined) n.description = str(b.description, 600);
        if (b.assignee_id !== undefined) n.assignee_id = mem(b.assignee_id); if (b.for_role !== undefined) n.for_role = RL && RL.includes(b.for_role) ? b.for_role : null; if (PR[b.priority]) n.priority = b.priority; if (REC[b.recurrence]) n.recurrence = b.recurrence;
        if (b.due !== undefined) n.due = /^\d{4}-\d{2}-\d{2}$/.test(b.due) ? b.due : null;
        if (ST[b.status]) n.status = b.status; if (b.progress !== undefined) n.progress = Math.max(0, Math.min(100, Math.round(+b.progress) || 0));
        if (n.status === 'done') { n.progress = 100; n.done_at = t.done_at || now(); } else { n.done_at = null; if (n.status === 'todo' && b.status && t.status === 'done') n.progress = 0; }
        db.prepare('UPDATE tasks SET title=?,description=?,assignee_id=?,priority=?,status=?,due=?,progress=?,recurrence=?,done_at=?,for_role=? WHERE id=?').run(n.title, n.description, n.assignee_id, n.priority, n.status, n.due, n.progress, n.recurrence, n.done_at, n.for_role || null, t.id);
        let spawned = null;
        if (t.status !== 'done' && n.status === 'done' && n.recurrence !== 'none' && n.due) { const nd = n.recurrence === 'weekly' ? addDays(n.due, 7) : addMonth(n.due); const r = db.prepare('INSERT INTO tasks(office_id,title,description,assignee_id,priority,status,due,progress,recurrence,created_by,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(oid, n.title, n.description, n.assignee_id, n.priority, 'todo', nd, 0, n.recurrence, 'تلقائي (متكررة)', now()); spawned = { id: +r.lastInsertRowid, due: nd }; }
        snapshot(); return send(res, 200, { ok: true, spawned });
      }
    }
    if ((m2 = /^\/tasks\/(\d+)\/comments$/.exec(sub))) {
      const t = db.prepare('SELECT id FROM tasks WHERE id=? AND office_id=?').get(+m2[1], oid); if (!t) return send(res, 404, { error: 'غير موجودة' });
      if (m === 'GET') return send(res, 200, db.prepare('SELECT id,author,body,created_at FROM task_comments WHERE task_id=? AND office_id=? ORDER BY id').all(t.id, oid));
      if (m === 'POST') { const b = await json(req); const body = str(b && b.body, 500); if (!body) return send(res, 400, {}); db.prepare('INSERT INTO task_comments(task_id,office_id,author,body,created_at) VALUES(?,?,?,?,?)').run(t.id, oid, hu.full_name, body, now()); snapshot(); return send(res, 200, { ok: true }); }
    }
    const MC = cfgOf(mine);
    if (sub === '/items' && m === 'POST') {
      if (!MC) return send(res, 404, {}); const b = await json(req); const title = str(b && b.title, 160); if (title.length < 2) return send(res, 400, { error: 'اكتب العنوان' });
      if (db.prepare('SELECT COUNT(*) c FROM items WHERE office_id=?').get(oid).c >= 1000) return send(res, 400, { error: 'وصلت للحد الأقصى' });
      const kind = MC.kinds[b.kind] ? b.kind : Object.keys(MC.kinds)[0], st = MC.statuses[b.status] ? b.status : Object.keys(MC.statuses)[0];
      const r = db.prepare('INSERT INTO items(office_id,kind,title,status,date,a,b,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)').run(oid, kind, title, st, /^\d{4}-\d{2}-\d{2}$/.test(b.date || '') ? b.date : null, str(b.a, MC.long ? 600 : 80) || null, str(b.b, 60) || null, now(), now()); snapshot(); return send(res, 200, { id: +r.lastInsertRowid });
    }
    if ((m2 = /^\/items\/(\d+)$/.exec(sub))) {
      const it = MC && db.prepare('SELECT * FROM items WHERE id=? AND office_id=?').get(+m2[1], oid); if (!it) return send(res, 404, { error: 'غير موجود' });
      if (m === 'DELETE') { db.prepare('DELETE FROM items WHERE id=?').run(it.id); snapshot(); return send(res, 200, { ok: true }); }
      if (m === 'PATCH') { const b = await json(req); if (!b) return send(res, 400, {}); const n = { ...it }; if (b.title !== undefined) n.title = str(b.title, 160) || it.title; if (MC.statuses[b.status]) n.status = b.status; if (MC.kinds[b.kind]) n.kind = b.kind; if (b.date !== undefined) n.date = /^\d{4}-\d{2}-\d{2}$/.test(b.date || '') ? b.date : null; if (b.a !== undefined) n.a = str(b.a, MC.long ? 600 : 80) || null; if (b.b !== undefined) n.b = str(b.b, 60) || null;
        db.prepare('UPDATE items SET kind=?,title=?,status=?,date=?,a=?,b=?,updated_at=? WHERE id=?').run(n.kind, n.title, n.status, n.date, n.a, n.b, now(), it.id); snapshot(); return send(res, 200, { ok: true }); }
    }
    if (sub === '/settings' && m === 'POST') { const b = await json(req); if (!b) return send(res, 400, {}); const ph = String(b.head_phone || '').replace(/[^\d]/g, ''); if (b.head_phone !== undefined && ph && (ph.length < 9 || ph.length > 15)) return send(res, 400, { error: 'اكتب الرقم مع رمز الدولة، مثال 9639XXXXXXXX' }); if (b.head_phone !== undefined) db.prepare('UPDATE offices SET head_phone=? WHERE id=?').run(ph || null, oid); if (b.report_to !== undefined) db.prepare('UPDATE offices SET report_to=? WHERE id=?').run(str(b.report_to, 40) || null, oid); if (b.auto_report !== undefined) db.prepare('UPDATE offices SET auto_report=? WHERE id=?').run(b.auto_report ? 1 : 0, oid); snapshot(); return send(res, 200, { ok: true }); }
    if ((m2 = /^\/reports\/(\d+)\/shared$/.exec(sub)) && m === 'POST') { db.prepare("UPDATE reports SET status='shared', shared_at=? WHERE id=? AND office_id=?").run(now(), +m2[1], oid); snapshot(); return send(res, 200, { ok: true }); }
    const TLs = TL[mine.key] || [];
    if (sub === '/tools' && m === 'GET') return send(res, 200, { cfg: TLs, items: db.prepare("SELECT * FROM items WHERE office_id=? AND kind LIKE 't\\_%' ESCAPE '\\' ORDER BY id DESC").all(oid), queue: mine.key === 'office_media' ? taskRows(oid).filter(t => /^(طلب نشاط|طلب تغطية)/.test(t.title)) : [] });
    if (sub === '/tools' && m === 'POST') { const b = await json(req); const tl = TLs.find(x => x.k === (b && b.kind) && x.st); if (!tl) return send(res, 400, { error: 'أداة غير معروفة' }); const title = str(b.title, 160); if (title.length < 2) return send(res, 400, { error: 'اكتب العنوان' });
      if (db.prepare("SELECT COUNT(*) c FROM items WHERE office_id=?").get(oid).c >= 2000) return send(res, 400, { error: 'وصلت للحد الأقصى' });
      const st = tl.st[b.status] ? b.status : Object.keys(tl.st)[0]; const r = db.prepare('INSERT INTO items(office_id,kind,title,status,date,a,b,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)').run(oid, tl.k, title, st, /^\d{4}-\d{2}-\d{2}$/.test(b.date || '') ? b.date : null, str(b.a, 600), str(b.b, 600), now(), now()); snapshot(); return send(res, 200, { id: +r.lastInsertRowid }); }
    if ((m2 = /^\/tools\/(\d+)$/.exec(sub))) { const it = db.prepare('SELECT * FROM items WHERE id=? AND office_id=?').get(+m2[1], oid); const tl = it && TLs.find(x => x.k === it.kind); if (!tl) return send(res, 404, { error: 'غير موجود' });
      if (m === 'DELETE') { db.prepare('DELETE FROM items WHERE id=?').run(it.id); snapshot(); return send(res, 200, { ok: true }); }
      if (m === 'PATCH') { const b = await json(req); if (!b) return send(res, 400, {}); const n = { ...it }; if (b.title !== undefined) n.title = str(b.title, 160) || it.title; if (tl.st[b.status]) n.status = b.status; if (b.a !== undefined) n.a = str(b.a, 600); if (b.b !== undefined) n.b = str(b.b, 600); if (b.date !== undefined) n.date = /^\d{4}-\d{2}-\d{2}$/.test(b.date) ? b.date : null;
        db.prepare('UPDATE items SET title=?,status=?,date=?,a=?,b=?,updated_at=? WHERE id=?').run(n.title, n.status, n.date, n.a, n.b, now(), it.id); snapshot(); return send(res, 200, { ok: true }); } }
    if (sub === '/to-media' && m === 'POST') {
      const b = await json(req); const kind = b && b.kind === 'coverage' ? 'طلب تغطية إعلامية' : 'طلب نشاط'; const title = str(b && b.title, 100); if (title.length < 3) return send(res, 400, { error: 'اكتب عنوان الطلب' });
      const media = db.prepare("SELECT id FROM offices WHERE key='office_media'").get(); if (!media) return send(res, 404, { error: 'المكتب الإعلامي غير موجود' });
      const due = /^\d{4}-\d{2}-\d{2}$/.test(b.date || '') ? b.date : null;
      db.prepare('INSERT INTO tasks(office_id,title,description,priority,status,due,progress,recurrence,created_by,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)').run(media.id, kind + ': ' + title, str(b.details, 600) + '\nمن: ' + mine.name, 'medium', 'todo', due, 0, 'none', mine.name + ' · ' + hu.full_name, now()); snapshot(); return send(res, 200, { ok: true });
    }
    if ((m2 = /^\/reports\/(\d+)\/text$/.exec(sub)) && m === 'GET') { const r = db.prepare('SELECT data FROM reports WHERE id=? AND office_id=?').get(+m2[1], oid); if (!r) return send(res, 404, {}); return send(res, 200, { summary: JSON.parse(r.data).summary || '' }); }
    if ((m2 = /^\/reports\/(\d+)$/.exec(sub)) && m === 'PATCH') {
      const r = db.prepare('SELECT * FROM reports WHERE id=? AND office_id=?').get(+m2[1], oid); if (!r) return send(res, 404, { error: 'غير موجود' });
      const b = await json(req); const sm = String(b && b.summary || '').replace(/\r/g, '').trim().slice(0, 3000); if (sm.length < 5) return send(res, 400, { error: 'نص التقرير قصير' });
      const d = JSON.parse(r.data); d.summary = sm; db.prepare('UPDATE reports SET summary=?,data=? WHERE id=?').run(sm.replace(/\n+/g, ' ').slice(0, 400), JSON.stringify(d), r.id); snapshot(); return send(res, 200, { ok: true });
    }
    if (sub === '/reports' && m === 'POST') {
      const b = await json(req); const days = [7, 30, 90].includes(+b?.days) ? +b.days : 7; const end = today(), start = addDays(end, -days + 1);
      const id = await createReport(mine, 'manual', start, end, 'X-' + Date.now(), false); return send(res, 200, { id });
    }
    if ((m2 = /^\/reports\/(\d+)\/pdf$/.exec(sub)) && m === 'GET') {
      const r = db.prepare('SELECT * FROM reports WHERE id=? AND office_id=?').get(+m2[1], oid); if (!r) return send(res, 404, { error: 'غير موجود' });
      const d = JSON.parse(r.data);
      return buildReport(d, buf => send(res, 200, buf, { 'content-type': 'application/pdf', 'content-disposition': `attachment; filename="report-${r.id}.pdf"` }));
    }
    return send(res, 404, {});
  }

  function fixRoles() {
    db.prepare("DELETE FROM items WHERE kind IN ('batch_rep','batch_sup')").run();
    for (const o of db.prepare('SELECT * FROM offices').all()) { const RL = ROLES[o.key]; if (!RL) continue; db.prepare('SELECT * FROM members WHERE office_id=? ORDER BY id').all(o.id).forEach((m, i) => { if (!RL.includes(m.role)) db.prepare('UPDATE members SET role=? WHERE id=?').run(RL[RL.length > 3 ? (i % RL.length) : (i % RL.length)], m.id); }); }
  }
  function seed() {
    fixRoles();
    db.exec('CREATE TABLE IF NOT EXISTS flags(k TEXT PRIMARY KEY)');
    if (db.prepare('SELECT COUNT(*) c FROM tasks').get().c) { if (db.prepare("SELECT 1 FROM flags WHERE k='seed_v3'").get()) return;
      db.exec("DELETE FROM items; DELETE FROM tasks; DELETE FROM task_comments; DELETE FROM reports; DELETE FROM members; DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE role='office_member'); DELETE FROM users WHERE role='office_member'"); }
    db.prepare("INSERT OR IGNORE INTO flags VALUES('seed_v3')").run();
    const offs = db.prepare('SELECT * FROM offices WHERE active=1 ORDER BY id').all();
    const MB = { office_media: [['ليث', 'مصور'], ['رند', 'مصمم'], ['سيف', 'كاتب محتوى']], office_organization: [['حازم', 'المسؤول'], ['دانة', 'ممثل الكلية'], ['مالك', 'ممثل الدفعة'], ['ياسمين', 'سنة أولى']], office_archive: [['نور', 'عضو'], ['كرم', 'عضو'], ['لين', 'عضو']], office_activities: [['عمر', 'عضو'], ['هبة', 'عضو'], ['وسيم', 'عضو']], office_students: [['ريم', 'عضو'], ['باسل', 'عضو'], ['جود', 'عضو']] };
    const TK = {
      office_media: [['تصوير فعالية الترحيب بالطلاب الجدد', 'high', 'done', -9, -8, 'none'], ['تصميم بوستر ورشة الدعم النفسي', 'medium', 'done', -4, -5, 'none'], ['تغطية مسابقة البرمجة', 'high', 'doing', -2, 60, 'none'], ['منشور أسبوعي: أبرز ما أنجزته الهيئة', 'medium', 'todo', 1, 0, 'weekly'], ['مونتاج فيديو تعريفي عن الهيئة', 'low', 'todo', -3, 0, 'none']],
      office_organization: [['اجتماع تنسيقي مع ممثلي الكليات', 'high', 'done', -8, -7, 'none'], ['تحديث قائمة ممثلي الكليات', 'medium', 'done', -5, -5, 'none'], ['تكليف ممثلي الكليات بجمع احتياجات الطلاب', 'high', 'doing', -1, 40, 'none'], ['اجتماع شهري مع ممثلي الدفعات', 'medium', 'todo', 5, 0, 'monthly'], ['متابعة التزام الممثلين بالمهام', 'low', 'todo', -2, 0, 'weekly']],
      office_archive: [['أرشفة محاضر اجتماعات الفصل الأول', 'medium', 'done', -7, -6, 'none'], ['تصنيف طلبات شهادات القيد', 'high', 'done', -3, -4, 'none'], ['رقمنة نماذج التقديم', 'high', 'doing', -1, 50, 'none'], ['جرد سجلات الفصل الحالي', 'low', 'todo', 6, 0, 'monthly']],
      office_activities: [['جدولة يوم الكلية المفتوح', 'high', 'done', -6, -6, 'none'], ['حجز القاعة لورشة الدعم النفسي', 'medium', 'done', -4, -4, 'none'], ['تنسيق رحلة شهرية', 'medium', 'doing', -1, 30, 'none'], ['إعداد جدول أنشطة الشهر القادم', 'high', 'todo', 4, 0, 'monthly']],
      office_students: [['معالجة شكاوى تأخر المحاضرات', 'high', 'done', -7, -6, 'none'], ['الرد على استفسارات التسجيل', 'medium', 'done', -3, -3, 'none'], ['متابعة شكوى مخبر الحاسوب', 'high', 'doing', -1, 50, 'none'], ['تحديث دليل الإجابات الجاهزة', 'low', 'todo', 5, 0, 'weekly']]
    };
    offs.forEach(o => { const ids = (MB[o.key] || []).map(([n, r]) => +db.prepare('INSERT INTO members(office_id,name,role) VALUES(?,?,?)').run(o.id, n, r).lastInsertRowid);
      (TK[o.key] || []).forEach((t, i) => { const due = addDays(today(), t[3]); const doneAt = t[2] === 'done' ? new Date(Date.now() + t[4] * 864e5).toISOString() : null; const created = new Date(Date.now() - (12 + i) * 864e5).toISOString();
        db.prepare('INSERT INTO tasks(office_id,title,description,assignee_id,priority,status,due,progress,recurrence,created_by,created_at,done_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').run(o.id, t[0], '', ids.length ? ids[i % ids.length] : null, t[1], t[2], due, t[2] === 'done' ? 100 : t[2] === 'doing' ? 20 + (i * 17) % 60 : 0, t[5], 'بيانات تجريبية', created, doneAt); }); });
    const IT = { office_media: [['post', 'منشور ترحيب بالطلاب الجدد', 'published', -6, 'إنستغرام'], ['reel', 'ريلز جولة في الكلية', 'production', 2, 'تيك توك'], ['poster', 'بوستر مسابقة البرمجة', 'review', -1, 'إنستغرام'], ['news', 'خبر نتائج ورشة الدعم النفسي', 'idea', 5, 'فيسبوك']],
      office_organization: [['college_rep', 'ممثل كلية الحقوق', 'active', null, 'كلية الحقوق', ''], ['college_rep', 'ممثلة كلية الاقتصاد', 'active', null, 'كلية الاقتصاد', ''], ['college_rep', 'ممثل كلية الهندسة المعلوماتية', 'active', null, 'كلية الهندسة المعلوماتية', ''], ['batch_rep', 'ممثل دفعة 2023', 'active', null, 'كلية الحقوق', 'دفعة 2023'], ['batch_rep', 'ممثلة دفعة 2024', 'active', null, 'كلية الاقتصاد', 'دفعة 2024'], ['batch_sup', 'مشرف دفعة 2023', 'active', null, 'كلية الحقوق', 'دفعة 2023']],
      office_archive: [['request', 'طلب شهادة قيد', 'processing', -5, 'REF-101'], ['document', 'نموذج تقديم شهادة التخرج', 'received', 3, 'REF-102'], ['record', 'سجل أرشفة الفصل الأول', 'delivered', -10, 'REF-099'], ['request', 'طلب كشف علامات', 'processing', 1, 'REF-103']],
      office_activities: [['event', 'يوم الكلية المفتوح', 'planned', 5, 'قاعة 204', '120'], ['workshop', 'ورشة الدعم النفسي', 'confirmed', 9, 'مبنى الإرشاد', '40'], ['trip', 'رحلة تصوير شهرية', 'planned', 20, 'ريف المدينة', '25'], ['event', 'مسابقة البرمجة', 'done', -4, 'مخبر الحاسوب', '60']],
      office_students: [['solution', 'تأخر الدكتور عن المحاضرة', 'active', null, 'تُرفع الملاحظة لعميد الكلية خلال أسبوع مع تحديد المادة والموعد، ويُبلَّغ الطالب بالنتيجة.'], ['solution', 'خطأ في علامة الامتحان', 'active', null, 'يقدَّم تظلم رسمي لشؤون الطلبة خلال المدة المحددة، وتساعد الهيئة بصياغته وتتابعه.'], ['procedure', 'مشكلة في موقع التسجيل', 'draft', null, 'تُحوَّل لمركز الحاسوب مع لقطة شاشة وتوقيت المشكلة.']] };
    offs.forEach(o => (IT[o.key] || []).forEach(x => db.prepare('INSERT INTO items(office_id,kind,title,status,date,a,b,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)').run(o.id, x[0], x[1], x[2], x[3] == null ? null : addDays(today(), x[3]), x[4] || null, x[5] || null, new Date(Date.now() - (3 + x[0].length % 4) * 864e5).toISOString(), new Date(Date.now() - (3 + x[0].length % 4) * 864e5).toISOString())));
    const TI = { office_organization: [['t_minutes', 'اجتماع تنسيقي مع ممثلي الكليات', 'approved', -8, 'مراجعة جدول الفصل، توزيع المهام', 'تكليف كل ممثل بجمع احتياجات كليته'], ['t_attend', 'اجتماع تنسيقي مع ممثلي الكليات', 'counted', -8, 'حازم، دانة، مالك', '3'], ['t_follow', 'ممثل كلية الحقوق', 'wait', 2, 'كلية الحقوق', 'لم يسلّم تقرير الاحتياجات بعد']],
      office_archive: [['t_doc', 'محضر اجتماع الهيئة الأول', 'filed', -9, 'محاضر', 'DOC-001'], ['t_doc', 'نموذج طلب شهادة قيد', 'received', -2, 'نماذج', 'DOC-002'], ['t_doc', 'مراسلة مع عمادة شؤون الطلبة', 'lent', -5, 'مراسلات', 'DOC-003']],
      office_media: [['t_cal', 'منشور الترحيب بالطلاب الجدد', 'published', -6, 'إنستغرام', 'ليث'], ['t_cal', 'ريلز جولة في الكلية', 'planned', 3, 'تيك توك', 'رند'], ['t_asset', 'صور الفعالية الافتتاحية', 'ready', null, 'صورة', 'مجلد: افتتاح 2026']],
      office_activities: [['t_reg', 'سلمى أحمد', 'conf', null, 'ورشة الدعم النفسي', 'كلية الطب'], ['t_reg', 'عمر خالد', 'reg', null, 'ورشة الدعم النفسي', 'كلية الهندسة']],
      office_students: [['t_case', 'تأخر الدكتور عن المحاضرات', 'follow', 3, 'شكوى', 'رُفعت لعميد الكلية'], ['t_case', 'كيفية تقديم طلب تأجيل فصل', 'solved', null, 'استفسار', 'تم الرد بالإجراء المعتمد']] };
    for (const o of offs) for (const x of TI[o.key] || []) db.prepare('INSERT INTO items(office_id,kind,title,status,date,a,b,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)').run(o.id, x[0], x[1], x[2], x[3] == null ? null : addDays(today(), x[3]), x[4], x[5], now(), now());
    db.prepare("UPDATE offices SET head_phone='963900000000'").run(); fixRoles();
    snapshot();
  }
  return { head, tick, seed };
}
