// Smart layer UI (staging). All analysis happens on our own server.
const OI = o => ico(o, 22);
const OPT = [['star','نجمة'],['pin','موقع'],['chat','حوار'],['cam','تصوير'],['brush','تصميم'],['shield','حماية'],['clock','وقت'],['user','أشخاص']];
const PRI = { high: 'عاجل', medium: 'متوسط', low: 'عادي' };
async function dlPdf(office, days, btn) {
  const t = btn.textContent; btn.disabled = true; btn.textContent = 'جاري التوليد…';
  try { const r = await fetch(`/api/admin/report?office=${office}&days=${days}`, { credentials: 'same-origin' }); if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'تعذر توليد التقرير');
    const b = await r.blob(), u = URL.createObjectURL(b), a = document.createElement('a'); a.href = u; a.download = `تقرير-مكتب-${office}.pdf`; document.body.appendChild(a); a.click(); a.remove(); window.open(u, '_blank'); }
  catch (e) { alert(e.message); } finally { btn.disabled = false; btn.textContent = t; }
}
async function aTickets() {
  const [all, offs] = await Promise.all([api('/api/admin/tickets'), api('/api/admin/offices')]); const list = all.filter(t => (!A.tf || t.status === A.tf) && (!A.of || String(t.office_id) === A.of));
  const act = offs.filter(o => o.active);
  $('#pane').innerHTML = `<div class="tabs"><button data-f="" class="${!A.tf ? 'on' : ''}">الكل (${all.length})</button>${Object.entries(ST).map(([k, v]) => `<button data-f="${k}" class="${A.tf === k ? 'on' : ''}">${v} (${all.filter(t => t.status === k).length})</button>`).join('')}</div>
  <div class="row" style="margin-bottom:12px;align-items:center"><label style="margin:0;flex:0 0 auto">المكتب</label><select id="of"><option value="">كل المكاتب</option>${act.map(o => `<option value="${o.id}" ${A.of === String(o.id) ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}</select></div>
  ${list.map(t => `<div class="card tk2 pr-${t.priority}" data-id="${t.id}"><div><span class="tk" style="font-size:14px">${esc(t.ticket_number)}</span> <span class="badge ${t.status}">${ST[t.status]}</span> <span class="pri ${t.priority}">${PRI[t.priority] || ''}</span> <span class="meta">${esc(meta.categories[t.category])} · ${esc(t.faculty)} · سنة ${t.academic_year} · ${fmtD(t.created_at)}</span></div>
  <div class="ai"><span class="aib">✦ ذكاء</span> <b>${esc(t.summary || '')}</b>${t.cluster ? ` <span class="dup">⧉ تتكرر ${t.cluster.size} رسائل مشابهة</span>` : ''}
   <div class="row" style="margin-top:8px;align-items:center"><label style="margin:0;flex:0 0 auto">محوّلة إلى</label><select class="of2">${act.map(o => `<option value="${o.id}" ${o.id === t.office_id ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}</select></div></div>
  <p style="white-space:pre-wrap">${esc(t.message)}</p>${t.contact_info ? `<div class="meta">تواصل: ${esc(t.contact_info)}</div>` : ''}
  <label>رد الهيئة <button type="button" class="btn sm dr" style="flex:0;padding:3px 12px;margin-inline-start:8px">✦ مسودة رد ذكية</button></label><textarea class="rp" style="min-height:70px">${esc(t.official_reply || '')}</textarea><textarea class="dv" hidden>${esc(t.draft)}</textarea>
  <label>السؤال كما سيظهر للعموم (اختياري)</label><input class="pq" value="${esc(t.public_question || '')}">
  <div class="row" style="margin-top:8px;align-items:center"><select class="st">${Object.entries(ST).filter(([k]) => k !== 'published_faq').map(([k, v]) => `<option value="${k}" ${t.status === k || (t.status === 'published_faq' && k === 'resolved') ? 'selected' : ''}>${v}</option>`).join('')}</select><label style="margin:0;display:flex;gap:6px;align-items:center"><input type="checkbox" class="pb" style="width:auto" ${t.is_public ? 'checked' : ''}> نشر في «أنت تسأل»</label><button class="btn sm sv" style="flex:0">حفظ</button>${meta.me && meta.me.role === 'super_admin' ? '<button class="btn sm tdel" style="flex:0;background:#b3261e">حذف</button>' : ''}</div><div class="mm"></div></div>`).join('') || '<p class="sub">لا تذاكر.</p>'}`;
  document.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { A.tf = b.dataset.f; aTickets(); });
  $('#of').onchange = e => { A.of = e.target.value; aTickets(); };
  document.querySelectorAll('.dr').forEach(b => b.onclick = () => { const c = b.closest('.card'); c.querySelector('.rp').value = c.querySelector('.dv').value; });
  document.querySelectorAll('.tdel').forEach(b => b.onclick = async () => { const c = b.closest('.card'); if (!confirm('حذف هذه التذكرة نهائياً؟ لا يمكن التراجع.')) return; try { await api('/api/admin/tickets/' + c.dataset.id, { method: 'DELETE' }); aTickets(); } catch (e) { flash(c.querySelector('.mm'), e.message); } });
  document.querySelectorAll('.sv').forEach(b => b.onclick = async () => { const c = b.closest('.card'); try { await api('/api/admin/tickets/' + c.dataset.id, { method: 'PATCH', body: { status: c.querySelector('.st').value, office_id: +c.querySelector('.of2').value, official_reply: c.querySelector('.rp').value, is_public: c.querySelector('.pb').checked, public_question: c.querySelector('.pq').value } }); flash(c.querySelector('.mm'), 'تم الحفظ', 1); } catch (e) { flash(c.querySelector('.mm'), e.message); } });
}
const hrs = h => h == null ? '–' : h < 24 ? Math.max(1, Math.round(h)) + ' س' : Math.round(h / 24) + ' يوم';
async function aInsights(days = 30) {
  const d = await api('/api/admin/insights?days=' + days); const mx = Math.max(1, ...d.trend.map(x => x.c));
  const canRep = true;
  $('#pane').innerHTML = `<div class="aihero"><span class="aib">✦ ذكاء الهيئة</span><p>${esc(d.summary)}</p><div class="row" style="align-items:center;gap:8px"><label style="margin:0;color:#cdeedb">الفترة</label><select id="dy" style="width:auto"><option value="7">7 أيام</option><option value="30">30 يوماً</option><option value="90">90 يوماً</option></select></div></div>
  <div class="kpis"><div><b>${d.total}</b><span>رسائل</span></div><div><b>${d.done}</b><span>منجزة</span></div><div><b>${d.open}</b><span>مفتوحة</span></div><div class="hot"><b>${d.high}</b><span>عاجلة مفتوحة</span></div><div><b>${hrs(d.avg_hours)}</b><span>متوسط الرد</span></div></div>
  <div class="card"><b>الرسائل خلال 14 يوماً</b><div class="spark">${d.trend.map(x => `<i style="height:${6 + x.c / mx * 70}px" title="${x.d}: ${x.c}"></i>`).join('')}</div></div>
  <h2>أداء المكاتب</h2>${d.offices.map(o => `<div class="card ofc"><div class="ofh"><span class="oic">${OI(o.icon)}</span><b>${esc(o.name)}</b><span class="meta">${o.total} رسالة · ${o.done} منجزة · ${o.open} مفتوحة · رد ${hrs(o.avg_hours)}</span><button class="btn sm rp-btn" data-o="${o.id}" style="flex:0;margin-inline-start:auto">تقرير PDF</button></div><div class="pbar"><i style="width:${o.total ? o.done / o.total * 100 : 0}%"></i></div></div>`).join('')}
  ${d.clusters.length ? `<h2>رسائل مكررة (مجمّعة تلقائياً)</h2>${d.clusters.map(c => `<div class="card"><span class="dup">⧉ ${c.size} رسائل</span> <b>${esc(c.title)}</b><div class="meta">${c.tickets.map(esc).join(' · ')}</div></div>`).join('')}` : ''}
  ${d.urgent.length ? `<h2>عاجل ويحتاج انتباهاً</h2>${d.urgent.map(c => `<div class="card pr-high"><span class="pri high">عاجل</span> <b>${esc(c.summary)}</b><div class="meta">${esc(c.ticket_number)}</div></div>`).join('')}` : ''}
  <h2>المواضيع الأكثر تكراراً</h2><div class="chips">${d.keywords.map(k => `<span>${esc(k)}</span>`).join('')}</div>
  <p class="meta" style="margin-top:18px">🔒 التحليل يتم على خادم الهيئة نفسه. لا يُرسل أي نص من الرسائل إلى خدمة خارجية.</p>`;
  $('#dy').value = String(days); $('#dy').onchange = e => aInsights(+e.target.value);
  document.querySelectorAll('.rp-btn').forEach(b => b.onclick = () => dlPdf(b.dataset.o, days, b));
}
async function aOffices() {
  const offs = await api('/api/admin/offices');
  $('#pane').innerHTML = `<form class="card" id="of3"><b>＋ مكتب جديد</b><div class="row"><div><label>اسم المكتب</label><input name="name" required placeholder="مثال: مكتب العلاقات العامة"></div><div style="flex:0 0 140px"><label>أيقونة</label><select name="icon">${OPT.map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div></div>
  <label>كلمات تدل على المكتب (يوجّه الذكاء الرسائل بها، افصل بمسافة)</label><input name="keywords" placeholder="علاقات شراكات رعاية">
  <div class="row"><div><label>اسم رئيس المكتب (اختياري)</label><input name="head_name"></div><div><label>بريده</label><input name="head_email" dir="ltr"></div><div><label>كلمة المرور (8+)</label><input name="head_password" type="password" autocomplete="new-password"></div></div><div id="m"></div><button class="btn" style="flex:0;margin-top:10px">إضافة المكتب</button></form>
  <h2>المكاتب (${offs.filter(o => o.active).length})</h2>${offs.map(o => `<div class="card ofc ${o.active ? '' : 'off'}" data-id="${o.id}"><div class="ofh"><span class="oic">${OI(o.icon)}</span><b>${esc(o.name)}</b><span class="meta">${o.tickets} رسالة · ${o.heads.length ? esc(o.heads.map(h => h.full_name).join('، ')) : 'بلا رئيس بعد'}</span></div>
  <label>كلمات التوجيه</label><input class="kw" value="${esc(o.keywords)}"><div class="row" style="margin-top:8px;align-items:center"><button class="btn sm ksv" style="flex:0">حفظ الكلمات</button><select class="rd" style="width:auto"><option value="7">أسبوع</option><option value="30" selected>شهر</option><option value="90">3 أشهر</option></select><button class="btn sm alt rpb" style="flex:0">توليد تقرير PDF</button><button class="btn sm red od" style="flex:0;margin-inline-start:auto">${o.active ? 'إيقاف' : 'حذف'}</button></div><div class="mm"></div></div>`).join('')}`;
  $('#of3').onsubmit = async e => { e.preventDefault(); try { await api('/api/admin/offices', { method: 'POST', body: Object.fromEntries(new FormData($('#of3'))) }); aOffices(); } catch (er) { flash($('#m'), er.message); } };
  document.querySelectorAll('.ksv').forEach(b => b.onclick = async () => { const c = b.closest('.card'); await api('/api/admin/offices/' + c.dataset.id, { method: 'PATCH', body: { keywords: c.querySelector('.kw').value } }); flash(c.querySelector('.mm'), 'تم الحفظ', 1); });
  document.querySelectorAll('.rpb').forEach(b => b.onclick = () => { const c = b.closest('.card'); dlPdf(c.dataset.id, c.querySelector('.rd').value, b); });
  document.querySelectorAll('.od').forEach(b => b.onclick = async () => { const c = b.closest('.card'); if (!confirm('متأكد؟ الرسائل السابقة تبقى محفوظة.')) return; await api('/api/admin/offices/' + c.dataset.id, { method: 'DELETE' }); aOffices(); });
}
