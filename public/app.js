const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ST = { new: 'جديدة', in_review: 'قيد المراجعة', forwarded: 'تم التحويل للعمادة', resolved: 'تم الرد', published_faq: 'منشورة في الأسئلة الشائعة' };
const RST = { pending: 'قيد الانتظار', approved: 'موافق عليه', assigned: 'تم التكليف', completed: 'تمت التغطية' };
const ESTAT = { upcoming: 'قادمة', ongoing: 'جارية', completed: 'انتهت', cancelled: 'ملغاة' };
const ROLE = { super_admin: 'مدير', media_editor: 'محرر إعلامي', coordinator: 'منسق' };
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

function shell(html, route) {
  const links = [['#/', 'الرئيسية'], ['#/voice', 'صوت الطالب'], ['#/faq', 'أنت تسأل'], ['#/calendar', 'الرزنامة'], ['#/request', 'تغطية إعلامية'], ['#/admin', meta.me ? 'لوحة المكتب' : 'دخول المكتب']];
  $('#app').innerHTML = `<header class="top"><div class="bar"><a class="logo" href="#/"><img src="/icon.svg" alt=""><span>بوابة الزيتونة</span></a><nav>${links.map(([h, t]) => `<a href="${h}" class="${route === h ? 'on' : ''}">${t}</a>`).join('')}</nav></div></header><main>${html}</main>`;
}

// ---------- pages ----------
async function home() {
  const ev = (await api('/api/events')).filter(e => e.status !== 'cancelled' && new Date(e.end_time) >= new Date()).slice(0, 3);
  shell(`<div class="hero"><h1>بوابة طلاب جامعة الزيتونة</h1><p>صوتك يوصل، فعالياتك بمكان واحد، وتغطيتك الإعلامية بطلب واحد.</p></div>
  <div class="grid"><a class="tile" href="#/voice"><i>📣</i><b>صوت الطالب</b><span>أرسل استفساراً أو اقتراحاً أو شكوى، بدون كشف هويتك، وتابعها برقم التذكرة.</span></a>
  <a class="tile" href="#/faq"><i>💬</i><b>أنت تسأل والجامعة تجيب</b><span>أرشيف الأسئلة والردود الرسمية.</span></a>
  <a class="tile" href="#/calendar"><i>📅</i><b>رزنامة الفعاليات</b><span>اعرف ما يجري في الجامعة وأضفه لتقويم هاتفك.</span></a>
  <a class="tile" href="#/request"><i>🎥</i><b>طلب تغطية إعلامية</b><span>للكليات والأندية: تصوير، ريلز، خبر، بوستر.</span></a></div>
  <h2>أبرز الفعاليات القادمة</h2>${ev.map(evCard).join('') || '<p class="sub">لا فعاليات قادمة حالياً.</p>'}
  <p class="tg"><a href="#" id="inst">تثبيت التطبيق على الهاتف</a></p>`, '#/');
  bindEv(); const i = $('#inst'); if (i) i.onclick = e => { e.preventDefault(); if (window._ip) window._ip.prompt(); else alert('من قائمة المتصفح اختر «إضافة إلى الشاشة الرئيسية»'); };
}
const evCard = e => { const d = new Date(e.start_time); return `<div class="card ev"><div class="date"><b>${d.getDate()}</b><small>${MONTHS[d.getMonth()]}</small></div><div style="flex:1"><b>${esc(e.title)}</b> ${e.status !== 'upcoming' ? `<span class="badge ${e.status}">${ESTAT[e.status]}</span>` : ''}<div class="meta">${DAYS[d.getDay()]} · ${fmtT(e.start_time)} – ${fmtT(e.end_time)} · ${esc(e.location)} · ${esc(e.faculty)}${e.organizer ? ' · ' + esc(e.organizer) : ''}</div><p style="margin:6px 0">${esc(e.description)}</p>${e.poster_url ? `<img class="poster" src="${esc(e.poster_url)}" alt="">` : ''}<div class="row" style="margin-top:8px"><a class="btn sm alt" href="/api/events/${e.id}.ics">＋ أضف إلى تقويمي</a>${e.registration_url ? `<a class="btn sm" target="_blank" rel="noopener" href="${esc(e.registration_url)}">التسجيل</a>` : ''}</div></div></div>`; };
const bindEv = () => {};

function voice() {
  shell(`<h1>صوت الطالب</h1><p class="sub">رسالتك تصل للمكتب الإعلامي. الإرسال مجهول افتراضياً.</p>
  <form class="card" id="f"><div class="row"><div><label>نوع الرسالة</label><select name="category">${Object.entries(meta.categories).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
  <div><label>الكلية</label><select name="faculty">${opts(meta.faculties)}</select></div><div><label>السنة الدراسية</label><select name="academic_year">${[1, 2, 3, 4, 5, 6].map(n => `<option>${n}</option>`).join('')}</select></div></div>
  <label>رسالتك</label><textarea name="message" required minlength="10" maxlength="3000" placeholder="اكتب بوضوح ما تريد إيصاله..."></textarea>
  <div class="chk"><label><input type="checkbox" name="anon" checked> إرسال مجهول</label></div>
  <div id="ci" hidden><label>وسيلة تواصل (اختياري، لا تظهر لأحد خارج المكتب)</label><input name="contact_info" maxlength="120"></div>
  <input class="hp" name="website" tabindex="-1" autocomplete="off"><div id="m"></div><button class="btn" style="margin-top:12px">إرسال</button></form>
  <div class="card"><b>تتبّع تذكرة</b><div class="row" style="margin-top:6px"><input id="tn" placeholder="مثال: ZU-2026-0004-A1B2" dir="ltr"><button class="btn alt" id="tb" style="flex:0">تتبّع</button></div></div>`, '#/voice');
  const f = $('#f'); f.anon.onchange = () => $('#ci').hidden = f.anon.checked; $('#tb').onclick = () => location.hash = '#/track/' + encodeURIComponent($('#tn').value.trim());
  f.onsubmit = async e => { e.preventDefault(); const b = Object.fromEntries(new FormData(f)); b.is_anonymous = f.anon.checked; delete b.anon; try { const r = await api('/api/tickets', { method: 'POST', body: b }); shell(`<h1>وصلت رسالتك ✓</h1><div class="card"><p>احتفظ برقم التذكرة لمتابعتها دون كشف هويتك:</p><div class="tk">${esc(r.ticket_number)}</div><p class="tg">لن يظهر الرقم مرة ثانية. صوّر الشاشة أو انسخه.</p><a class="btn" href="#/track/${encodeURIComponent(r.ticket_number)}">تتبّع الآن</a></div>`, '#/voice'); } catch (er) { flash($('#m'), er.message); } };
}
async function track(n) {
  let body; try { const t = await api('/api/track?n=' + encodeURIComponent(n)); const order = ['new', 'in_review', 'forwarded', 'resolved']; const idx = Math.max(0, order.indexOf(t.status === 'published_faq' ? 'resolved' : t.status));
    body = `<div class="card"><div class="tk">${esc(t.ticket_number)}</div> <span class="badge ${t.status}">${ST[t.status]}</span><div class="meta">${esc(meta.categories[t.category] || '')} · ${esc(t.faculty)} · أُرسلت ${fmtD(t.created_at)}</div>
    <div class="steps">${['وصلت', 'قيد المراجعة', 'تم التحويل للعمادة', 'تم الرد'].map((s, i) => `<div class="${i <= idx ? 'd' : ''}">${s}</div>`).join('')}</div>${t.official_reply ? `<h2>الرد الرسمي</h2><p style="white-space:pre-wrap">${esc(t.official_reply)}</p>` : '<p class="tg">لم يصدر رد بعد.</p>'}</div>`;
  } catch (e) { body = `<div class="msg err">${esc(e.message)}</div>`; }
  shell(`<h1>تتبّع التذكرة</h1>${body}<a class="btn alt" href="#/voice">رسالة جديدة</a>`, '#/voice');
}
async function faq() {
  shell(`<h1>أنت تسأل والجامعة تجيب</h1><p class="sub">أسئلة وردود رسمية معتمدة.</p><input id="q" placeholder="ابحث في الأسئلة..."><div id="l" style="margin-top:12px"></div>`, '#/faq');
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
function request() {
  const min = loc(Date.now() + 72 * 36e5);
  shell(`<h1>طلب تغطية إعلامية</h1><p class="sub">للكليات والأندية. يجب تقديم الطلب قبل الفعالية بـ <b>72 ساعة</b> على الأقل.</p>
  <form class="card" id="f"><label>اسم الفعالية</label><input name="event_name" required maxlength="150"><div class="row"><div><label>الجهة المنظمة</label><input name="organizer_name" required></div><div><label>هاتف المسؤول</label><input name="organizer_phone" type="tel" dir="ltr" required></div></div>
  <div class="row"><div><label>موعد الفعالية</label><input type="datetime-local" name="event_date" min="${min}" required></div><div><label>المكان</label><input name="location"></div></div>
  <div id="warn" class="tg"></div><label>نوع التغطية</label><div class="chk">${meta.coverage.map(c => `<label><input type="checkbox" name="cov" value="${esc(c)}"> ${esc(c)}</label>`).join('')}</div>
  <label>ملاحظات</label><textarea name="notes" maxlength="1000" style="min-height:80px"></textarea><input class="hp" name="website" tabindex="-1" autocomplete="off"><div id="m"></div><button class="btn" style="margin-top:12px">إرسال الطلب</button></form>
  <div class="card"><b>متابعة طلب</b><div class="row" style="margin-top:6px"><input id="tn" placeholder="MR-XXXXXX" dir="ltr"><button class="btn alt" id="tb" style="flex:0">تحقق</button></div><div id="rs"></div></div>`, '#/request');
  const f = $('#f'); f.event_date.oninput = () => { const h = (new Date(f.event_date.value) - Date.now()) / 36e5; $('#warn').textContent = h < 72 ? `الموعد بعد ${Math.max(0, Math.floor(h))} ساعة فقط، لا يقبل الطلب` : ''; };
  $('#tb').onclick = async () => { try { const r = await api('/api/requests/track?n=' + encodeURIComponent($('#tn').value.trim())); $('#rs').innerHTML = `<div class="msg ok">${esc(r.event_name)}: ${RST[r.approval_status]}</div>`; } catch (e) { flash($('#rs'), e.message); } };
  f.onsubmit = async e => { e.preventDefault(); const fd = new FormData(f); const b = { event_name: fd.get('event_name'), organizer_name: fd.get('organizer_name'), organizer_phone: fd.get('organizer_phone'), event_date: new Date(fd.get('event_date')).toISOString(), location: fd.get('location'), notes: fd.get('notes'), website: fd.get('website'), coverage_types: fd.getAll('cov') }; try { const r = await api('/api/requests', { method: 'POST', body: b }); shell(`<h1>استلمنا طلبك ✓</h1><div class="card"><p>رقم المتابعة:</p><div class="tk">${esc(r.tracking)}</div><p class="tg">سيتواصل معك المكتب الإعلامي على الرقم الذي أدخلته.</p></div>`, '#/request'); } catch (er) { flash($('#m'), er.message); } };
}

// ---------- admin ----------
let A = { tab: 'tickets', tf: '' };
function login(msg) {
  shell(`<h1>دخول المكتب الإعلامي</h1><form class="card" id="f" style="max-width:420px"><label>البريد</label><input name="email" type="email" dir="ltr" required><label>كلمة المرور</label><input name="password" type="password" dir="ltr" required><div id="m">${msg ? `<div class="msg err">${esc(msg)}</div>` : ''}</div><button class="btn" style="margin-top:12px">دخول</button></form>`, '#/admin');
  $('#f').onsubmit = async e => { e.preventDefault(); try { await api('/api/login', { method: 'POST', body: Object.fromEntries(new FormData($('#f'))) }); await loadMeta(); admin(); } catch (er) { flash($('#m'), er.message); } };
}
async function admin() {
  if (!meta.me) return login();
  const perms = { super_admin: ['tickets', 'events', 'requests', 'stats', 'users'], media_editor: ['tickets', 'events', 'stats'], coordinator: ['requests', 'events', 'stats'] }[meta.me.role];
  if (!perms.includes(A.tab)) A.tab = perms[0];
  const names = { tickets: 'التذاكر', events: 'الرزنامة', requests: 'طلبات التغطية', stats: 'الإحصائيات', users: 'الفريق' };
  shell(`<h1>لوحة المكتب الإعلامي</h1><p class="sub">${esc(meta.me.full_name)} · ${ROLE[meta.me.role]} · <a href="#" id="lo">خروج</a> · <a href="#" id="pw">تغيير كلمة المرور</a></p>
  <div class="tabs">${perms.map(p => `<button data-t="${p}" class="${A.tab === p ? 'on' : ''}">${names[p]}</button>`).join('')}</div><div id="pane">...</div>`, '#/admin');
  document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => { A.tab = b.dataset.t; admin(); });
  $('#lo').onclick = async e => { e.preventDefault(); await api('/api/logout', { method: 'POST' }); meta.me = null; location.hash = '#/'; };
  $('#pw').onclick = async e => { e.preventDefault(); const p = prompt('كلمة المرور الجديدة (8 أحرف على الأقل)'); if (p) try { await api('/api/password', { method: 'POST', body: { password: p } }); alert('تم'); } catch (er) { alert(er.message); } };
  try { await { tickets: aTickets, events: aEvents, requests: aRequests, stats: aStats, users: aUsers }[A.tab](); } catch (e) { $('#pane').innerHTML = `<div class="msg err">${esc(e.message)}</div>`; }
}
async function aTickets() {
  const all = await api('/api/admin/tickets'); const list = all.filter(t => !A.tf || t.status === A.tf);
  $('#pane').innerHTML = `<div class="tabs"><button data-f="" class="${!A.tf ? 'on' : ''}">الكل (${all.length})</button>${Object.entries(ST).map(([k, v]) => `<button data-f="${k}" class="${A.tf === k ? 'on' : ''}">${v} (${all.filter(t => t.status === k).length})</button>`).join('')}</div>
  ${list.map(t => `<div class="card" data-id="${t.id}"><div><span class="tk" style="font-size:14px">${esc(t.ticket_number)}</span> <span class="badge ${t.status}">${ST[t.status]}</span> <span class="meta">${esc(meta.categories[t.category])} · ${esc(t.faculty)} · سنة ${t.academic_year} · ${fmtD(t.created_at)}</span></div>
  <p style="white-space:pre-wrap">${esc(t.message)}</p>${t.contact_info ? `<div class="meta">تواصل: ${esc(t.contact_info)}</div>` : ''}
  <label>الرد الرسمي</label><textarea class="rp" style="min-height:70px">${esc(t.official_reply || '')}</textarea>
  <label>السؤال كما سيظهر للعموم (اختياري)</label><input class="pq" value="${esc(t.public_question || '')}">
  <div class="row" style="margin-top:8px;align-items:center"><select class="st">${Object.entries(ST).filter(([k]) => k !== 'published_faq').map(([k, v]) => `<option value="${k}" ${t.status === k || (t.status === 'published_faq' && k === 'resolved') ? 'selected' : ''}>${v}</option>`).join('')}</select><label style="margin:0;display:flex;gap:6px;align-items:center"><input type="checkbox" class="pb" style="width:auto" ${t.is_public ? 'checked' : ''}> نشر في «أنت تسأل»</label><button class="btn sm sv" style="flex:0">حفظ</button></div><div class="mm"></div></div>`).join('') || '<p class="sub">لا تذاكر.</p>'}`;
  document.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { A.tf = b.dataset.f; aTickets(); });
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
  g.fillStyle = '#0f3d2e'; g.fillRect(0, 0, W, H); g.fillStyle = '#c8a24a'; g.fillRect(0, 0, W, 14); g.fillStyle = '#fff'; g.font = 'bold 70px Tahoma,sans-serif'; g.fillText('أجندة الأسبوع', W - 70, 150); g.fillStyle = '#c8a24a'; g.font = '34px Tahoma,sans-serif'; g.fillText(`${s.getDate()} ${MONTHS[s.getMonth()]} - ${new Date(e2 - 864e5).getDate()} ${MONTHS[new Date(e2 - 864e5).getMonth()]}`, W - 70, 215);
  list.forEach((e, i) => { const y = 270 + i * 150; g.fillStyle = 'rgba(255,255,255,.1)'; g.fillRect(60, y, W - 120, 130); g.fillStyle = '#c8a24a'; g.fillRect(W - 66, y, 6, 130); g.fillStyle = '#fff'; g.font = 'bold 38px Tahoma,sans-serif'; g.fillText(e.title.slice(0, 34), W - 90, y + 52); g.fillStyle = '#d6e6dd'; g.font = '28px Tahoma,sans-serif'; g.fillText(`${fmtD(e.start_time)} · ${fmtT(e.start_time)} · ${e.location}`.slice(0, 60), W - 90, y + 100); });
  if (!list.length) { g.fillStyle = '#d6e6dd'; g.font = '36px Tahoma'; g.fillText('لا فعاليات هذا الأسبوع', W - 90, 330); }
  g.fillStyle = '#c8a24a'; g.font = '28px Tahoma'; g.textAlign = 'center'; g.fillText('المكتب الإعلامي · جامعة الزيتونة', W / 2, H - 50);
  $('#agw').innerHTML = ''; c.toBlob(b => { const u = URL.createObjectURL(b); $('#agw').innerHTML = `<img src="${u}" style="max-width:100%;border-radius:10px"><p><a class="btn sm" download="agenda.png" href="${u}">تنزيل الصورة</a></p>`; });
}
async function aRequests() {
  const [rs, team] = await Promise.all([api('/api/admin/requests'), api('/api/admin/team')]);
  $('#pane').innerHTML = rs.map(r => `<div class="card" data-id="${r.id}"><b>${esc(r.event_name)}</b> <span class="badge ${r.approval_status}">${RST[r.approval_status]}</span> <span class="tg">${esc(r.tracking)}</span>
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
  <form class="card" id="uf" style="margin-top:14px"><b>إضافة عضو</b><div class="row"><div><label>الاسم</label><input name="full_name" required></div><div><label>البريد</label><input name="email" type="email" dir="ltr" required></div></div><div class="row"><div><label>كلمة مرور مؤقتة</label><input name="password" dir="ltr" minlength="8" required></div><div><label>الدور</label><select name="role">${Object.entries(ROLE).map(([k, v]) => `<option value="${k}" ${k === 'media_editor' ? 'selected' : ''}>${v}</option>`).join('')}</select></div></div><div id="m"></div><button class="btn" style="margin-top:10px">إضافة</button></form>`;
  document.querySelectorAll('.dl').forEach(b => b.onclick = async () => { if (confirm('حذف العضو؟')) { await api('/api/admin/users/' + b.dataset.id, { method: 'DELETE' }); aUsers(); } });
  $('#uf').onsubmit = async e => { e.preventDefault(); try { await api('/api/admin/users', { method: 'POST', body: Object.fromEntries(new FormData($('#uf'))) }); aUsers(); } catch (er) { flash($('#m'), er.message); } };
}

// ---------- router ----------
async function loadMeta() { meta = await api('/api/meta'); }
async function route() {
  const h = location.hash || '#/'; scrollTo(0, 0);
  try { if (h.startsWith('#/track/')) return await track(decodeURIComponent(h.slice(8))); const fn = { '#/': home, '#/voice': voice, '#/faq': faq, '#/calendar': calendar, '#/request': request, '#/admin': admin }[h] || home; await fn(); }
  catch (e) { shell(`<div class="msg err">${esc(e.message)}</div>`, h); }
}
window.addEventListener('hashchange', route);
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); window._ip = e; });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
loadMeta().then(route);
