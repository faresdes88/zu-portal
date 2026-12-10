(() => {
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const slug = (location.pathname.match(/^\/e\/([A-Za-z0-9_-]{2,40})\/?$/) || [])[1] || '';
  const MAXFILES = 10;
  let files = [], gallery = null, busy = false;

  const msg = (t, kind) => { const m = $('#msg'); m.className = 'msg on ' + kind; m.textContent = t; };
  const hide = () => { $('#msg').className = 'msg'; };

  async function load() {
    try {
      const r = await fetch('/api/gal/e/' + slug, { headers: { accept: 'application/json' } });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'الرابط غير صحيح');
      gallery = await r.json();
    } catch (e) {
      $('#title').textContent = 'الرابط غير صحيح';
      $('#sub').textContent = 'تأكد من الرابط اللي وصلك من الهيئة الطلابية.';
      $('#upCard').style.display = 'none';
      return;
    }
    document.title = gallery.title + ' – صور الفعالية';
    $('#title').textContent = gallery.title;
    $('#sub').textContent = [gallery.subtitle, gallery.date].filter(Boolean).join(' · ');
    if (gallery.logo) $('#lg').src = gallery.logo;
    if (!gallery.open) {
      $('#upCard').innerHTML = '<h2>الرفع مقفول</h2><p class="hint" style="margin:0">هذه الفعالية ما بتقبل صور جديدة حالياً.</p>';
    }
    render();
  }

  function render() {
    const g = $('#grid'), e = $('#gempty');
    const ph = (gallery && gallery.photos) || [];
    $('#gcount').textContent = ph.length ? ph.length + ' صورة منشورة' : '';
    if (!ph.length) { g.innerHTML = ''; e.style.display = 'block'; return; }
    e.style.display = 'none';
    g.innerHTML = ph.map(p => `<a href="${esc(p.url)}" data-full="${esc(p.url)}"><img loading="lazy" src="${esc(p.thumb)}" alt="صورة من الفعالية"></a>`).join('');
  }

  function drawThumbs() {
    $('#thumbs').innerHTML = files.map((f, i) => `<div class="thumb"><img src="${f.preview}" alt=""><i data-i="${i}">×</i></div>`).join('');
    $('#sendBtn').disabled = !files.length || busy;
  }

  async function shrink(file, max, q) {
    let bmp;
    try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
    catch { bmp = await createImageBitmap(file); }
    const sc = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const w = Math.max(1, Math.round(bmp.width * sc)), h = Math.max(1, Math.round(bmp.height * sc));
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); ctx.drawImage(bmp, 0, 0, w, h);
    if (bmp.close) bmp.close();
    return await new Promise(r => c.toBlob(r, 'image/jpeg', q));
  }

  $('#pickBtn').onclick = () => $('#file').click();
  $('#file').onchange = e => {
    hide();
    const add = [...e.target.files].filter(f => /^image\//.test(f.type));
    e.target.value = '';
    if (!add.length) return msg('الملفات المختارة مش صور.', 'err');
    if (files.length + add.length > MAXFILES) return msg('الحد ' + MAXFILES + ' صور بالمرة الوحدة.', 'err');
    for (const f of add) files.push({ file: f, preview: URL.createObjectURL(f) });
    drawThumbs();
  };
  $('#thumbs').onclick = e => {
    const i = e.target.dataset && e.target.dataset.i;
    if (i == null) return;
    URL.revokeObjectURL(files[+i].preview); files.splice(+i, 1); drawThumbs();
  };
  $('#nm').oninput = () => { if (files.length) hide(); };

  $('#sendBtn').onclick = async () => {
    if (busy) return;
    const name = $('#nm').value.trim();
    if (name.length < 2) return msg('اكتب اسمك أول.', 'err');
    if (!$('#ok').checked) return msg('لازم توافق على الجملة فوق قبل الإرسال.', 'err');
    if (!files.length) return msg('اختر صورة على الأقل.', 'err');
    busy = true; $('#sendBtn').disabled = true; $('#pickBtn').disabled = true;
    let done = 0, failed = 0;
    for (let i = 0; i < files.length; i++) {
      msg(`عم نرفع الصورة ${i + 1} من ${files.length}…`, 'work');
      try {
        const full = await shrink(files[i].file, 1600, 0.82);
        if (!full) throw new Error('ما قدرنا نقرأ الصورة');
        const r = await fetch(`/api/gal/e/${slug}/upload?name=${encodeURIComponent(name)}`, { method: 'POST', headers: { 'content-type': 'image/jpeg' }, body: full });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || 'فشل الرفع');
        done++;
        try {
          const th = await shrink(files[i].file, 480, 0.7);
          if (th) fetch(`/api/gal/e/${slug}/upload?pid=${j.id}`, { method: 'POST', headers: { 'content-type': 'image/jpeg' }, body: th }).catch(() => {});
        } catch {}
      } catch (e) { failed++; console.log('upload failed', e.message); }
    }
    busy = false; $('#pickBtn').disabled = false;
    if (done && !failed) {
      files.forEach(f => URL.revokeObjectURL(f.preview)); files = []; drawThumbs(); $('#ok').checked = false;
      msg(`تم إرسال ${done} ${done === 1 ? 'صورة' : 'صور'}. بتنشر بالمعرض بعد موافقة مكتب الإعلام.`, 'ok');
    } else if (done && failed) {
      msg(`تم إرسال ${done}، وفشلت ${failed}. جرّب تعيد رفع الفاشلة.`, 'work');
    } else {
      msg('ما انرفعت ولا صورة. جرّب مرة تانية أو جرّب صورة أصغر.', 'err');
      $('#sendBtn').disabled = false;
    }
  };

  $('#grid').onclick = e => {
    const a = e.target.closest('a[data-full]'); if (!a) return;
    e.preventDefault(); $('#lbimg').src = a.dataset.full; $('#lb').classList.add('on');
  };
  $('#lb').onclick = () => { $('#lb').classList.remove('on'); $('#lbimg').src = ''; };

  if (!slug) { $('#title').textContent = 'الرابط غير صحيح'; $('#upCard').style.display = 'none'; }
  else load();
})();
