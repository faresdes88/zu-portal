(() => {
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const app = () => $('#app');
  let me = null, view = 'list', cur = null, filter = 'pending';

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

  async function list() {
    view = 'list'; cur = null;
    let gs = [];
    try { gs = await api('/admin/galleries'); } catch (e) { return flash(e.message); }
    app().innerHTML = `
      <h1>صور الفعاليات</h1>
      <div class="card">
        <h2>فعالية جديدة</h2>
        <form id="nf">
          <div class="row">
            <div><label class="fl" for="t">اسم الفعالية</label><input id="t" maxlength="120" placeholder="احتفال عيد التحرير"></div>
            <div><label class="fl" for="d">التاريخ</label><input id="d" type="date"></div>
          </div>
          <label class="fl" for="s">سطر توضيحي (اختياري)</label><input id="s" maxlength="160" placeholder="كلية الحقوق – الساحة الرئيسية">
          <label class="fl" for="sl">اسم الرابط (اختياري، أحرف إنكليزية)</label><input id="sl" maxlength="40" dir="ltr" placeholder="tahrir-2026">
          <div class="row" style="margin-top:14px"><button class="btn" type="submit">أنشئ رابط الرفع</button></div>
        </form>
        <div class="msg" id="msg"></div>
      </div>
      <h2 style="margin:18px 4px 10px;font-size:15px;color:#6f6f70">الفعاليات (${gs.length})</h2>
      ${gs.length ? gs.map(g => `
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
            <div class="link"><div class="lk" id="lk${g.id}" dir="ltr">${esc(g.link)}</div><button class="btn gh" data-copy="${g.id}" type="button">نسخ</button></div>
          </div>
          <div style="display:flex;flex-direction:column;gap:6px">
            <button class="btn" data-open="${g.id}">تدقيق (${g.counts.pending})</button>
            <button class="btn gh" data-view="${esc(g.link)}">المعرض</button>
          </div>
        </div>`).join('') : '<div class="empty">ما في فعاليات بعد. أنشئ وحدة من فوق.</div>'}`;
    $('#nf').onsubmit = async e => {
      e.preventDefault();
      try {
        const r = await api('/admin/galleries', { method: 'POST', body: { title: $('#t').value, date: $('#d').value, subtitle: $('#s').value, slug: $('#sl').value } });
        await navigator.clipboard?.writeText(r.link).catch(() => {});
        await list();
        flash('انعمل الرابط وانتسخ: ' + r.link, 'ok');
      } catch (er) { flash(er.message); }
    };
    app().onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.open) return detail(b.dataset.open);
      if (b.dataset.view) return window.open(b.dataset.view, '_blank');
      if (b.dataset.copy) { const t = $('#lk' + b.dataset.copy).textContent; navigator.clipboard?.writeText(t).catch(() => {}); b.textContent = 'انتسخ'; setTimeout(() => b.textContent = 'نسخ', 1500); }
    };
  }

  async function detail(id) {
    view = 'detail'; cur = id;
    let g;
    try { g = await api('/admin/galleries/' + id); } catch (e) { return flash(e.message); }
    const rows = g.photos.filter(p => p.status === filter);
    const tabs = [['pending', 'معلّقة ' + g.counts.pending], ['approved', 'منشورة ' + g.counts.approved], ['rejected', 'مرفوضة ' + g.counts.rejected]];
    app().innerHTML = `
      <button class="btn gh" id="back" type="button" style="margin-bottom:12px">→ كل الفعاليات</button>
      <div class="card">
        <h1 style="margin:0 0 4px">${esc(g.title)}</h1>
        <small style="color:#6f6f70">${esc(g.date || '')} · ${g.status === 'closed' ? 'الرفع مقفول' : 'الرفع مفتوح'}</small>
        <div class="link"><input readonly value="${esc(g.link)}" id="lk"><button class="btn gh" id="cp" type="button">نسخ الرابط</button></div>
        <div class="row" style="margin-top:11px">
          <button class="btn gh" id="tog">${g.status === 'closed' ? 'افتح الرفع' : 'اقفل الرفع'}</button>
          <button class="btn gh" id="open">افتح المعرض</button>
        </div>
        <div class="row" style="margin-top:8px">
          <a class="btn gh" id="arch" href="/api/gal/admin/galleries/${g.id}/archive" style="text-align:center;text-decoration:none;display:block">تنزيل أرشيف الفعالية (ZIP)</a>
          <button class="btn gh" id="clr">تفريغ المكان بعد الأرشيف</button>
        </div>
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
    $('#back').onclick = () => list();
    $('#cp').onclick = () => { const i = $('#lk'); i.select(); navigator.clipboard?.writeText(i.value).catch(() => {}); flash('انتسخ الرابط', 'ok'); };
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
