const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ST = { new: 'جديدة', in_review: 'قيد المراجعة', forwarded: 'حوّلتها الهيئة للعمادة', resolved: 'تم الرد', published_faq: 'منشورة في الأسئلة الشائعة' };
const RST = { pending: 'قيد الانتظار', approved: 'موافق عليه', assigned: 'تم التكليف', completed: 'تمت التغطية' };
const ESTAT = { upcoming: 'قادمة', ongoing: 'جارية', completed: 'انتهت', cancelled: 'ملغاة' };
const ROLE = { office_head: 'رئيس مكتب', super_admin: 'مدير', media_editor: 'محرر إعلامي', coordinator: 'منسق', office_media: 'رئيس مكتب الإعلام', office_organization: 'رئيس مكتب التنظيم', office_activities: 'رئيس مكتب الأنشطة', office_archive: 'رئيس مكتب الأرشيف', office_students: 'رئيس مكتب قضايا الطلبة' };
const cur = () => meta.me || meta.head;
const covOK = () => !!cur();
const MONTHS = ['كانون الثاني', 'شباط', 'آذار', 'نيسان', 'أيار', 'حزيران', 'تموز', 'آب', 'أيلول', 'تشرين الأول', 'تشرين الثاني', 'كانون الأول'];
const DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
let meta = { faculties: [], categories: {}, coverage: [], me: null };
const api = async (p, o = {}) => { const r = await fetch(p, { credentials: 'same-origin', ...o, headers: { ...(o.body && !(o.body instanceof Blob) ? { 'content-type': 'application/json' } : {}), ...(o.headers || {}) }, body: o.body && !(o.body instanceof Blob) ? JSON.stringify(o.body) : o.body }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'حدث خطأ'); return j; };
const fmtD = s => { const d = new Date(s); return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`; };
const fmtT = s => new Date(s).toLocaleTimeString('ar-SY', { hour: '2-digit', minute: '2-digit' });
const loc = s => { const d = new Date(s); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
const opts = (arr, sel) => arr.map(x => `<option ${x === sel ? 'selected' : ''}>${esc(x)}</option>`).join('');
const bars = rows => { const mx = Math.max(1, ...rows.map(r => r.c)); return `<div class="bars">${rows.map(r => `<div class="b"><span>${esc(r.k)}</span><div style="width:${r.c / mx * 55}%"></div><b>${r.c}</b></div>`).join('') || '<p class="tg">لا بيانات</p>'}</div>`; };
const flash = (el, t, ok) => el.innerHTML = t ? `<div class="msg ${ok ? 'ok' : 'err'}">${esc(t)}</div>` : '';

// ---------- pages ----------
const IC = {
  home: '<path d="M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10"/>',
  voice: '<path d="M3 11v2a1 1 0 001 1h3l6 4V6L7 10H4a1 1 0 00-1 1zM17 8a5 5 0 010 8M19.5 5.5a9 9 0 010 13"/>',
  chat: '<path d="M21 12a8 8 0 01-11.6 7.1L4 20l1-4.6A8 8 0 1121 12zM9 11h6M9 14h4"/>',
  cal: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18M8 14h2M12 14h2M16 14h.01"/>',
  cam: '<path d="M4 8h3l2-3h6l2 3h3a1 1 0 011 1v9a1 1 0 01-1 1H4a1 1 0 01-1-1V9a1 1 0 011-1z"/><circle cx="12" cy="13" r="3.5"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.01"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  pin: '<path d="M12 21s7-6 7-11a7 7 0 00-14 0c0 5 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  news: '<path d="M5 4h12a2 2 0 012 2v14H7a2 2 0 01-2-2zM9 8h6M9 12h6M9 16h4"/>',
  film: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4"/>',
  brush: '<path d="M4 20c3 0 5-1 5-4a3 3 0 00-3-3c-2 0-3 2-3 4 0 1 0 3 1 3zM9 14L20 3l1 1-11 11"/>',
  star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
  check: '<path d="M5 12l5 5 9-10"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>',
  down: '<path d="M12 4v12M6 11l6 6 6-6M5 21h14"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  arrow: '<path d="M19 12H5M11 6l-6 6 6 6"/>'
};
const ico = (n, s) => `<svg class="i" viewBox="0 0 24 24"${s ? ` style="width:${s}px;height:${s}px"` : ''}>${IC[n] || ''}</svg>`;
const COVI = { 'تصوير فوتوغرافي': 'cam', 'فيديو ريلز': 'film', 'خبر صحفي': 'news', 'تصميم بوستر': 'brush' };
// display-only labels; stored values stay unchanged
const COVL = { 'فيديو ريلز': 'فيديو قصير', 'تصميم بوستر': 'ملصق إعلاني' };
const covChip = c => `<span>${ico(COVI[c] || 'star', 15)}${esc(c)}</span>`;
const LOGO = () => meta.logo || '/logo.png';

function shell(html, route) {
  const L = [['#/', 'الرئيسية', 'home'], ['#/voice', 'صوت الطالب', 'voice'], ['#/faq', 'أنت تسأل', 'chat'], ['#/ask', 'اسأل الهيئة', 'star'], ['#/calendar', 'الرزنامة', 'cal'], ['#/media', 'صور وفيديو', 'cam'], ['#/about', 'عن المنصة', 'info']];
  const Lv = L.concat(meta.head ? [['#/office', 'مكتبي', 'user']] : []);
  const B = [L[0], L[1], L[4], L[5], L[3]].filter(Boolean);
  const adm = ['#/admin', meta.me ? 'لوحة الهيئة' : 'دخول الهيئة', 'shield'];
  $('#app').innerHTML = `<header class="top"><div class="bar"><a class="logo" href="#/"><img src="${esc(LOGO())}" alt=""><div><b>الهيئة الطلابية</b><small>جامعة الزيتونة الدولية</small></div></a>
  <nav class="dt">${Lv.concat([adm]).map(([h, t, i]) => `<a href="${h}" class="${route === h ? 'on' : ''}">${ico(i)}${t}</a>`).join('')}</nav>
  <div class="hb"><a href="#/about" aria-label="عن المنصة">${ico('info')}</a><a href="#/admin" aria-label="الهيئة الطلابية">${ico('shield')}</a><a href="/manage" class="lk" aria-label="دخول مكتب الإعلام" title="دخول مكتب الإعلام">${ico('lock')}</a></div></div></header>
  ${meta.demo ? `<div class="demo">${ico('info', 16)} نسخة تجريبية: الأرقام والبيانات للتجربة فقط. لا ترسل معلومات شخصية حقيقية حتى الإطلاق.</div>` : ''}<main>${html}<p class="fnote">منصة الهيئة الطلابية – جامعة الزيتونة الدولية. منصة طلابية، لا تمثّل إدارة الجامعة.</p></main><nav class="bt">${B.map(([h, t, i]) => `<a href="${h}" class="${route === h ? 'on' : ''}">${ico(i)}${t}</a>`).join('')}</nav>`;
  document.querySelector('meta[name=theme-color]').content = '#0f7a3a';
}
const greet = () => { const h = new Date().getHours(); return h < 5 ? 'سهر الليل' : h < 12 ? 'صباح الخير' : h < 17 ? 'نهارك سعيد' : h < 21 ? 'مساء الخير' : 'ليلة هادئة'; };
const countUp = (el, to) => { const t0 = performance.now(); const f = t => { const k = Math.min(1, (t - t0) / 900); el.textContent = Math.round(to * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(f); }; requestAnimationFrame(f); };
const dayLabel = s => { const d = new Date(s), t = new Date(); const df = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - new Date(t.getFullYear(), t.getMonth(), t.getDate())) / 864e5); return df === 0 ? 'اليوم' : df === 1 ? 'غداً' : df === 2 ? 'بعد غد' : df < 0 ? fmtD(s) : `بعد ${df} أيام`; };
let tick = null;

async function mediaPage() {
  const evs = await api('/api/gal/events').catch(() => []);
  shell(`<section class="hero"><div class="hi">${ico('cam', 16)} صور وفيديو الفعاليات</div><h1>شارك فعالياتك مع الهيئة</h1><p>اختار فعاليتك، ارفع صورك ومقاطعك، واكتب اسمك. تُرسَل الصور إلى مكتب الإعلام في الهيئة فقط، ولا تُنشر أي صورة لأي جهة خارج المكتب.</p></section>
  ${evs.length ? `<div class="grid">${evs.map(e => `<a class="tile" href="${esc(e.link)}"><div class="ic">${ico('cam')}</div><b>${esc(e.title)}</b><span>${esc(e.subtitle || '')}${e.date ? ' · ' + fmtD(e.date) : ''}</span><span class="tg">${e.open === false ? 'الرفع مقفول' : 'الرفع مفتوح'}</span></a>`).join('')}</div>` : `<div class="card"><p style="margin:0">ما في فعالية مفتوحة حالياً. أول فعالية بتطلع هون برابطها.</p></div>`}
  <p class="tg" style="margin-top:14px">الصور بتنزل بدقتها الأصلية، والمقاطع بتنضغط تلقائياً للجودة الأعلى اللي بتسمح فيها المساحة.</p>`, '#/media');
}

async function home() {
  clearInterval(tick);
  const [evAll, pulse, faqs, cov] = await Promise.all([api('/api/events'), api('/api/pulse'), api('/api/faq?q='), Promise.resolve({ items: [] })]);
  const ev = evAll.filter(e => e.status !== 'cancelled' && new Date(e.end_time) >= new Date());
  const nx = ev[0], strip = ev.slice(0, 8), upcCov = cov.items.filter(i => i.status !== 'completed' && new Date(i.event_date) >= new Date()).slice(-3).reverse();
  const hints = ['كشف علامات', 'تسجيل المواد', 'الدوام', 'مكتبة'];
  shell(`<section class="hero"><img class="hl" src="${esc(LOGO())}" alt="شعار الهيئة الطلابية"><div class="hi">${ico('star', 16)} ${greet()}</div><h1>بوابة الهيئة الطلابية</h1>
    <p>يصل صوتك إلى الهيئة الطلابية دون الكشف عن هويتك، وفعاليات الجامعة في مكان واحد، وأخبار الهيئة وتغطياتها.</p>
    <div class="ask"><input id="ask" placeholder="اسأل أي شيء: كشف علامات، تسجيل، فعالية..." autocomplete="off"><button aria-label="بحث">${ico('search')}</button></div>
    <div class="chips">${hints.map(h => `<button data-h="${h}">${h}</button>`).join('')}<a href="#/about">ما فائدة المنصة؟</a></div><div id="ans"></div></section>
  <div class="nxt">${nx ? `<div class="cd"><small>${ico('clock', 15)} الفعالية القادمة · ${dayLabel(nx.start_time)}</small><h3>${esc(nx.title)}</h3><div class="meta">${ico('pin', 14)} ${esc(nx.location || '')} · ${fmtD(nx.start_time)} ${fmtT(nx.start_time)}</div>
    <div class="tm" id="tm"><div><b>0</b><span>ثانية</span></div><div><b>0</b><span>دقيقة</span></div><div><b>0</b><span>ساعة</span></div><div><b>0</b><span>يوم</span></div></div>
    <a class="btn sm" style="margin-top:8px" href="/api/events/${nx.id}.ics">${ico('down', 15)} أضفها لتقويمي</a></div>` : `<div class="cd"><small>الفعالية القادمة</small><h3>لا فعاليات مجدولة</h3><div class="meta">تابع الرزنامة قريباً.</div></div>`}
    <div class="pulse"><div><b data-n="${pulse.tickets}">0</b><span>رسالة وصلت للهيئة</span></div><div><b data-n="${pulse.answered}">0</b><span>تم الرد عليها</span></div><div><b data-n="${pulse.events}">0</b><span>فعالية قادمة</span></div><div><b data-n="${pulse.covered}">0</b><span>فعالية تمت تغطيتها</span></div></div></div>
  <h2>${ico('cal')} هذا الأسبوع في الجامعة <small><a href="#/calendar">كل الرزنامة</a></small></h2>
  <div class="strip">${strip.map(e => { const d = new Date(e.start_time); return `<a class="sc" href="#/calendar"><div class="dd"><div class="date"><b>${d.getDate()}</b><small>${MONTHS[d.getMonth()]}</small></div><div><b>${esc(e.title)}</b><div class="meta">${dayLabel(e.start_time)} · ${fmtT(e.start_time)}</div></div></div><div class="meta">${ico('pin', 14)} ${esc(e.location || '')}</div><p>${esc(e.description || '')}</p></a>`; }).join('') || '<div class="empty" style="flex:1">لا فعاليات قادمة حالياً.</div>'}</div>
  ${faqs.length ? `<h2>${ico('chat')} آخر ما أجابت عليه الهيئة <small><a href="#/faq">كل الأسئلة</a></small></h2><div class="strip">${faqs.slice(0, 6).map(x => `<a class="sc qa" href="#/faq"><b>${esc(x.question)}</b><p>${esc(x.answer)}</p></a>`).join('')}</div>` : ''}
  ${upcCov.length ? `<h2>${ico('cam')} تغطيات المكتب الإعلامي قريباً <small><a href="#/request">لوحة التغطية</a></small></h2><div class="strip">${upcCov.map(i => `<a class="sc" href="#/request"><b>${esc(i.event_name)}</b><div class="meta">${esc(i.organizer)} · ${dayLabel(i.event_date)}</div><div class="tp" style="margin-top:8px">${i.types.map(covChip).join('')}</div></a>`).join('')}</div>` : ''}
  <h2>ماذا تريد أن تفعل؟</h2><div class="grid">
  <a class="tile" href="#/media"><div class="ic">${ico('cam')}</div><b>صور وفيديو الفعاليات</b><span>ارفع صورك ومقاطعك من الفعالية — تُرسَل إلى مكتب الإعلام في الهيئة.</span></a>
  <a class="tile" href="#/voice"><div class="ic">${ico('voice')}</div><b>صوت الطالب</b><span>استفسار أو اقتراح أو شكوى بدون كشف هويتك، وتتابعها برقم التذكرة.</span></a>
  <a class="tile" href="#/faq"><div class="ic">${ico('chat')}</div><b>أنت تسأل والهيئة تجيب</b><span>أرشيف الأسئلة وردود الهيئة الطلابية.</span></a>
  <a class="tile" href="#/calendar"><div class="ic">${ico('cal')}</div><b>رزنامة الفعاليات</b><span>اعرف ما يجري وأضفه لتقويم هاتفك.</span></a>
  ${covOK() ? `<a class="tile" href="#/request"><div class="ic">${ico('cam')}</div><b>طلب تغطية إعلامية</b><span>للكليات والنوادي: تصوير، فيديو قصير، خبر، ملصق إعلاني.</span></a>` : ''}</div>
  <p class="tg" style="margin-top:18px"><a href="#" id="inst">تثبيت التطبيق على الهاتف</a></p>`, '#/');
  document.querySelectorAll('.pulse b').forEach(b => countUp(b, +b.dataset.n));
  if (nx) { const tm = $('#tm'); const u = () => { let s = Math.max(0, Math.floor((new Date(nx.start_time) - Date.now()) / 1000)); const v = [s % 60, Math.floor(s / 60) % 60, Math.floor(s / 3600) % 24, Math.floor(s / 86400)]; tm.querySelectorAll('b').forEach((b, i) => b.textContent = v[i]); }; u(); tick = setInterval(() => { if (!$('#tm')) return clearInterval(tick); u(); }, 1000); }
  const doAsk = async q => {
    q = q.trim(); const box = $('#ans'); if (q.length < 2) { box.innerHTML = ''; return; }
    const [f, e] = await Promise.all([api('/api/faq?q=' + encodeURIComponent(q)), Promise.resolve(evAll.filter(x => (x.title + x.description + x.location + x.organizer).includes(q)))]);
    const items = [...f.slice(0, 3).map(x => `<a href="#/faq"><small>${ico('chat', 14)} جواب الهيئة</small><b>${esc(x.question)}</b><span class="tg">${esc(x.answer.slice(0, 110))}…</span></a>`), ...e.slice(0, 2).map(x => `<a href="#/calendar"><small>${ico('cal', 14)} فعالية · ${dayLabel(x.start_time)}</small><b>${esc(x.title)}</b></a>`)];
    box.innerHTML = `<div class="ans">${items.join('') || `<a href="#/voice"><small>${ico('voice', 14)} ما لقينا جواب جاهز</small><b>أرسل سؤالك للهيئة بدون ما تعرّف عن نفسك ←</b></a>`}</div>`;
  };
  let tmo; $('#ask').oninput = e => { clearTimeout(tmo); tmo = setTimeout(() => doAsk(e.target.value), 250); };
  document.querySelectorAll('.chips button').forEach(b => b.onclick = () => { $('#ask').value = b.dataset.h; doAsk(b.dataset.h); });
  const i = $('#inst'); if (i) i.onclick = e => { e.preventDefault(); if (window._ip) window._ip.prompt(); else alert('من قائمة المتصفح اختر «إضافة إلى الشاشة الرئيسية»'); };
}

async function request() {
  if (!covOK()) return headsLogin('صفحة التغطية لرؤساء المكاتب فقط. سجّل الدخول بحسابك.');
  const tab = request.tab || 'board'; const cov = await api('/api/coverage'); const S = cov.stats;
  const min = loc(Date.now() + 72 * 36e5);
  const tabs = `<div class="tabs">${[['board', 'لوحة التغطية', 'cam'], ['new', 'طلب جديد', 'plus'], ['track', 'طلباتي', 'search']].map(([k, t, i]) => `<button data-t="${k}" class="${tab === k ? 'on' : ''}">${ico(i, 16)}${t}</button>`).join('')}</div>`;
  let body = '';
  if (tab === 'board') {
    const f = request.f || 'all'; const list = cov.items.filter(i => f === 'all' || (f === 'done' ? i.status === 'completed' : i.status !== 'completed'));
    const st = { approved: 1, assigned: 2, completed: 3 };
    body = `<div class="kpis"><div><b>${S.total}</b><span>طلب مُقدَّم</span></div><div><b>${S.completed}</b><span>تمت تغطيتها</span></div><div><b>${S.upcoming}</b><span>قادمة</span></div><div><b>${S.pending}</b><span>بانتظار المراجعة</span></div></div>
    <div class="tabs" style="margin-top:16px">${[['all', 'الكل'], ['up', 'القادمة'], ['done', 'المنجزة']].map(([k, t]) => `<button data-f="${k}" class="${f === k ? 'on' : ''}">${t}</button>`).join('')}</div>
    <div class="cv">${list.map(i => { const d = new Date(i.event_date); return `<div class="cvc"><div class="top"><div class="date"><b>${d.getDate()}</b><small>${MONTHS[d.getMonth()]}</small></div><div style="flex:1"><h3>${esc(i.event_name)}</h3><div class="meta">${esc(i.organizer)} · ${ico('pin', 13)} ${esc(i.location || '')}</div></div></div>
    <div class="tp">${i.types.map(covChip).join('')}</div><div class="pipe">${[1, 2, 3].map(n => `<i class="${n <= st[i.status] ? 'd' : ''}"></i>`).join('')}</div>
    <div class="who"><span class="badge ${i.status}">${RST[i.status]}</span>${i.member ? `<span class="av">${esc(i.member[0])}</span>المكلّف: ${esc(i.member)}` : '<span>بانتظار تكليف مصوّر/محرر</span>'}</div></div>`; }).join('') || '<div class="empty" style="grid-column:1/-1">لا شيء هنا بعد.</div>'}</div>
    <h2>كيف يعمل الطلب؟</h2><div class="rules"><div><b>قدّم الطلب</b><span>اسم الفعالية والموعد ونوع التغطية.</span></div><div><b>موافقة الهيئة</b><span>يراجع المكتب الإعلامي في الهيئة الطلابية الطلب خلال يومين.</span></div><div><b>تكليف فريق</b><span>يُكلَّف مصوّر أو محرر ويتواصل معك.</span></div><div><b>تُنشر التغطية</b><span>صور وفيديو وخبر على صفحات الهيئة الطلابية.</span></div></div>
    <div style="text-align:center;margin-top:22px"><button class="btn gold" data-t="new">${ico('plus')} قدّم طلب تغطية</button></div>`;
  } else if (tab === 'new') {
    body = `<div class="alert72"><b>72</b><span>ساعة على الأقل بين تقديم الطلب وموعد الفعالية. الطلبات الأقرب لا تُقبل.</span></div>
  <form class="card" id="f"><label>اسم الفعالية</label><input name="event_name" required maxlength="150"><div class="row"><div><label>الجهة المنظمة</label><input name="organizer_name" required></div><div><label>هاتف المسؤول</label><input name="organizer_phone" type="tel" dir="ltr" required></div></div>
  <div class="row"><div><label>موعد الفعالية</label><input type="datetime-local" name="event_date" min="${min}" required></div><div><label>المكان</label><input name="location"></div></div>
  <div id="warn" class="tg"></div><label>نوع التغطية</label><div class="chk">${meta.coverage.map(c => `<label><input type="checkbox" name="cov" value="${esc(c)}">${ico(COVI[c] || 'star', 16)} ${esc(COVL[c] || c)}</label>`).join('')}</div>
  <label>ملاحظات</label><textarea name="notes" maxlength="1000" style="min-height:80px"></textarea><input class="hp" name="website" tabindex="-1" autocomplete="off"><div id="m"></div><button class="btn" style="margin-top:14px">إرسال الطلب</button></form>`;
  } else { const mine = await api('/api/requests/mine'); body = mine.map(r => `<div class="card"><b>${esc(r.event_name)}</b> <span class="badge ${r.approval_status}">${RST[r.approval_status]}</span> <span class="tg" dir="ltr">${esc(r.tracking)}</span><div class="meta">${fmtD(r.event_date)} ${fmtT(r.event_date)}</div></div>`).join('') || '<div class="empty">لم تقدّم أي طلب بعد.</div>'; }
  shell(`<h1>التغطية الإعلامية</h1><p class="sub">${esc(cur().full_name)} · ${ROLE[cur().role]} · <a href="#" id="lo">خروج</a> · <a href="#" id="pw2">تغيير كلمة المرور</a><br>تابع التغطيات وقدّم طلباتك.</p>${tabs}${body}`, '#/request');
  $('#lo').onclick = async e => { e.preventDefault(); await api(meta.head ? '/api/heads/logout' : '/api/logout', { method: 'POST' }); meta.me = null; meta.head = null; location.hash = '#/'; route(); };
  $('#pw2').onclick = async e => { e.preventDefault(); const p = prompt('كلمة المرور الجديدة (8 أحرف على الأقل)'); if (p) try { await api(meta.head ? '/api/heads/password' : '/api/password', { method: 'POST', body: { password: p } }); alert('تم'); } catch (er) { alert(er.message); } };
  document.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { request.tab = b.dataset.t; request(); });
  document.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { request.f = b.dataset.f; request(); });
  if (tab === 'new') { const f = $('#f'); f.event_date.oninput = () => { const h = (new Date(f.event_date.value) - Date.now()) / 36e5; $('#warn').textContent = h < 72 ? `الموعد بعد ${Math.max(0, Math.floor(h))} ساعة فقط، لا يقبل الطلب` : ''; };
    f.onsubmit = async e => { e.preventDefault(); const fd = new FormData(f); const b = { event_name: fd.get('event_name'), organizer_name: fd.get('organizer_name'), organizer_phone: fd.get('organizer_phone'), event_date: new Date(fd.get('event_date')).toISOString(), location: fd.get('location'), notes: fd.get('notes'), website: fd.get('website'), coverage_types: fd.getAll('cov') }; try { const r = await api('/api/requests', { method: 'POST', body: b }); shell(`<h1>استلمنا طلبك</h1><div class="card"><p>رقم المتابعة:</p><div class="tk">${esc(r.tracking)}</div><p class="tg">سيتواصل معك المكتب الإعلامي على الرقم الذي أدخلته. تجد طلبك في تبويب «طلباتي».</p><button class="btn alt" id="bk">العودة للوحة التغطية</button></div>`, '#/request'); request.tab = 'board'; $('#bk').onclick = () => request(); } catch (er) { flash($('#m'), er.message); } }; }
}

function about() {
  const B = [['voice', 'صوتك بدون خوف', 'ترسل استفساراً أو اقتراحاً أو شكوى بدون اسم. تأخذ رقم تذكرة وتتابع الرد بنفسك.'], ['chat', 'أجوبة الهيئة في مكان واحد', 'كل سؤال يُجاب عنه ويُنشر (دون هوية صاحبه)، فلا حاجة إلى تكرار السؤال.'], ['cal', 'كل الفعاليات في مكان واحد', 'رزنامة الجامعة والكليات والنوادي، مع تذكير وإضافة إلى تقويم هاتفك بضغطة واحدة.'], ['cam', 'صور وفيديو الفعاليات', 'ارفع صورك ومقاطعك من فعاليات الهيئة، وتُرسَل مباشرة إلى مكتب الإعلام.']];
  shell(`<section class="hero"><div class="hi">${ico('info', 16)} عن المنصة</div><h1>لماذا هذه البوابة؟</h1><p>منصة تديرها الهيئة الطلابية في جامعة الزيتونة الدولية، وليست إدارة الجامعة. مكان واحد يسمع فيه الطالب صوته، ويعرف ما يجري، ويشاهد تغطية فعالياته.</p><a class="btn gold" href="#/voice">${ico('voice')} أرسل رسالتك الآن</a></section>
  <h2>${ico('star')} ماذا تستفيد؟</h2><div class="ab">${B.map(([i, t, d]) => `<div class="tile"><div class="ic">${ico(i)}</div><b>${t}</b><span>${d}</span></div>`).join('')}</div>
  <h2>${ico('check')} كيف تشتغل؟ خطوة بخطوة</h2><div class="card"><div class="tl">
  <div><b>1. اكتب رسالتك</b>اختر النوع والكلية. المنصة تقترح عليك النوع وتدلك إذا السؤال مجاب سابقاً.</div>
  <div><b>2. احفظ رقم التذكرة</b>هو مفتاحك الوحيد. ما نطلب اسمك ولا رقمك.</div>
  <div><b>3. الهيئة الطلابية تراجع</b>وإذا تطلّب الأمر، تتابعها الهيئة مع العمادة أو الكلية المعنية.</div>
  <div><b>4. يصلك رد الهيئة</b>تتابعه من صفحة التتبّع، وإذا يهم الجميع يُنشر في «أنت تسأل».</div></div></div>
  <h2>${ico('lock')} وعدنا بخصوصيتك</h2><div class="card"><ul style="margin:0;padding-inline-start:20px"><li>الإرسال مجهول افتراضياً: لا نطلب اسمك ولا حسابك. وسيلة التواصل اختيارية.</li><li>عند الإطلاق سنعلن بوضوح من يدير الخادم وقاعدة البيانات ومن يصله تنبيه الرسائل، وما يظهر لكل جهة.</li><li>الأسئلة المنشورة تظهر بدون أي معلومة عن صاحبها.</li><li>الحماية من الإزعاج تعمل تلقائياً بدون جمع هويتك.</li></ul></div>
  <h2>${ico('cam')} صور وفيديو الفعاليات</h2><div class="card"><p style="margin-top:0">لكل فعالية رابط خاص يُفتح من الهاتف دون تطبيق أو حساب: يرفع الطالب صوره ومقاطعه، وتُرسَل الصور إلى مكتب الإعلام في الهيئة فقط، ولا تُنشر أي صورة لأي جهة خارج المكتب.</p><a class="btn sm alt" href="#/media">استعرض فعاليات الهيئة</a></div>
  <h2>أسئلة سريعة</h2>${[['هل يعرف أحد أني أنا صاحب الرسالة؟', 'لا. لا يُطلب اسم ولا حساب، ويظهر لك رقم التذكرة فقط.'], ['ماذا لو نسيت رقم التذكرة؟', 'احفظه في صورة أو رسالة لنفسك. بدونه لا يمكن ربط الرسالة بك، وهذا لحمايتك.'], ['كم يأخذ الرد؟', 'عادة خلال أيام العمل. الحالة تتحدث على صفحة التتبّع: وصلت، قيد المراجعة، تم التحويل، تم الرد.'], ['هل أقدر أثبّت المنصة كتطبيق؟', 'نعم، عبر «إضافة إلى الشاشة الرئيسية» في المتصفح. تعمل كتطبيق عادي.']].map(([q, a]) => `<details class="card faq"><summary>${q}</summary><p>${a}</p></details>`).join('')}`, '#/about');
}

const evCard = e => { const d = new Date(e.start_time); return `<div class="card ev"><div class="date"><b>${d.getDate()}</b><small>${MONTHS[d.getMonth()]}</small></div><div style="flex:1"><b>${esc(e.title)}</b> ${e.status !== 'upcoming' ? `<span class="badge ${e.status}">${ESTAT[e.status]}</span>` : ''}<div class="meta">${DAYS[d.getDay()]} · ${fmtT(e.start_time)} – ${fmtT(e.end_time)} · ${esc(e.location)} · ${esc(e.faculty)}${e.organizer ? ' · ' + esc(e.organizer) : ''}</div><p style="margin:6px 0">${esc(e.description)}</p>${e.poster_url ? `<img class="poster" src="${esc(e.poster_url)}" alt="">` : ''}<div class="row" style="margin-top:8px"><a class="btn sm alt" href="/api/events/${e.id}.ics">＋ أضف إلى تقويمي</a>${e.registration_url ? `<a class="btn sm" target="_blank" rel="noopener" href="${esc(e.registration_url)}">التسجيل</a>` : ''}</div></div></div>`; };
const bindEv = () => {};

function voice() {
  shell(`<h1>صوت الطالب</h1><p class="sub">رسالتك تصل للهيئة الطلابية، وليس لإدارة الجامعة. الإرسال مجهول افتراضياً.</p>
  <form class="card" id="f"><div class="row"><div><label>نوع الرسالة</label><select name="category">${Object.entries(meta.categories).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
  <div><label>الكلية</label><select name="faculty">${opts(meta.faculties)}</select></div><div><label>السنة الدراسية</label><select name="academic_year">${[1, 2, 3, 4, 5, 6].map(n => `<option>${n}</option>`).join('')}</select></div></div>
  <label>رسالتك</label><textarea name="message" required minlength="10" maxlength="3000" placeholder="اكتب بوضوح ما تريد إيصاله..."></textarea>
  <div class="chk"><label><input type="checkbox" name="anon" checked> إرسال مجهول</label></div>
  <div id="ci" hidden><label>وسيلة تواصل (اختياري، يراها فريق الهيئة الطلابية في لوحة الإدارة)</label><input name="contact_info" maxlength="120"></div>
  <input class="hp" name="website" tabindex="-1" autocomplete="off"><div id="m"></div><button class="btn" style="margin-top:12px">إرسال</button></form>
  <div class="card"><b>تتبّع تذكرة</b><div class="row" style="margin-top:6px"><input id="tn" placeholder="مثال: ZU-2026-0004-A1B2" dir="ltr"><button class="btn alt" id="tb" style="flex:0">تتبّع</button></div></div>`, '#/voice');
  const KW = { complaint: ['شكوى', 'مشكلة', 'ظلم', 'سيء', 'تأخر', 'مخالفة', 'إهمال', 'غير عادل'], suggestion: ['اقترح', 'أقترح', 'نقترح', 'أتمنى', 'فكرة', 'ممكن', 'يفضل', 'بدنا'], technical: ['الموقع', 'التطبيق', 'الإنترنت', 'الانترنت', 'حسابي', 'كلمة المرور', 'الدخول', 'المنصة', 'لا يعمل'], inquiry: ['كيف', 'متى', 'أين', 'هل', 'كم', 'شو', 'وين', '؟'] };
  const hintEl = document.createElement('div'); $('#f textarea').after(hintEl); let ht;
  $('#f textarea').addEventListener('input', e => { clearTimeout(ht); ht = setTimeout(async () => { const t = e.target.value; if (t.length < 12) { hintEl.innerHTML = ''; return; }
    let best = null, bn = 0; for (const [k, w] of Object.entries(KW)) { const n = w.filter(x => t.includes(x)).length; if (n > bn) { bn = n; best = k; } }
    if (best && f.category.value !== best) { f.category.value = best; }
    const words = [...new Set(t.replace(/[^\u0600-\u06FFa-zA-Z0-9 ]/g, ' ').split(/\s+/).filter(w => w.length >= 4))].sort((a, b) => b.length - a.length).slice(0, 3);
    const seen = new Map(); for (const w of words) { try { (await api('/api/faq?q=' + encodeURIComponent(w))).forEach(x => seen.set(x.ticket_number, x)); } catch {} }
    const m = [...seen.values()].slice(0, 2);
    hintEl.innerHTML = (best && bn ? `<div class="hint">${ico('star', 18)}<div>اقتراح ذكي: صنّفنا رسالتك «${esc(meta.categories[best])}». يمكنك تغييره.</div></div>` : '') + (m.length ? `<div class="hint">${ico('chat', 18)}<div>ربما سؤالك مجاب سابقاً:${m.map(x => `<a href="#/faq">${esc(x.question)}</a>`).join('')}</div></div>` : ''); }, 600); });
  const f = $('#f'); f.anon.onchange = () => $('#ci').hidden = f.anon.checked; $('#tb').onclick = () => location.hash = '#/track/' + encodeURIComponent($('#tn').value.trim());
  f.onsubmit = async e => { e.preventDefault(); const b = Object.fromEntries(new FormData(f)); b.is_anonymous = f.anon.checked; delete b.anon; try { const r = await api('/api/tickets', { method: 'POST', body: b }); shell(`<h1>وصلت رسالتك</h1><div class="card"><p>احتفظ برقم التذكرة لمتابعتها دون كشف هويتك:</p><div class="tk">${esc(r.ticket_number)}</div><p class="tg">لن يظهر الرقم مرة ثانية. صوّر الشاشة أو انسخه.</p><a class="btn" href="#/track/${encodeURIComponent(r.ticket_number)}">تتبّع الآن</a></div>`, '#/voice'); } catch (er) { flash($('#m'), er.message); } };
}
async function track(n) {
  let body; try { const t = await api('/api/track?n=' + encodeURIComponent(n)); const order = ['new', 'in_review', 'forwarded', 'resolved']; const idx = Math.max(0, order.indexOf(t.status === 'published_faq' ? 'resolved' : t.status));
    body = `<div class="card"><div class="tk">${esc(t.ticket_number)}</div> <span class="badge ${t.status}">${ST[t.status]}</span><div class="meta">${esc(meta.categories[t.category] || '')} · ${esc(t.faculty)} · أُرسلت ${fmtD(t.created_at)}</div>
    <div class="steps">${['وصلت', 'قيد المراجعة', 'حوّلتها الهيئة للعمادة', 'تم الرد'].map((s, i) => `<div class="${i <= idx ? 'd' : ''}">${s}</div>`).join('')}</div>${t.official_reply ? `<h2>رد الهيئة</h2><p style="white-space:pre-wrap">${esc(t.official_reply)}</p>` : '<p class="tg">لم يصدر رد بعد.</p>'}</div>`;
  } catch (e) { body = `<div class="msg err">${esc(e.message)}</div>`; }
  shell(`<h1>تتبّع التذكرة</h1>${body}<a class="btn alt" href="#/voice">رسالة جديدة</a>`, '#/voice');
}
async function faq() {
  shell(`<h1>أنت تسأل والهيئة تجيب</h1><p class="sub">أسئلة وردود من الهيئة الطلابية.</p><input id="q" placeholder="ابحث في الأسئلة..."><div id="l" style="margin-top:12px"></div>`, '#/faq');
  const load = async () => { const r = await api('/api/faq?q=' + encodeURIComponent($('#q').value)); $('#l').innerHTML = r.map(x => `<details class="card faq"><summary>${esc(x.question)}</summary><p>${esc(x.answer)}</p><div class="meta">${esc(x.faculty)} · ${esc(meta.categories[x.category] || '')}</div></details>`).join('') || '<p class="sub">لا نتائج.</p>'; };
  let tm; $('#q').oninput = () => { clearTimeout(tm); tm = setTimeout(load, 250); }; load();
}
let calState = { y: new Date().getFullYear(), m: new Date().getMonth(), fac: '', view: 'month' };
async function calendar() {
  const all = await api('/api/events'); const ev = all.filter(e => !calState.fac || e.faculty === calState.fac || e.faculty === 'عام');
  const { y, m } = calState; const first = new Date(y, m, 1), start = new Date(y, m, 1 - first.getDay());
  let grid = DAYS.map(d => `<div class="h">${d.slice(0, 3)}</div>`).join(''); const today = new Date().toDateString();
  for (let i = 0; i < 42; i++) { const d = new Date(start); d.setDate(start.getDate() + i); const es = ev.filter(e => new Date(e.start_time).toDateString() === d.toDateString()); grid += `<div class="c ${d.getMonth() !== m ? 'o' : ''} ${d.toDateString() === today ? 't' : ''}">${d.getDate()}${es.map(e => `<em data-id="${e.id}">${esc(e.title)}</em>`).join('')}</div>`; }
  const wkStart = new Date(); wkStart.setHours(0, 0, 0, 0); const wkEnd = new Date(wkStart); wkEnd.setDate(wkEnd.getDate() + 7);
  const week = ev.filter(e => e.status !== 'cancelled' && new Date(e.start_time) >= wkStart && new Date(e.start_time) < wkEnd);
  const list = ev.filter(e => e.status !== 'cancelled' && new Date(e.end_time) >= wkStart).slice(0, 30);
  shell(`<h1>رزنامة الفعاليات</h1><div class="row"><select id="fac"><option value="">كل الكليات</option>${opts(meta.faculties.slice(1), calState.fac)}</select><div class="tabs" style="flex:0;margin:0"><button data-v="month" class="${calState.view === 'month' ? 'on' : ''}">شهري</button><button data-v="week" class="${calState.view === 'week' ? 'on' : ''}">أسبوعي</button></div></div>
  ${calState.view === 'month' ? `<div class="row" style="align-items:center;margin:12px 0;flex-wrap:nowrap"><button class="btn sm alt" id="pv" style="flex:0;min-width:48px">›</button><b style="text-align:center;min-width:0">${MONTHS[m]} ${y}</b><button class="btn sm alt" id="nx" style="flex:0;min-width:48px">‹</button></div><div class="cal">${grid}</div><h2>القادمة</h2>${list.map(evCard).join('') || '<p class="sub">لا فعاليات.</p>'}` : `<h2>الأيام السبعة القادمة</h2>${week.map(evCard).join('') || '<p class="sub">لا فعاليات هذا الأسبوع.</p>'}`}`, '#/calendar');
  $('#fac').onchange = e => { calState.fac = e.target.value; calendar(); };
  document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => { calState.view = b.dataset.v; calendar(); });
  if ($('#pv')) { $('#pv').onclick = () => { calState.m--; if (calState.m < 0) { calState.m = 11; calState.y--; } calendar(); }; $('#nx').onclick = () => { calState.m++; if (calState.m > 11) { calState.m = 0; calState.y++; } calendar(); }; }
  document.querySelectorAll('.cal em').forEach(x => x.onclick = () => { const e = all.find(z => z.id == x.dataset.id); alert(`${e.title}\n${fmtD(e.start_time)} ${fmtT(e.start_time)}\n${e.location}`); });
}
// ---------- admin ----------
let A = { tab: 'insights', tf: '' };
function login(msg) {
  shell(`<h1>دخول الهيئة الطلابية</h1><form class="card" id="f" style="max-width:420px"><label>البريد</label><input name="email" type="email" dir="ltr" required><label>كلمة المرور</label><input name="password" type="password" dir="ltr" required><div id="m">${msg ? `<div class="msg err">${esc(msg)}</div>` : ''}</div><button class="btn" style="margin-top:12px">دخول</button></form>`, '#/admin');
  $('#f').onsubmit = async e => { e.preventDefault(); try { await api('/api/login', { method: 'POST', body: Object.fromEntries(new FormData($('#f'))) }); await loadMeta(); admin(); } catch (er) { flash($('#m'), er.message); if (/لوحة الهيئة/.test(er.message)) $('#m').innerHTML += ' <a class="btn alt" style="display:inline-block;margin-top:8px" href="/manage">افتح لوحة الهيئة</a>'; } };
}
function headsLogin(msg) {
  if (meta.head) { location.hash = '#/office'; return officePage(); }
  shell(`<h1>بوابة رؤساء المكاتب</h1><p class="sub">دخول رؤساء المكاتب لصفحة التغطية فقط.</p><form class="card" id="f" style="max-width:420px"><label>البريد</label><input name="email" type="email" dir="ltr" required><label>كلمة المرور</label><input name="password" type="password" dir="ltr" required><div id="m">${msg ? `<div class="msg err">${esc(msg)}</div>` : ''}</div><button class="btn" style="margin-top:12px">دخول</button></form>`, '#/heads');
  $('#f').onsubmit = async e => { e.preventDefault(); try { await api('/api/heads/login', { method: 'POST', body: Object.fromEntries(new FormData($('#f'))) }); await loadMeta(); location.hash = '#/office'; route(); } catch (er) { flash($('#m'), er.message); } };
}
async function admin() {
  if (!meta.me) return login();
  const perms = { super_admin: ['insights', 'offices', 'tickets', 'events', 'requests', 'stats', 'users', 'brand'], media_editor: ['insights', 'tickets', 'events', 'stats'], coordinator: ['requests', 'events', 'stats'] }[meta.me.role];
  if (!perms) { location.hash = '#/request'; return; }
  if (!perms.includes(A.tab)) A.tab = perms[0];
  const names = { insights: '✦ الذكاء', offices: 'المكاتب والتقارير', tickets: 'التذاكر', events: 'الرزنامة', requests: 'طلبات التغطية', stats: 'الإحصائيات', users: 'الفريق', brand: 'الهوية والشعار' };
  shell(`<h1>لوحة الهيئة الطلابية</h1><p class="sub">${esc(meta.me.full_name)} · ${ROLE[meta.me.role]} · <a href="#" id="lo">خروج</a> · <a href="#" id="pw">تغيير كلمة المرور</a></p>
  <div class="tabs">${perms.map(p => `<button data-t="${p}" class="${A.tab === p ? 'on' : ''}">${names[p]}</button>`).join('')}</div><div id="pane">...</div>`, '#/admin');
  document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => { A.tab = b.dataset.t; admin(); });
  $('#lo').onclick = async e => { e.preventDefault(); await api('/api/logout', { method: 'POST' }); meta.me = null; location.hash = '#/'; };
  $('#pw').onclick = async e => { e.preventDefault(); const p = prompt('كلمة المرور الجديدة (8 أحرف على الأقل)'); if (p) try { await api('/api/password', { method: 'POST', body: { password: p } }); alert('تم'); } catch (er) { alert(er.message); } };
  try { await { insights: aInsights, offices: aOffices, tickets: aTickets, events: aEvents, requests: aRequests, stats: aStats, users: aUsers, brand: aBrand }[A.tab](); } catch (e) { $('#pane').innerHTML = `<div class="msg err">${esc(e.message)}</div>`; }
}
async function aTickets() {
  const all = await api('/api/admin/tickets'); const list = all.filter(t => !A.tf || t.status === A.tf);
  $('#pane').innerHTML = `<div class="tabs"><button data-f="" class="${!A.tf ? 'on' : ''}">الكل (${all.length})</button>${Object.entries(ST).map(([k, v]) => `<button data-f="${k}" class="${A.tf === k ? 'on' : ''}">${v} (${all.filter(t => t.status === k).length})</button>`).join('')}</div>
  ${list.map(t => `<div class="card" data-id="${t.id}"><div><span class="tk" style="font-size:14px">${esc(t.ticket_number)}</span> <span class="badge ${t.status}">${ST[t.status]}</span> <span class="meta">${esc(meta.categories[t.category])} · ${esc(t.faculty)} · سنة ${t.academic_year} · ${fmtD(t.created_at)}</span></div>
  <p style="white-space:pre-wrap">${esc(t.message)}</p>${t.contact_info ? `<div class="meta">تواصل: ${esc(t.contact_info)}</div>` : ''}
  <label>رد الهيئة</label><textarea class="rp" style="min-height:70px">${esc(t.official_reply || '')}</textarea>
  <label>السؤال كما سيظهر للعموم (اختياري)</label><input class="pq" value="${esc(t.public_question || '')}">
  <div class="row" style="margin-top:8px;align-items:center"><select class="st">${Object.entries(ST).filter(([k]) => k !== 'published_faq').map(([k, v]) => `<option value="${k}" ${t.status === k || (t.status === 'published_faq' && k === 'resolved') ? 'selected' : ''}>${v}</option>`).join('')}</select><label style="margin:0;display:flex;gap:6px;align-items:center"><input type="checkbox" class="pb" style="width:auto" ${t.is_public ? 'checked' : ''}> نشر في «أنت تسأل»</label><button class="btn sm sv" style="flex:0">حفظ</button>${meta.me && meta.me.role === 'super_admin' ? '<button class="btn sm tdel" style="flex:0;background:#b3261e">حذف</button>' : ''}</div><div class="mm"></div></div>`).join('') || '<p class="sub">لا تذاكر.</p>'}`;
  document.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { A.tf = b.dataset.f; aTickets(); });
  document.querySelectorAll('.tdel').forEach(b => b.onclick = async () => { const c = b.closest('.card'); if (!confirm('حذف هذه التذكرة نهائياً؟ لا يمكن التراجع.')) return; try { await api('/api/admin/tickets/' + c.dataset.id, { method: 'DELETE' }); aTickets(); } catch (e) { flash(c.querySelector('.mm'), e.message); } });
  document.querySelectorAll('.sv').forEach(b => b.onclick = async () => { const c = b.closest('.card'); try { await api('/api/admin/tickets/' + c.dataset.id, { method: 'PATCH', body: { status: c.querySelector('.st').value, official_reply: c.querySelector('.rp').value, is_public: c.querySelector('.pb').checked, public_question: c.querySelector('.pq').value } }); flash(c.querySelector('.mm'), 'تم الحفظ', 1); } catch (e) { flash(c.querySelector('.mm'), e.message); } });
}
async function aEvents() {
  const ev = await api('/api/events'); const canEdit = meta.me.role !== 'coordinator';
  $('#pane').innerHTML = `${canEdit ? `<form class="card" id="ef"><b id="et">فعالية جديدة</b><input type="hidden" name="id"><label>العنوان</label><input name="title" required><label>الوصف</label><textarea name="description" style="min-height:70px"></textarea>
  <div class="row"><div><label>الجهة المنظمة</label><input name="organizer"></div><div><label>الكلية</label><select name="faculty">${opts(meta.faculties)}</select></div><div><label>المكان</label><input name="location"></div></div>
  <div class="row"><div><label>البداية</label><input type="datetime-local" name="start_time" required></div><div><label>النهاية</label><input type="datetime-local" name="end_time" required></div><div><label>الحالة</label><select name="status">${Object.entries(ESTAT).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div></div>
  <label>رابط التسجيل</label><input name="registration_url" dir="ltr"><label>البوستر</label><input type="file" id="pf" accept="image/*"><input type="hidden" name="poster_url"><div id="pp"></div><div id="m"></div><div class="row" style="margin-top:10px"><button class="btn" style="flex:0">حفظ</button><button type="button" class="btn alt" id="cl" style="flex:0">جديد</button></div></form>
  <div class="card"><b>أجندة الأسبوع (صورة جاهزة للنشر)</b><div><button class="btn sm" id="ag" style="margin:8px 0">توليد الصورة</button></div><div id="agw"></div></div>` : ''}
  <h2>كل الفعاليات</h2>${ev.map(e => `<div class="card"><b>${esc(e.title)}</b> <span class="badge ${e.status}">${ESTAT[e.status]}</span><div class="meta">${fmtD(e.start_time)} ${fmtT(e.start_time)} · ${esc(e.location)} · ${esc(e.faculty)}</div>${canEdit ? `<div class="row" style="margin-top:6px"><button class="btn sm alt ed" data-id="${e.id}" style="flex:0">تعديل</button><button class="btn sm red dl" data-id="${e.id}" style="flex:0">حذف</button></div>` : ''}</div>`).join('')}`;
  if (!canEdit) return; const f = $('#ef');
  const fill = e => { for (const k of ['id', 'title', 'description', 'organizer', 'faculty', 'location', 'registration_url', 'poster_url', 'status']) f[k].value = e[k] ?? ''; f.start_time.value = e.start_time ? loc(e.start_time) : ''; f.end_time.value = e.end_time ? loc(e.end_time) : ''; $('#et').textContent = e.id ? 'تعديل فعالية' : 'فعالية جديدة'; $('#pp').innerHTML = e.poster_url ? `<img class="poster" src="${esc(e.poster_url)}" style="max-width:200px;border-radius:8px">` : ''; scrollTo(0, 0); };
  $('#cl').onclick = () => fill({});
  document.querySelectorAll('.ed').forEach(b => b.onclick = () => fill(ev.find(e => e.id == b.dataset.id)));
  document.querySelectorAll('.dl').forEach(b => b.onclick = async () => { if (b.dataset.s) { await api('/api/admin/events/' + b.dataset.id, { method: 'DELETE' }); aEvents(); } else { b.dataset.s = 1; b.textContent = 'تأكيد الحذف؟'; } });
  $('#pf').onchange = async () => { const file = $('#pf').files[0]; if (!file) return; try { const r = await api('/api/admin/upload', { method: 'POST', body: file, headers: { 'content-type': file.type } }); f.poster_url.value = r.url; $('#pp').innerHTML = `<img src="${r.url}" style="max-width:200px;border-radius:8px">`; } catch (e) { flash($('#m'), e.message); } };
  f.onsubmit = async e => { e.preventDefault(); const b = Object.fromEntries(new FormData(f)); b.start_time = new Date(b.start_time).toISOString(); b.end_time = new Date(b.end_time).toISOString(); try { await api('/api/admin/events' + (b.id ? '/' + b.id : ''), { method: b.id ? 'PUT' : 'POST', body: b }); aEvents(); } catch (er) { flash($('#m'), er.message); } };
  $('#ag').onclick = () => agenda(ev);
}
function agenda(ev) {
  const s = new Date(); s.setHours(0, 0, 0, 0); const e2 = new Date(s); e2.setDate(e2.getDate() + 7); const list = ev.filter(e => e.status !== 'cancelled' && new Date(e.start_time) >= s && new Date(e.start_time) < e2);
  const W = 1080, H = Math.max(1350, 330 + list.length * 150 + 120), c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'); g.direction = 'rtl'; g.textAlign = 'right';
  g.fillStyle = '#0f7a3a'; g.fillRect(0, 0, W, H); g.fillStyle = '#f37041'; g.fillRect(0, 0, W, 14); g.fillStyle = '#fff'; g.font = '800 70px Cairo, sans-serif'; g.fillText('أجندة الأسبوع', W - 70, 150); g.fillStyle = '#f37041'; g.font = '400 34px Cairo, sans-serif'; g.fillText(`${s.getDate()} ${MONTHS[s.getMonth()]} - ${new Date(e2 - 864e5).getDate()} ${MONTHS[new Date(e2 - 864e5).getMonth()]}`, W - 70, 215);
  list.forEach((e, i) => { const y = 270 + i * 150; g.fillStyle = 'rgba(255,255,255,.1)'; g.fillRect(60, y, W - 120, 130); g.fillStyle = '#f37041'; g.fillRect(W - 66, y, 6, 130); g.fillStyle = '#fff'; g.font = '700 38px Cairo, sans-serif'; g.fillText(e.title.slice(0, 34), W - 90, y + 52); g.fillStyle = '#cdeedb'; g.font = '400 28px Cairo, sans-serif'; g.fillText(`${fmtD(e.start_time)} · ${fmtT(e.start_time)} · ${e.location}`.slice(0, 60), W - 90, y + 100); });
  if (!list.length) { g.fillStyle = '#cdeedb'; g.font = '400 36px Cairo'; g.fillText('لا فعاليات هذا الأسبوع', W - 90, 330); }
  g.fillStyle = '#f37041'; g.font = '400 28px Cairo'; g.textAlign = 'center'; g.fillText('الهيئة الطلابية · جامعة الزيتونة الدولية', W / 2, H - 50);
  $('#agw').innerHTML = ''; c.toBlob(b => { const u = URL.createObjectURL(b); $('#agw').innerHTML = `<img src="${u}" style="max-width:100%;border-radius:10px"><p><a class="btn sm" download="agenda.png" href="${u}">تنزيل الصورة</a></p>`; });
}
async function aRequests() {
  const [rs, team] = await Promise.all([api('/api/admin/requests'), api('/api/admin/team')]);
  $('#pane').innerHTML = rs.map(r => `<div class="card" data-id="${r.id}"><b>${esc(r.event_name)}</b> <span class="badge ${r.approval_status}">${RST[r.approval_status]}</span> <span class="tg">${esc(r.tracking)}</span>${r.submitted_name ? `<div class="meta">قدّمه: ${esc(r.submitted_name)}${r.office ? ' · ' + esc(r.office) : ''}</div>` : ''}
  <div class="meta">${esc(r.organizer_name)} · <a href="tel:${esc(r.organizer_phone)}">${esc(r.organizer_phone)}</a> · ${fmtD(r.event_date)} ${fmtT(r.event_date)} · ${esc(r.location)}</div><div style="margin:6px 0">${r.coverage_types.map(c => `<span class="badge">${esc(c)}</span>`).join(' ')}</div>${r.notes ? `<p>${esc(r.notes)}</p>` : ''}
  <div class="row"><select class="as"><option value="">بدون تكليف</option>${team.map(u => `<option value="${u.id}" ${u.id === r.assigned_member ? 'selected' : ''}>${esc(u.full_name)}</option>`).join('')}</select><select class="rs">${Object.entries(RST).map(([k, v]) => `<option value="${k}" ${k === r.approval_status ? 'selected' : ''}>${v}</option>`).join('')}</select><button class="btn sm sv" style="flex:0">حفظ</button></div><div class="mm"></div></div>`).join('') || '<p class="sub">لا طلبات.</p>';
  document.querySelectorAll('.sv').forEach(b => b.onclick = async () => { const c = b.closest('.card'); try { await api('/api/admin/requests/' + c.dataset.id, { method: 'PATCH', body: { approval_status: c.querySelector('.rs').value, assigned_member: c.querySelector('.as').value } }); aRequests(); } catch (e) { flash(c.querySelector('.mm'), e.message); } });
}
async function aStats(month = '') {
  const s = await api('/api/admin/stats' + (month ? '?month=' + month : ''));
  $('#pane').innerHTML = `<div class="row" style="margin-bottom:10px"><select id="mo">${(s.months.length ? s.months.map(x => x.m) : [s.month]).concat(s.months.some(x => x.m === s.month) ? [] : [s.month]).map(m => `<option ${m === s.month ? 'selected' : ''}>${m}</option>`).join('')}</select><button class="btn sm alt" onclick="print()" style="flex:0">طباعة التقرير</button></div>
  <div class="kpis"><div><b>${s.tickets_total}</b>رسائل واردة</div><div><b>${s.tickets_handled}</b>رسائل معالجة</div><div><b>${s.events_month}</b>فعاليات</div><div><b>${s.covered}</b>فعاليات غُطّيت</div></div>
  <h2>أكثر الكليات تفاعلاً</h2><div class="card">${bars(s.by_faculty)}</div><h2>حسب النوع</h2><div class="card">${bars(s.by_category.map(r => ({ k: meta.categories[r.k] || r.k, c: r.c })))}</div><h2>حسب الحالة</h2><div class="card">${bars(s.by_status.map(r => ({ k: ST[r.k] || r.k, c: r.c })))}</div><h2>طلبات التغطية</h2><div class="card">${bars(s.requests_by_status.map(r => ({ k: RST[r.k] || r.k, c: r.c })))}</div>`;
  $('#mo').onchange = e => aStats(e.target.value);
}
async function aUsers() {
  const us = await api('/api/admin/users');
  $('#pane').innerHTML = `<table><tr><th>الاسم</th><th>البريد</th><th>الدور</th><th></th></tr>${us.map(u => `<tr><td>${esc(u.full_name)}</td><td dir="ltr">${esc(u.email)}</td><td>${ROLE[u.role]}</td><td>${u.id === meta.me.id ? '' : `<button class="btn sm red dl" data-id="${u.id}">حذف</button>`}</td></tr>`).join('')}</table>
  <form class="card" id="uf" style="margin-top:14px"><b>إضافة عضو</b><div class="row"><div><label>الاسم</label><input name="full_name" required></div><div><label>البريد</label><input name="email" type="email" dir="ltr" required></div></div><div class="row"><div><label>كلمة مرور مؤقتة <a href="#" id="gp">توليد</a></label><input name="password" dir="ltr" minlength="8" required></div><div><label>الدور</label><select name="role">${Object.entries(ROLE).map(([k, v]) => `<option value="${k}" ${k === 'media_editor' ? 'selected' : ''}>${v}</option>`).join('')}</select></div></div><div id="m"></div><button class="btn" style="margin-top:10px">إضافة</button></form>`;
  document.querySelectorAll('.dl').forEach(b => b.onclick = async () => { if (confirm('حذف العضو؟')) { await api('/api/admin/users/' + b.dataset.id, { method: 'DELETE' }); aUsers(); } });
  $('#gp').onclick = e => { e.preventDefault(); const a = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'; const r = crypto.getRandomValues(new Uint8Array(12)); $('#uf').password.value = Array.from(r, x => a[x % a.length]).join(''); };
  $('#uf').onsubmit = async e => { e.preventDefault(); try { await api('/api/admin/users', { method: 'POST', body: Object.fromEntries(new FormData($('#uf'))) }); aUsers(); } catch (er) { flash($('#m'), er.message); } };
}

async function aBrand() {
  const has = !!meta.logo;
  $('#pane').innerHTML = `<div class="card"><h3 style="margin-top:0">شعار الهيئة الطلابية</h3><p class="sub">يظهر في رأس الموقع وأيقونة التطبيق على الهاتف. PNG أو JPG أو WebP حتى 2MB، يفضل مربع بخلفية شفافة.</p>
  <div class="brandbox"><img src="${esc(LOGO())}" alt="" id="lp"><div><div class="tg">${has ? 'الشعار الحالي (مرفوع)' : 'لا يوجد شعار مرفوع، يُستخدم شعار مؤقت'}</div>
  <div class="row" style="margin-top:10px;flex-wrap:nowrap"><label class="btn" style="margin:0;cursor:pointer">${ico('plus', 16)} ${has ? 'استبدال الشعار' : 'رفع الشعار'}<input type="file" id="lf" accept="image/png,image/jpeg,image/webp" hidden></label>${has ? `<button class="btn red" id="ld">حذف الشعار</button>` : ''}</div><div id="lm"></div></div></div></div>`;
  $('#lf').onchange = async e => { const f = e.target.files[0]; if (!f) return; try { await api('/api/admin/logo', { method: 'POST', body: f, headers: { 'content-type': f.type } }); await loadMeta(); admin(); } catch (er) { flash($('#lm'), er.message); } };
  if ($('#ld')) $('#ld').onclick = async () => { if (confirm('حذف الشعار والرجوع للشعار المؤقت؟')) { await api('/api/admin/logo', { method: 'DELETE' }); await loadMeta(); admin(); } };
}

// ---------- router ----------
async function loadMeta() { meta = await api('/api/meta'); }
async function route() {
  const h = location.hash || '#/'; scrollTo(0, 0);
  if (!h.startsWith('#/adm-office/') && h !== '#/office') { OP = '/api/heads/office'; ADM = false; }
  try { if (h.startsWith('#/door/')) return await doorPage(h.slice(7)); if (h.startsWith('#/adm-office/')) { if (!meta.me) return admin(); OP = '/api/admin/office/' + h.split('/')[2]; ADM = true; OT = 'home'; return await officePage(); } if (h.startsWith('#/track/')) return await track(decodeURIComponent(h.slice(8))); const fn = { '#/': home, '#/voice': voice, '#/faq': faq, '#/ask': askPage, '#/calendar': calendar, '#/request': request, '#/offices': officesPage, '#/media': mediaPage, '#/office': officePage, '#/about': about, '#/admin': admin, '#/heads': officesPage }[h] || home; await fn(); }
  catch (e) { shell(`<div class="msg err">${esc(e.message)}</div>`, h); }
}
window.addEventListener('hashchange', route);
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); window._ip = e; });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
loadMeta().then(route);
