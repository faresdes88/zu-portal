// Local "smart" layer: rule-based Arabic NLP. Nothing here calls an external service.
const norm = s => String(s || '').replace(/[\u064B-\u065F\u0670\u0640]/g, '').replace(/[إأآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/[^\u0621-\u063F\u0641-\u064Aa-zA-Z0-9\s]/g, ' ').toLowerCase();
const STOP = new Set('في من الى على عن مع هل ما هذا هذه ذلك التي الذي ان او لا لم لن قد كل كان كانت يا انا نحن هو هي هم بعد قبل عند حتى اذا لكن ايضا جدا بس شو كيف ليش وين متى اللي عم بدي بدنا لو'.split(' '));
export const tokens = s => norm(s).split(/\s+/).map(w => w.replace(/^(وال|بال|لل|ال|و)(?=.{3,})/, '')).filter(w => w.length > 2 && !STOP.has(w));

export const DEFAULT_KW = {
  office_media: 'اعلام تصوير منشور صفحه بوستر خبر فيديو ريلز نشر',
  office_organization: 'تنظيم قاعه حجز موعد مدرج جدول فعاليه حضور مواعيد ازدحام',
  office_activities: 'نشاط نادي مسابقه ورشه رحله تطوع دوره بطوله مبادره',
  office_archive: 'ارشيف وثيقه شهاده كشف علامات ملف مستند اوراق',
  office_students: 'شكوي مشكله رسوم قسط علامه دكتور امتحان تظلم منحه تسجيل ماده تحرش ظلم دوام نتيجه'
};
const URGENT = ['عاجل', 'تحرش', 'تهديد', 'ابتزاز', 'خطر', 'اعتداء', 'ضرب', 'فصل', 'حرمان', 'غدا', 'اليوم', 'فورا', 'ضروري', 'مستعجل'];
const NEG = ['سيء', 'سيئ', 'ظلم', 'مشكله', 'شكوي', 'غير عادل', 'تاخير', 'اهمال', 'مو منيح', 'رفض', 'غضب', 'استياء', 'مستحيل'];
const POS = ['شكرا', 'ممتاز', 'رائع', 'جميل', 'تحسن', 'احسنتم'];
const CAT_KW = { complaint: ['شكوي', 'ظلم', 'اهمال', 'تحرش', 'تظلم', 'تاخير', 'رفض', 'سوء'], suggestion: ['اقترح', 'اقتراح', 'ياريت', 'بيكون احسن', 'نتمني', 'فكره'], technical: ['موقع', 'تطبيق', 'نظام', 'تسجيل الدخول', 'كلمه المرور', 'انترنت', 'wifi', 'واي فاي', 'خطا تقني', 'لا يفتح'], inquiry: ['كيف', 'متي', 'اين', 'هل', 'استفسار', 'سوال'] };

export function analyze(message, offices = [], faculty = '') {
  const n = norm(message), tk = tokens(message), set = new Set(tk);
  // office routing by keywords
  let best = null, bs = 0;
  for (const o of offices) {
    const kws = norm(o.keywords || '').split(/\s+/).filter(Boolean); let s = 0;
    for (const k of kws) if (n.includes(k)) s += 1 + (set.has(k) ? 1 : 0);
    if (s > bs) { bs = s; best = o; }
  }
  const office_id = best ? best.id : (offices.find(o => o.key === 'office_students') || offices[0] || {}).id || null;
  // category
  let cat = 'inquiry', cs = 0;
  for (const [c, ks] of Object.entries(CAT_KW)) { let s = 0; for (const k of ks) if (n.includes(norm(k))) s++; if (s > cs) { cs = s; cat = c; } }
  if (/\?|؟/.test(message) && cs === 0) cat = 'inquiry';
  // priority
  const hit = URGENT.filter(w => n.includes(norm(w)));
  const neg = NEG.filter(w => n.includes(norm(w))).length, pos = POS.filter(w => n.includes(norm(w))).length;
  const priority = hit.some(w => ['تحرش', 'تهديد', 'ابتزاز', 'اعتداء', 'ضرب'].includes(w)) ? 'high' : (hit.length || neg >= 3) ? 'high' : (neg >= 1 || cat === 'complaint') ? 'medium' : 'low';
  const sentiment = neg > pos ? 'negative' : pos > neg ? 'positive' : 'neutral';
  // keywords: most frequent informative tokens
  const freq = {}; tk.forEach(w => freq[w] = (freq[w] || 0) + 1);
  const kw = Object.entries(freq).sort((a, b) => b[1] - a[1] || b[0].length - a[0].length).slice(0, 4).map(x => x[0]);
  // summary: first sentence, trimmed
  const first = String(message).replace(/\s+/g, ' ').split(/[.!؟?\n]/).map(x => x.trim()).find(x => x.length > 8) || String(message).trim();
  const summary = first.length > 90 ? first.slice(0, 88).replace(/\s\S*$/, '') + '…' : first;
  return { category: cat, office_id, priority, sentiment, summary, kw: kw.join('،') };
}

const CAT_AR = { inquiry: 'استفسارك', suggestion: 'اقتراحك', complaint: 'شكواك', technical: 'ملاحظتك التقنية' };
export function draftReply(t, officeName) {
  const base = { complaint: 'وصلتنا شكواك وأخذناها بجدية. حوّلناها إلى ' + officeName + ' للمتابعة، وسنوافيك بالنتيجة خلال أيام قليلة.', suggestion: 'شكراً على اقتراحك. عرضناه على ' + officeName + ' وسيُدرس في اجتماع الهيئة القادم، وسنعلن القرار.', technical: 'شكراً على إبلاغنا. حوّلنا المشكلة إلى ' + officeName + ' لمعالجتها، وسنخبرك عند الحل.', inquiry: 'شكراً لسؤالك. ' + officeName + ' راجع الموضوع، والجواب: [اكتب الجواب هنا].' }[t.category] || '';
  const urgent = t.priority === 'high' ? ' نعتبر الموضوع عاجلاً.' : '';
  return `مرحباً، ${base}${urgent}\nرقم متابعتك: ${t.ticket_number}\nالهيئة الطلابية`;
}

// near-duplicate grouping: Jaccard on token sets, union-find
export function cluster(rows) {
  const sets = rows.map(r => new Set(tokens(r.message))); const p = rows.map((_, i) => i);
  const f = i => p[i] === i ? i : (p[i] = f(p[i]));
  for (let i = 0; i < rows.length; i++) for (let j = i + 1; j < rows.length; j++) {
    const a = sets[i], b = sets[j]; if (a.size < 2 || b.size < 2) continue; let x = 0; for (const w of a) if (b.has(w)) x++;
    const jac = x / (a.size + b.size - x); if (jac >= 0.34 && x >= 2) p[f(i)] = f(j);
  }
  const groups = {}; rows.forEach((r, i) => (groups[f(i)] ||= []).push(r.id));
  const out = {}; let n = 0; for (const g of Object.values(groups)) if (g.length > 1) { n++; g.forEach(id => out[id] = { cluster: n, size: g.length }); }
  return out;
}

export function narrative({ officeName, days, total, resolved, open, avgHours, high, topKw, cats }) {
  const pct = total ? Math.round(resolved * 100 / total) : 0;
  const catTxt = Object.entries(cats).filter(([, c]) => c).sort((a, b) => b[1] - a[1]).map(([k, c]) => `${c} ${k}`).join('، ');
  let s = `خلال آخر ${days} يوماً استلم ${officeName} ${total} ${total === 1 ? 'رسالة' : 'رسائل'}، أُنجز منها ${resolved} (${pct}%) وبقي ${open} قيد المتابعة.`;
  if (total) s += ` توزعت الرسائل: ${catTxt}.`;
  if (avgHours != null) s += ` متوسط زمن الرد ${avgHours < 24 ? Math.max(1, Math.round(avgHours)) + ' ساعة' : Math.round(avgHours / 24) + ' يوماً'}.`;
  if (high) s += ` منها ${high} ${high === 1 ? 'حالة عاجلة تحتاج' : 'حالات عاجلة تحتاج'} انتباهاً أولاً.`;
  if (topKw.length) s += ` أكثر المواضيع تكراراً: ${topKw.join('، ')}.`;
  s += open > resolved ? ' التوصية: رفع وتيرة المعالجة وإغلاق الحالات المفتوحة قبل التقرير القادم.' : ' الأداء جيد، والتوصية الاستمرار على نفس الوتيرة.';
  return s;
}
