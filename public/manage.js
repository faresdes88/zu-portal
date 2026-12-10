(() => {
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const app = () => $('#app');
  let me = null, view = 'list', cur = null, filter = 'pending', sec = 'events';

  async function api(path, opt = {}) {
    const o = { headers: { accept: 'application/json' }, ...opt };
    if (opt.body && typeof opt.body !== 'string') { o.body = JSON.stringify(opt.body); o.headers['content-type'] = 'application/json'; }
    const r = await fetch('/api/gal' + path, o);
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(j.error || 'خطأ'); e.status = r.status; throw e; }
    return j;
  }
  const flash = (t, kind = 'err') => { const m = $('#msg'); if (!m) return alert(t); m.className = 'msg on ' + kind; m.textContent = t; setTimeout(() => { m.className = 'msg'; }, 4000); };
  const when = s => { const d = new Date(s); if (isNaN(d)) return ''; const p = n => String(n).padStart(2, '0'); return `${p(d.getDate())}/${p(d.getMonth() + 1)} · ${p(d.getHours())}:${p(d.getMinutes())}`; };

  function loginView(err) {
    $('#out').style.display = 'none';
    app().innerHTML = `<div class="card" style="max-width:420px;margin:30px auto">
      <h1>دخول مسؤول مكتب الإعلام</h1>
      <form id="lf">
        <label class="fl" for="e">البريد</label><input id="e" type="text" autocomplete="username" dir="ltr">
        <label class="fl" for="p">كلمة المرور</label><input id="p" type="password" autocomplete="current-password" dir="ltr">
        <div class="row" style="margin-top:14px"><button class="btn" type="submit">دخول</button></div>
      </form>
      <div class="msg ${err ? 'on err' : ''}" id="msg">${esc(err || '')}</div>
      <p style="font-size:12.5px;color:#6f6f70;margin:12px 0 0">هاد الدخول لمسؤول مكتب الإعلام (أو مدير الهيئة) بس. الطلاب ما بحتاجوا حساب — بيفتحوا رابط الفعالية ويرفعوا صورهم.</p>
    </div>`;
    $('#lf').onsubmit = async e => {
      e.preventDefault();
      try {
        await api('/admin/login', { method: 'POST', body: { email: $('#e').value, password: $('#p').value } });
        await boot();
      } catch (er) { flash(er.message); }
    };
  }

  async function boot() {
    try { me = await api('/admin/me'); }
    catch (e) { me = null; return loginView(e.status === 401 ? '' : e.message); }
    $('#out').style.display = '';
    if (view === 'detail' && cur) return detail(cur);
    return list();
  }


  function created(g) {
    view = 'created';
    app().innerHTML = `
      <h1>الفعالية جاهزة ✅</h1>
      <div class="card">
        <b style="display:block;font-size:16px;margin-bottom:2px">${esc(g.title || '')}</b>
        <small style="color:#8a8a8a;font-size:12.5px">صار إلها رابط رفع ومعرض. هاد اللي بتنشره عالطلاب.</small>
        <div class="link"><input readonly value="${esc(g.link)}" id="lk"><button class="btn gh" id="cp" type="button">نسخ الرابط</button><button class="btn gh" id="cq" type="button">الـQR</button></div>
        <div class="row" style="margin-top:12px">
          <button class="btn" id="go" type="button">لوحة الفعالية والتدقيق</button>
          <a class="btn gh" href="${esc(g.link)}" target="_blank" rel="noopener" style="text-align:center;text-decoration:none">افتح صفحة الطالب</a>
        </div>
        <div class="msg" id="msg"></div>
      </div>
      <div class="card">
        <b style="display:block;margin-bottom:6px">شو بعد؟</b>
        <ol style="margin:0;padding-inline-start:20px;font-size:13.5px;line-height:2;color:#c9c9c9">
          <li>انسخ الرابط أو نزّل الـQR واطبعه / اعرضه عالشاشة.</li>
          <li>انشره بين الطلاب — الرابط بينفتح من الموبايل بلا تطبيق وبلا حساب.</li>
          <li>افتح «لوحة الفعالية» من وقت للتاني لتدقيق الصور والمقاطع.</li>
          <li>بعد الفعالية: نزّل الأرشيف (ZIP) وبعدها فرّغ المكان.</li>
        </ol>
      </div>`;
    $('#cp').onclick = () => { const i = $('#lk'); i.select(); navigator.clipboard?.writeText(i.value).catch(() => {}); flash('انتسخ الرابط', 'ok'); };
    $('#cq').onclick = () => qrModal(g.id);
    $('#go').onclick = () => { view = 'detail'; cur = g.id; detail(g.id); };
  }

  const SECS = [['tickets', 'التذاكر'], ['reply', 'الرد على الطلاب'], ['calendar', 'الرزنامة'], ['events', 'الفعاليات'], ['media', 'الصور والفيديوهات'], ['stats', 'الإحصائيات'], ['account', 'الحساب']];
  const STL = { new: 'جديدة', in_review: 'قيد المراجعة', forwarded: 'محوّلة', resolved: 'منجزة', published_faq: 'منشورة' };

  function frame(inner, title) {
    app().innerHTML = `<div class="shell"><aside class="side">${SECS.map(([k, t]) => `<button data-sec="${k}" class="${sec === k ? 'on' : ''}" type="button">${t}</button>`).join('')}</aside><section class="content">${title ? `<h2 class="vtitle">${esc(title)}</h2>` : ''}${inner}</section></div>`;
    document.querySelectorAll('.side button').forEach(b => b.onclick = () => { sec = b.dataset.sec; view = 'list'; cur = null; boot(); });
  }

  function galleriesInner(gs) {
    const create = sec !== 'events' ? '' : `<div class="card">
        <h2>فعالية جديدة</h2>
        <form id="nf">
          <div class="row">
            <div><label class="fl" for="t">اسم الفعالية</label><input id="t" maxlength="120" placeholder="احتفال عيد التحرير"></div>
            <div><label class="fl" for="d">التاريخ</label><input id="d" type="date"></div>
          </div>
          <label class="fl" for="s">سطر توضيحي (اختياري)</label><input id="s" maxlength="160" placeholder="كلية الحقوق – الساحة الرئيسية">
          <label class="fl" for="sl">اسم الرابط (اختياري، أحرف إنكليزية)</label><input id="sl" maxlength="40" dir="ltr" placeholder="tahrir-2026">
          <label class="fl" for="ql">الاسم اللي بيطلع تحت الكود (اختياري)</label><input id="ql" maxlength="80" placeholder="احتفال عيد التحرير">
          <small style="display:block;color:#8a8a8a;font-size:12px;margin-top:6px">إذا تركته فاضي، بينكتب اسم الفعالية تحت الكود.</small>
          <div class="row" style="margin-top:14px"><button class="btn" type="submit">أنشئ رابط الرفع</button></div>
        </form>
        <div class="msg" id="msg"></div>
      </div>`;
    const hint = sec === 'media' ? '<div class="vhint">اختار فعالية تحت: بتشوف صورها وفيديوهاتها، وبتقدر ترفع، تحذف، أو تأرشف.</div>' : '';
    return create + hint + `<h2 class="vsub">روابط الرفع والمعارض (${gs.length})</h2>` + (gs.length ? gs.map(g => `
        <div class="gal">
          <div class="m">
            <b>${esc(g.title)}</b>
            <small>${esc(g.date || '')}${g.status === 'closed' ? ' · الرفع مقفول' : ''}</small>
            <div style="margin-top:5px">
              <span class="pill p">${g.counts.pending} معلّقة</span>
              <span class="pill a">${g.counts.approved} منشورة</span>
              ${g.counts.videos ? `<span class="pill">${g.counts.videos} فيديو</span>` : ''}
              <span class="pill">${(g.counts.bytes / 1048576).toFixed(0)} م.ب</span>
              ${g.counts.rejected ? `<span class="pill r">${g.counts.rejected} مرفوضة</span>` : ''}
            </div>
            <div class="link"><div class="lk" id="lk${g.id}" dir="ltr">${esc(g.link)}</div><button class="btn gh" data-copy="${g.id}" type="button">نسخ</button><button class="btn gh" data-qr="${g.id}" type="button">QR</button></div>
          </div>
          <div style="display:flex;flex-direction:column;gap:6px">
            <button class="btn" data-open="${g.id}">كل الصور (${g.counts.approved + g.counts.pending + g.counts.rejected})</button>
            <button class="btn gh" data-view="${esc(g.link)}">رابط الرفع للطلاب</button>
          </div>
        </div>`).join('') : '<div class="empty">ما في فعاليات بعد. أنشئ وحدة من فوق.</div>');
  }

  function accountView() {
    frame(`<div class="card">
        <small style="color:#8a8a8a;font-size:12.5px;display:block;margin-bottom:8px">الحساب دائم — ما في انتهاء صلاحية ولا إعادة ضبط تلقائية. إذا غيّرت كلمة المرور، بتنسكّر كل الجلسات القديمة وبتسجّل دخول من جديد.</small>
        <label class="fl" for="ae">البريد الإلكتروني</label><input id="ae" dir="ltr" value="${esc(me.email || '')}">
        <label class="fl" for="ap">كلمة المرور الحالية</label><input id="ap" type="password" dir="ltr" autocomplete="current-password">
        <label class="fl" for="an">كلمة مرور جديدة (اختياري، 8 أحرف على الأقل)</label><input id="an" type="password" dir="ltr" autocomplete="new-password">
        <div class="row" style="margin-top:12px"><button class="btn" id="asave" type="button">حفظ بيانات الحساب</button></div>
        <div class="msg" id="am"></div>
      </div>`, 'الحساب');
    $('#asave').onclick = async () => {
      const m = $('#am'); const say = (t, k) => { m.className = 'msg on ' + k; m.textContent = t; };
      try {
        await api('/admin/account', { method: 'POST', body: { email: $('#ae').value, current_password: $('#ap').value, new_password: $('#an').value } });
        say('انحفظ. بتحتاج تسجّل دخول من جديد.', 'ok');
        setTimeout(() => location.reload(), 1500);
      } catch (e) { say(e.message, 'err'); }
    };
  }

  function ticketCard(t, openForm) {
    return `<div class="tcard">
      <div class="th"><b>${esc(t.number)}</b><span class="stt ${t.status}">${esc(t.status_ar)}</span></div>
      <div class="meta2">${esc(t.category_ar)} · ${esc(t.faculty)} · السنة ${esc(t.year)} · ${when(t.at)}</div>
      <p class="tmsg">${esc(t.message)}</p>
      <details ${openForm ? 'open' : ''}>
        <summary>${t.reply ? 'الرد الحالي / تعديل' : 'اكتب الرد'}</summary>
        <div class="rbox">
          <textarea class="ta" data-reply="${t.id}" rows="4" placeholder="اكتب جواب الهيئة على السؤال...">${esc(t.reply || '')}</textarea>
          <div class="row" style="margin-top:8px;align-items:center;gap:10px;flex-wrap:wrap">
            <select data-status="${t.id}" style="flex:0;min-width:150px">
              ${['new', 'in_review', 'forwarded', 'resolved'].map(k => `<option value="${k}" ${t.status === k || (t.status === 'published_faq' && k === 'resolved') ? 'selected' : ''}>${STL[k]}</option>`).join('')}
            </select>
            <label class="chk2"><input type="checkbox" data-pub="${t.id}" ${t.is_public ? 'checked' : ''}> انشر الجواب بالبوابة (أرشيف «أنت تسأل»)</label>
            <button class="btn" data-save="${t.id}" type="button">حفظ ونشر</button>
            <button class="btn gh" data-tdel="${t.id}" type="button">حذف</button>
          </div>
          <div class="msg" data-m="${t.id}"></div>
        </div>
      </details>
    </div>`;
  }

  async function ticketsView(mode) {
    let rows = [];
    try { rows = await api('/admin/tickets'); } catch (e) { return flash(e.message); }
    const list = mode === 'reply' ? rows.filter(t => t.status === 'new' || t.status === 'in_review') : rows;
    const head = mode === 'reply'
      ? `<div class="vhint">الأسئلة اللي لسا بلا جواب. اكتب الرد، فعّل «انشر الجواب بالبوابة»، واحفظ — الطالب بيشوفه على صفحته وبأرشيف «أنت تسأل».</div>`
      : `<div class="vhint">كل أسئلة الطلاب (${rows.length}). اضغط على أي تذكرة لتكتب الرد أو تغيّر الحالة.</div>`;
    frame(head + (list.length ? list.map(t => ticketCard(t, mode === 'reply')).join('') : '<div class="empty">ما في أسئلة جديدة.</div>'), mode === 'reply' ? 'الرد على الطلاب' : 'التذاكر');
    document.querySelectorAll('[data-tdel]').forEach(b => b.onclick = async () => {
      if (!confirm('تحذف هالتذكرة نهائياً؟')) return;
      try { await api('/admin/tickets/' + b.dataset.tdel, { method: 'DELETE' }); boot(); } catch (e) { flash(e.message); }
    });
    document.querySelectorAll('[data-save]').forEach(b => b.onclick = async () => {
      const id = b.dataset.save, m = document.querySelector(`[data-m="${id}"]`);
      const reply = document.querySelector(`[data-reply="${id}"]`).value.trim();
      const status = document.querySelector(`[data-status="${id}"]`).value;
      const pub = document.querySelector(`[data-pub="${id}"]`).checked;
      b.disabled = true;
      try {
        await api('/admin/tickets/' + id, { method: 'PATCH', body: { status, reply, is_public: pub } });
        m.className = 'msg on ok'; m.textContent = pub && reply ? 'انحفظ واننشر بالبوابة ✅' : 'انحفظ ✅';
        setTimeout(() => boot(), 900);
      } catch (e) { m.className = 'msg on err'; m.textContent = e.message; b.disabled = false; }
    });
  }

  function dtLocal(v) { if (!v) return ''; const d = new Date(v); if (isNaN(d)) return ''; const p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; }

  async function calendarView() {
    let evs = [];
    try { evs = await api('/admin/events'); } catch (e) { return flash(e.message); }
    frame(`<div class="card">
        <h2 id="efh">فعالية جديدة بالرزنامة</h2>
        <input type="hidden" id="eid">
        <div class="row"><div><label class="fl" for="et">العنوان</label><input id="et" maxlength="160" placeholder="ندوة مفتوحة"></div>
          <div><label class="fl" for="ef">الكلية</label><input id="ef" maxlength="60" placeholder="عام"></div></div>
        <div class="row"><div><label class="fl" for="es">البداية</label><input id="es" type="datetime-local"></div>
          <div><label class="fl" for="ee">النهاية (اختياري)</label><input id="ee" type="datetime-local"></div></div>
        <label class="fl" for="el">المكان</label><input id="el" maxlength="160" placeholder="قاعة المؤتمرات">
        <label class="fl" for="ed">الوصف (اختياري)</label><textarea id="ed" class="ta" rows="2" maxlength="1000"></textarea>
        <div class="row" style="margin-top:12px;gap:8px"><button class="btn" id="esave" type="button">حفظ الفعالية</button><button class="btn gh" id="ecancel" type="button" style="display:none">إلغاء التعديل</button></div>
        <div class="msg" id="em"></div>
      </div>
      <h2 class="vsub">الفعاليات بالرزنامة (${evs.length})</h2>
      ${evs.length ? evs.map(e => `<div class="tcard"><div class="th"><b>${esc(e.title)}</b><span class="stt">${esc(e.start ? when(e.start) : '')}</span></div>
        <div class="meta2">${esc(e.faculty)} · ${esc(e.location || 'المكان يُعلن لاحقاً')} · ${esc(e.status)}</div>
        ${e.description ? `<p class="tmsg">${esc(e.description)}</p>` : ''}
        <div class="row" style="gap:8px"><button class="btn gh" data-edit="${e.id}" type="button">تعديل</button><button class="btn gh" data-del="${e.id}" type="button">حذف</button></div></div>`).join('') : '<div class="empty">ما في فعاليات بالرزنامة.</div>'}`, 'الرزنامة');
    const fill = e => { $('#eid').value = e ? e.id : ''; $('#et').value = e ? e.title : ''; $('#ef').value = e ? e.faculty : ''; $('#es').value = e ? dtLocal(e.start) : ''; $('#ee').value = e ? dtLocal(e.end) : ''; $('#el').value = e ? e.location : ''; $('#ed').value = e ? e.description : ''; $('#efh').textContent = e ? 'تعديل الفعالية' : 'فعالية جديدة بالرزنامة'; $('#ecancel').style.display = e ? '' : 'none'; };
    $('#esave').onclick = async () => {
      const m = $('#em'); m.className = 'msg on err';
      const body = { title: $('#et').value, faculty: $('#ef').value || 'عام', start: $('#es').value, end: $('#ee').value, location: $('#el').value, description: $('#ed').value };
      if (!body.title.trim()) { m.textContent = 'اكتب عنوان الفعالية'; return; }
      if (!body.start) { m.textContent = 'حدّد وقت البداية'; return; }
      try {
        const id = $('#eid').value;
        if (id) await api('/admin/events/' + id, { method: 'PATCH', body });
        else await api('/admin/events', { method: 'POST', body });
        boot();
      } catch (e) { m.textContent = e.message; }
    };
    $('#ecancel').onclick = () => fill(null);
    document.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => { fill(evs.find(x => String(x.id) === b.dataset.edit)); window.scrollTo(0, 0); });
    document.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
      if (!confirm('تحذف هالفعالية من الرزنامة؟')) return;
      try { await api('/admin/events/' + b.dataset.del, { method: 'DELETE' }); boot(); } catch (e) { flash(e.message); }
    });
  }

  async function statsView() {
    let st = {};
    try { st = await api('/admin/stats'); } catch (e) { return flash(e.message); }
    const box = (n, t) => `<div class="stat"><b>${n}</b><span>${t}</span></div>`;
    frame(`<div class="stats">${box(st.photos, 'صورة منشورة')}${box(st.videos, 'فيديو منشور')}${box(st.pending, 'بانتظار التدقيق')}${box(st.galleries, 'فعالية إلها معرض')}${box(st.events_total, 'فعالية بالرزنامة')}${box(st.tickets_total, 'سؤال من الطلاب')}${box(st.tickets_new, 'سؤال بلا جواب')}${box(st.faq, 'جواب منشور')}</div>`, 'الإحصائيات');
  }

  async function list() {
    view = 'list'; cur = null;
    if (sec === 'account') return accountView();
    if (sec === 'tickets') return ticketsView('all');
    if (sec === 'reply') return ticketsView('reply');
    if (sec === 'calendar') return calendarView();
    if (sec === 'stats') return statsView();
    let gs = [];
    try { gs = await api('/admin/galleries'); } catch (e) { return flash(e.message); }
    frame(galleriesInner(gs), sec === 'media' ? 'الصور والفيديوهات' : 'الفعاليات');
    const nf = $('#nf');
    if (nf) nf.onsubmit = async e => {
      e.preventDefault();
      try {
        const r = await api('/admin/galleries', { method: 'POST', body: { title: $('#t').value, date: $('#d').value, subtitle: $('#s').value, slug: $('#sl').value, qr_label: $('#ql') ? $('#ql').value : '' } });
        await navigator.clipboard?.writeText(r.link).catch(() => {});
        created(r);
      } catch (er) { flash(er.message); }
    };
    app().onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.open) return detail(b.dataset.open);
      if (b.dataset.view) return window.open(b.dataset.view, '_blank');
      if (b.dataset.copy) { const t = $('#lk' + b.dataset.copy).textContent; navigator.clipboard?.writeText(t).catch(() => {}); b.textContent = 'انتسخ'; setTimeout(() => b.textContent = 'نسخ', 1500); }
      if (b.dataset.qr) return qrModal(b.dataset.qr);
    };
  }


  function shrinkImg(file, maxSide, q) {
    return new Promise(res => {
      const url = URL.createObjectURL(file); const img = new Image();
      img.onload = () => {
        let { width: w, height: h } = img; const k = Math.min(1, maxSide / Math.max(w, h));
        w = Math.round(w * k); h = Math.round(h * k);
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        c.getContext('2d').drawImage(img, 0, 0, w, h); URL.revokeObjectURL(url);
        c.toBlob(b => res(b), 'image/jpeg', q);
      };
      img.onerror = () => { URL.revokeObjectURL(url); res(null); };
      img.src = url;
    });
  }
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
  }
  const loadImg = src => new Promise(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
  function wrapText(ctx, text, x, y, maxW, lh) {
    const words = String(text).split(' '); let line = '', lines = [];
    for (const w of words) { const t = line ? line + ' ' + w : w; if (ctx.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t; }
    if (line) lines.push(line);
    lines.slice(0, 3).forEach((l, i) => ctx.fillText(l, x, y + i * lh));
    return lines.length;
  }
  async function drawQR(cv, title, link) {
    const ctx = cv.getContext('2d'), W = cv.width, H = cv.height;
    try { await document.fonts.ready; } catch {}
    ctx.fillStyle = '#0b0b0b'; ctx.fillRect(0, 0, W, H);
    const logo = await loadImg('/logo.png');
    if (logo) { roundRect(ctx, W / 2 - 105, 80, 210, 210, 34); ctx.fillStyle = '#fff'; ctx.fill(); ctx.drawImage(logo, W / 2 - 88, 97, 176, 176); }
    const size = 1140, px = (W - size) / 2, py = 340;
    roundRect(ctx, px - 40, py - 40, size + 80, size + 80, 46); ctx.fillStyle = '#fff'; ctx.fill();
    const qr = qrcode(0, 'M'); qr.addData(link); qr.make();
    const n = qr.getModuleCount(), q = 4, cell = size / (n + q * 2);
    ctx.fillStyle = '#0f7a3a';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) ctx.fillRect(px + (c + q) * cell, py + (r + q) * cell, Math.ceil(cell) + 0.4, Math.ceil(cell) + 0.4);
    const ls = 200, lx = px + size / 2 - ls / 2, ly = py + size / 2 - ls / 2;
    roundRect(ctx, lx - 16, ly - 16, ls + 32, ls + 32, 28); ctx.fillStyle = '#fff'; ctx.fill();
    if (logo) ctx.drawImage(logo, lx, ly, ls, ls);
    ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.font = '700 76px Cairo, sans-serif';
    const lines = wrapText(ctx, title, W / 2, py + size + 150, W - 240, 88);
    const y2 = py + size + 150 + (lines - 1) * 88;
    ctx.fillStyle = '#f37041'; ctx.fillRect(W / 2 - 90, y2 + 42, 180, 7);
    ctx.fillStyle = '#a3a3a3'; ctx.font = '500 40px Cairo, sans-serif';
    ctx.fillText('امسح الكود وارفع صورك من الفعالية', W / 2, y2 + 122);
    ctx.fillStyle = '#fff'; ctx.font = '700 40px Cairo, sans-serif';
    ctx.fillText('الهيئة الطلابية – جامعة الزيتونة الدولية', W / 2, H - 84);
  }
  async function qrModal(id) {
    let g;
    try { g = await api('/admin/galleries/' + id); } catch (e) { return flash(e.message); }
    const ov = document.createElement('div'); ov.className = 'qrov';
    ov.innerHTML = `<div class="qrc"><canvas id="qcv" width="1600" height="2200"></canvas>
      <div class="qrr"><button class="btn" id="qdl" type="button">نزّل PNG للطباعة</button><button class="btn gh" id="qcl" type="button">إغلاق</button></div>
      <small>1600×2200 بكسل · جاهز للطباعة أو للعرض على شاشة</small></div>`;
    document.body.appendChild(ov);
    try { await drawQR($('#qcv'), g.qr_label || g.title, g.link); } catch (e) { flash('ما قدرنا نرسم الكود: ' + e.message); }
    $('#qdl').onclick = () => $('#qcv').toBlob(b => {
      if (!b) return flash('ما نزل الملف، جرّب مرة تانية');
      const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'QR-' + g.slug + '.png';
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      flash('نزل الملف: QR-' + g.slug + '.png', 'ok');
    }, 'image/png');
    $('#qcl').onclick = () => ov.remove();
    ov.onclick = e => { if (e.target === ov) ov.remove(); };
  }

  async function detail(id) {
    view = 'detail'; cur = id;
    let g;
    try { g = await api('/admin/galleries/' + id); } catch (e) { return flash(e.message); }
    if (!g.counts.pending && filter === 'pending') filter = 'approved';
    const rows = g.photos.filter(p => p.status === filter);
    const tabs = [['pending', 'معلّقة ' + g.counts.pending], ['approved', 'منشورة ' + g.counts.approved], ['rejected', 'مرفوضة ' + g.counts.rejected]];
    app().innerHTML = `
      <button class="btn gh" id="back" type="button" style="margin-bottom:12px">→ الصور والفيديوهات</button>
      <div class="card">
        <h1 style="margin:0 0 4px">${esc(g.title)}</h1>
        <small style="color:#6f6f70">${esc(g.date || '')} · ${g.status === 'closed' ? 'الرفع مقفول' : 'الرفع مفتوح'}</small>
        <div class="link"><input readonly value="${esc(g.link)}" id="lk"><button class="btn gh" id="cp" type="button">نسخ الرابط</button><button class="btn gh" id="qrp" type="button">الـQR</button></div>
        <div class="row" style="margin-top:11px;align-items:flex-end">
          <div><label class="fl" for="ql2">الاسم اللي بيطلع تحت الكود</label><input id="ql2" maxlength="80" value="${esc(g.qr_label || '')}" placeholder="${esc(g.title)}"></div>
          <button class="btn gh" id="qlsave" type="button" style="flex:none">حفظ الاسم</button>
        </div>
        <div class="row" style="margin-top:11px">
          <button class="btn gh" id="tog">${g.status === 'closed' ? 'افتح الرفع' : 'اقفل الرفع'}</button>
          <button class="btn gh" id="open">افتح رابط الرفع للطلاب</button>
        </div>
        <div class="row" style="margin-top:8px">
          <a class="btn gh" id="arch" href="/api/gal/admin/galleries/${g.id}/archive" style="text-align:center;text-decoration:none;display:block">تنزيل أرشيف الفعالية (ZIP)</a>
          <button class="btn gh" id="clr">تفريغ المكان بعد الأرشيف</button>
        </div>
        <div class="row" style="margin-top:8px">
          <button class="btn" id="man" type="button">ارفع من موبايلك (بينحفظ بالمكتب)</button>
        </div>
        <input type="file" id="manf" accept="image/*,video/*" multiple hidden>
        <div class="msg" id="manm"></div>
        <small style="color:#6f6f70;display:block;margin-top:7px">${g.counts.videos} فيديو · ${g.counts.bytes ? (g.counts.bytes / 1048576).toFixed(0) + ' م.ب' : '0 م.ب'}${g.counts.archived ? ` · ${g.counts.archived} مؤرشف` : ''}</small>
        <div class="msg" id="msg"></div>
      </div>
      <div class="tabs">${tabs.map(([k, l]) => `<button data-f="${k}" class="${filter === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      ${rows.length ? `<div class="ph">${rows.map(p => `
        <figure>
          ${p.kind === 'video'
            ? `<video src="${esc(p.url)}" ${p.thumb ? `poster="${esc(p.thumb)}"` : ''} controls playsinline preload="none" style="width:100%;aspect-ratio:1;object-fit:cover;background:#000"></video>`
            : `<img src="${esc(p.thumb)}" data-full="${esc(p.url)}" alt="">`}
          <figcaption>${esc(p.name)} · ${when(p.at)}</figcaption>
          <div class="acts">
            ${p.status !== 'approved' ? `<button class="ok" data-ap="${p.id}">موافقة</button>` : ''}
            ${p.status !== 'rejected' ? `<button class="no" data-rj="${p.id}">رفض</button>` : ''}
            ${p.status === 'approved' ? `<button class="no" data-rj="${p.id}">إخفاء</button>` : ''}
          </div>
        </figure>`).join('')}</div>` : `<div class="empty">ما في صور ${filter === 'pending' ? 'بانتظار التدقيق' : filter === 'approved' ? 'منشورة' : 'مرفوضة'}.</div>`}`;
    $('#back').onclick = () => { sec = 'media'; list(); };
    $('#cp').onclick = () => { const i = $('#lk'); i.select(); navigator.clipboard?.writeText(i.value).catch(() => {}); flash('انتسخ الرابط', 'ok'); };
    $('#qrp').onclick = () => qrModal(cur);
    const manMsg = (t, k) => { const m = $('#manm'); m.className = 'msg on ' + k; m.textContent = t; };
    $('#man').onclick = () => $('#manf').click();
    $('#manf').onchange = async () => {
      const fs = [...$('#manf').files]; if (!fs.length) return;
      let ok = 0, bad = 0, last = '';
      for (let i = 0; i < fs.length; i++) {
        const f = fs[i];
        manMsg(`عم نرفع ${i + 1} من ${fs.length}…`, 'work');
        try {
          let body = f, ct = f.type || 'image/jpeg';
          if (/^image\//.test(ct) && f.size > 8e6) {
            body = await shrinkImg(f, 2600, 0.9); ct = 'image/jpeg';
            if (!body || body.size > 8e6) throw new Error('الصورة أكبر من 8 ميجا');
          }
          if (/^video\//.test(ct) && f.size > 45e6) throw new Error('المقطع أكبر من 45 ميجا');
          const r = await fetch(`/api/gal/e/${g.slug}/upload?name=${encodeURIComponent('مكتب الإعلام')}`, { method: 'POST', headers: { 'content-type': ct }, body });
          const j = await r.json().catch(() => ({}));
          if (!r.ok) throw new Error(j.error || 'فشل الرفع');
          ok++;
        } catch (e) { bad++; last = e.message; }
      }
      $('#manf').value = '';
      if (ok && !bad) manMsg(`انرفع ${ok} وانحفظ بالمكتب.`, 'ok');
      else if (ok) manMsg(`انرفع ${ok}، وفشل ${bad}${last ? ' — ' + last : ''}.`, 'work');
      else manMsg(last || 'ما انرفع ولا ملف.', 'err');
      detail(cur);
    };
    $('#qlsave').onclick = async () => {
      try { await api('/admin/galleries/' + cur, { method: 'PATCH', body: { qr_label: $('#ql2').value } }); flash('انحفظ الاسم — الـQR صار بيطلع فيه', 'ok'); }
      catch (e) { flash(e.message); }
    };
    $('#open').onclick = () => window.open(g.link, '_blank');
    $('#clr').onclick = async () => {
      if (!confirm('بعد ما تنزّل الأرشيف: بنمسح كل الصور والمقاطع من المساحة وبيفضى المعرض. متأكد؟')) return;
      try { await api('/admin/galleries/' + id + '/clear', { method: 'POST' }); detail(id); flash('تفضّى المكان', 'ok'); } catch (e) { flash(e.message); }
    };
    $('#tog').onclick = async () => { try { await api('/admin/galleries/' + id, { method: 'PATCH', body: { status: g.status === 'closed' ? 'open' : 'closed' } }); detail(id); } catch (e) { flash(e.message); } };
    app().onclick = async e => {
      const img = e.target.closest('img[data-full]');
      if (img) { $('#lbimg').src = img.dataset.full; $('#lb').classList.add('on'); return; }
      const b = e.target.closest('button'); if (!b) return;
      try {
        if (b.dataset.f) { filter = b.dataset.f; return detail(id); }
        if (b.dataset.ap) { await api('/admin/photos/' + b.dataset.ap, { method: 'PATCH', body: { status: 'approved' } }); return detail(id); }
        if (b.dataset.rj) { await api('/admin/photos/' + b.dataset.rj, { method: 'PATCH', body: { status: 'rejected' } }); return detail(id); }
      } catch (er) { flash(er.message); }
    };
  }

  $('#lb').onclick = () => { $('#lb').classList.remove('on'); $('#lbimg').src = ''; };
  $('#out').onclick = async () => { try { await api('/admin/logout', { method: 'POST' }); } catch {} me = null; loginView(); };
  boot();
})();
