(() => {
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const slug = (location.pathname.match(/^\/e\/([A-Za-z0-9_-]{2,40})\/?$/) || [])[1] || '';
  const MAXFILES = 10;
  let files = [], gallery = null, busy = false;

  const msg = (t, kind, retry) => {
    const m = $('#msg'); m.className = 'msg on ' + kind;
    m.textContent = t;
    if (retry) { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn o'; b.textContent = 'حاول مرة أخرى'; b.style.marginTop = '10px'; b.onclick = () => { m.className = 'msg'; m.textContent = ''; $('#sendBtn').disabled = false; $('#sendBtn').click(); }; m.appendChild(document.createElement('div')).appendChild(b); }
  };
  const hide = () => { $('#msg').className = 'msg'; };

  async function load() {
    try {
      const r = await fetch('/api/gal/e/' + slug, { headers: { accept: 'application/json' } });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'الرابط غير صحيح');
      gallery = await r.json();
    } catch (e) {
      $('#title').textContent = 'الرابط غير صحيح';
      $('#sub').textContent = 'تأكد من الرابط الذي وصلك من الهيئة الطلابية.';
      $('#upCard').style.display = 'none';
      return;
    }
    document.title = gallery.title + ' – صور الفعالية';
    $('#title').textContent = gallery.title;
    $('#sub').textContent = [gallery.subtitle, gallery.date].filter(Boolean).join(' · ');
    if (gallery.logo) $('#lg').src = gallery.logo;
    if (!gallery.open) {
      $('#upCard').innerHTML = '<h2>الرفع مقفول</h2><p class="hint" style="margin:0">هذه الفعالية لا تقبل صوراً جديدة حالياً.</p>';
    }
  }

  function drawThumbs() {
    $('#thumbs').innerHTML = files.map((f, i) => `<div class="thumb"><img src="${f.preview}" alt=""><i data-i="${i}">×</i></div>`).join('');
    const sel=$('#sel'); if(sel){ const ph=files.filter(f=>!f.video).length, vd=files.filter(f=>f.video).length; sel.innerHTML = files.length? `المختار: <b>${files.length}</b> ملف${ph?` · ${ph} صورة`:''}${vd?` · ${vd} مقطع`:''} · ${(files.reduce((a,f)=>a+(f.size||0),0)/1048576).toFixed(1)} ميجا` : ''; sel.classList.toggle('on', !!files.length); }
    $('#sendBtn').disabled = !files.length || busy;
  }

  const isHeic = f => /hei[cf]/i.test(f.type || '') || /\.(heic|heif)$/i.test(f.name || '');
  // iPhone photos can arrive as HEIC; the browser can decode them on iOS, so re-encode to JPEG at full size
  async function heicToJpeg(file) {
    try {
      let bmp;
      try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
      catch { bmp = await createImageBitmap(file); }
      const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
      const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(bmp, 0, 0);
      if (bmp.close) bmp.close();
      return await new Promise(r => c.toBlob(r, 'image/jpeg', 0.92));
    } catch { return null; }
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

  function vidMeta(file) {
    return new Promise(res => {
      const v = document.createElement('video');
      v.preload = 'metadata'; v.muted = true; v.playsInline = true;
      v.onloadedmetadata = () => res({ dur: v.duration || 0, w: v.videoWidth, h: v.videoHeight, v });
      v.onerror = () => res(null);
      v.src = URL.createObjectURL(file);
    });
  }
  async function posterOf(file) {
    try {
      const i = await vidMeta(file); if (!i || !i.v.videoWidth) return null;
      const v = i.v; const t = Math.min(1, Math.max(0.1, (i.dur || 2) / 3));
      await new Promise(r => { v.onseeked = r; v.currentTime = t; setTimeout(r, 1500); });
      const sc = Math.min(1, 720 / Math.max(v.videoWidth, v.videoHeight));
      const c = document.createElement('canvas');
      c.width = Math.round(v.videoWidth * sc); c.height = Math.round(v.videoHeight * sc);
      c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
      return await new Promise(r => c.toBlob(r, 'image/jpeg', 0.75));
    } catch { return null; }
  }
  async function shrinkVideo(file, maxSec = 60, maxW = 1280) {
    try {
      if (!window.MediaRecorder) return null;
      const i = await vidMeta(file); if (!i || !i.v.videoWidth) return null;
      const v = i.v;
      const mime = ['video/mp4;codecs=avc1.42E01E', 'video/webm;codecs=vp8', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t));
      if (!mime) return null;
      const sc = Math.min(1, maxW / Math.max(v.videoWidth, v.videoHeight));
      const c = document.createElement('canvas');
      c.width = Math.round(v.videoWidth * sc); c.height = Math.round(v.videoHeight * sc);
      const ctx = c.getContext('2d');
      const tracks = c.captureStream(30).getVideoTracks();
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) { const ac = new AC(); const src = ac.createMediaElementSource(v); const dst = ac.createMediaStreamDestination(); src.connect(dst); tracks.push(...dst.stream.getAudioTracks()); }
      } catch {}
      const rec = new MediaRecorder(new MediaStream(tracks), { mimeType: mime, videoBitsPerSecond: 3000000 });
      const chunks = []; rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
      const stopped = new Promise(r => { rec.onstop = r; });
      v.muted = true; v.playsInline = true; v.currentTime = 0;
      rec.start(1000);
      await v.play().catch(() => {});
      const draw = () => { if (v.ended || v.paused) return; try { ctx.drawImage(v, 0, 0, c.width, c.height); } catch {} requestAnimationFrame(draw); };
      draw();
      await new Promise(r => { v.onended = r; setTimeout(r, (maxSec + 2) * 1000); });
      try { v.pause(); rec.stop(); } catch {}
      await stopped;
      const out = new Blob(chunks, { type: mime.split(';')[0] });
      return out.size ? out : null;
    } catch { return null; }
  }

  $('#pickBtn').onclick = () => $('#file').click();
  $('#file').onchange = e => {
    hide();
    const add = [...e.target.files].filter(f => /^(image|video)\//.test(f.type));
    e.target.value = '';
    if (!add.length) return msg('الملفات المختارة ليست صوراً ولا مقاطع.', 'err');
    if (files.length + add.length > MAXFILES) return msg('الحد ' + MAXFILES + ' ملفات في المرة الواحدة.', 'err');
    for (const f of add) files.push({ file: f, preview: URL.createObjectURL(f) });
    drawThumbs();
  };
  $('#thumbs').onclick = e => {
    const i = e.target.dataset && e.target.dataset.i;
    if (i == null) return;
    URL.revokeObjectURL(files[+i].preview); files.splice(+i, 1); drawThumbs();
  };
  $('#nm').oninput = () => { if (files.length) hide(); };
  window.addEventListener('beforeunload', e => { if (busy) { e.preventDefault(); e.returnValue = 'الرفع ما زال جارياً — إذا أغلقت الصفحة ستضيع الملفات'; return e.returnValue; } });

  $('#sendBtn').onclick = async () => {
    if (busy) return;
    const name = $('#nm').value.trim();
    if (name.length < 2) return msg('اكتب اسمك أولاً.', 'err');
    if (!$('#ok').checked) return msg('يجب الموافقة على العبارة أعلاه قبل الإرسال.', 'err');
    if (!files.length) return msg('اختر صورة على الأقل.', 'err');
    busy = true; $('#sendBtn').disabled = true; $('#pickBtn').disabled = true;
    let done = 0, failed = 0, lastErr = '';
    for (let i = 0; i < files.length; i++) {
      msg(`جارٍ رفع الصورة ${i + 1} من ${files.length}…`, 'work');
      try {
        const f = files[i].file;
        if (/^video\//.test(f.type)) {
          const meta = await vidMeta(f);
          if (!meta) throw new Error('تعذّرت قراءة المقطع');
          if (meta.dur > 65) throw new Error('المقطع أطول من دقيقة');
          let blob = f, ct = f.type || 'video/mp4';
          if (f.size > 40e6) {
            msg(`جارٍ ضغط المقطع ${i + 1} من ${files.length}… (قد يستغرق وقتاً بطول المقطع)`, 'work');
            const re = await shrinkVideo(f, 60, 1920);
            if (!re || re.size > 40e6) throw new Error('المقطع كبير — صوّره بجودة أقل أو بمدة أقصر');
            blob = re; ct = re.type || 'video/webm';
          }
          const r = await fetch(`/api/gal/e/${slug}/upload?name=${encodeURIComponent(name)}&dur=${(meta.dur || 0).toFixed(1)}`, { method: 'POST', headers: { 'content-type': ct }, body: blob });
          const j = await r.json().catch(() => ({}));
          if (!r.ok) throw new Error(j.error || 'فشل الرفع');
          done++;
          const po = await posterOf(f);
          if (po) fetch(`/api/gal/e/${slug}/upload?pid=${j.id}`, { method: 'POST', headers: { 'content-type': 'image/jpeg' }, body: po }).catch(() => {});
        } else {
          let full = f, ct = f.type || 'image/jpeg';
          if (isHeic(f)) {
            msg(`جارٍ تحويل صورة الآيفون ${i + 1} من ${files.length}…`, 'work');
            const conv = await heicToJpeg(f);
            if (!conv) throw new Error('صيغة صورة الآيفون (HEIC) ما بتنفتح بهالمتصفح. افتح نفس الرابط من سفاري وارفعها من هناك. وإذا بدك ترفعها من هون، خلّي الكاميرا تحفظ JPEG: الإعدادات ← الكاميرا ← الصيغ ← «الأكثر توافقاً».');
            full = conv; ct = 'image/jpeg';
          }
          if (full.size > 8e6) {
            msg(`جارٍ ضغط الصورة ${i + 1} من ${files.length}…`, 'work');
            const c2 = await shrink(f, 2600, 0.9);
            if (!c2 || c2.size > 8e6) throw new Error('الصورة أكبر من 8 ميجا');
            full = c2; ct = 'image/jpeg';
          }
          const r = await fetch(`/api/gal/e/${slug}/upload?name=${encodeURIComponent(name)}`, { method: 'POST', headers: { 'content-type': ct }, body: full });
          const j = await r.json().catch(() => ({}));
          if (!r.ok) throw new Error(j.error || 'فشل الرفع');
          done++;
          try {
            const th = await shrink(f, 480, 0.7);
            if (th) fetch(`/api/gal/e/${slug}/upload?pid=${j.id}`, { method: 'POST', headers: { 'content-type': 'image/jpeg' }, body: th }).catch(() => {});
          } catch {}
        }
      } catch (e) {
        failed++;
        const m = String(e && e.message || '');
        lastErr = /Failed to fetch|NetworkError|load failed/i.test(m) ? 'انقطع الاتصال — لم يُرفع الملف' : (/413|too large|أكبر/i.test(m) ? 'الملف أكبر من المسموح' : (m || 'فشل الرفع'));
        console.log('upload failed', m);
      }
    }
    busy = false; $('#pickBtn').disabled = false;
    if (done && !failed) {
      files.forEach(f => URL.revokeObjectURL(f.preview)); files = []; drawThumbs(); $('#ok').checked = false;
      msg(`تم إرسال ${done} ${done === 1 ? 'ملف' : 'ملفات'}. وصلت لمكتب الإعلام بنجاح.`, 'ok');
    } else if (done && failed) {
      msg(`تم إرسال ${done}، وفشلت ${failed}${lastErr ? ' — ' + lastErr : ''}.`, 'work', true);
    } else {
      msg(lastErr || 'لم يُرفع أي ملف.', 'err', true);
      $('#sendBtn').disabled = false;
    }
  };

  const gridEl = $('#grid');
  if (gridEl) gridEl.onclick = e => {
    const a = e.target.closest('a[data-full]'); if (!a) return;
    e.preventDefault(); $('#lbimg').src = a.dataset.full; $('#lb').classList.add('on');
  };
  $('#lb').onclick = () => { $('#lb').classList.remove('on'); $('#lbimg').src = ''; };

  if (!slug) { $('#title').textContent = 'الرابط غير صحيح'; $('#upCard').style.display = 'none'; }
  else load();
})();
