// The whole API as one Request -> Response function. It uses only web-standard
// APIs, so it runs unchanged on Node, on Netlify Functions and inside the demo page.
// This is for practice: the page marks the exam itself, so questions are sent with their answers. There are no student accounts, attempts or grades.

const SESSION = 12 * 3600e3   // admin login lifetime

class Refuse extends Error {
  constructor(status, message) { super(message); this.status = status }
}
const need = (ok, status, message) => { if (!ok) throw new Refuse(status, message) }

const newId = (n = 12) => [...crypto.getRandomValues(new Uint8Array(n))].map(b => (b % 36).toString(36)).join('')
const keepId = v => typeof v === 'string' && /^[a-z0-9]{4,20}$/.test(v) && v
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('')
const utf8 = s => new TextEncoder().encode(s)
const sha = async s => hex(await crypto.subtle.digest('SHA-256', utf8(s)))
async function hmac(key, msg) {
  const k = await crypto.subtle.importKey('raw', utf8(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return hex(await crypto.subtle.sign('HMAC', k, utf8(msg)))
}
const text = (v, max) => String(v ?? '').trim().slice(0, max)
const latinDigits = s => s.replace(/[٠-٩]/g, d => d.charCodeAt(0) - 0x660).replace(/[۰-۹]/g, d => d.charCodeAt(0) - 0x6f0)

// "جامعة بغداد", "جامعه بغداد" and "بغداد" are one university.
export function normUni(s) {
  return latinDigits(String(s ?? '')).toLowerCase()
    .replace(/[\u064b-\u0652\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ')
    .filter(w => !['جامعه', 'الجامعه', 'كليه', 'الكليه', 'university', 'college', 'of', 'the'].includes(w))
    .map(w => (w.length > 4 ? w.replace(/^ال/, '') : w)).join(' ')
}

function cleanExam(e, old) {
  const questions = (Array.isArray(e.questions) ? e.questions : []).slice(0, 500).map(q => ({
    id: keepId(q.id) || newId(),
    text: text(q.text, 8000),
    image: /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(q.image) ? q.image : '',
    multi: !!q.multi,
    options: (Array.isArray(q.options) ? q.options : []).slice(0, 8)
      .map(o => ({ text: text(o.text, 2000), ok: !!o.ok })).filter(o => o.text)
  }))
  const exam = {
    id: old?.id || newId(),
    title: text(e.title, 160),
    universities: (Array.isArray(e.universities) ? e.universities : []).map(u => text(u, 120)).filter(Boolean).slice(0, 80),
    published: !!e.published,
    sample: !!old?.sample,
    updatedAt: Date.now(),
    questions
  }
  need(exam.title, 400, 'اكتب عنوان الامتحان')
  if (exam.published) {
    need(questions.length, 400, 'أضف سؤالاً واحداً على الأقل قبل النشر')
    questions.forEach((q, i) => {
      const right = q.options.filter(o => o.ok).length
      need(q.text || q.image, 400, `السؤال ${i + 1}: النص فارغ`)
      need(q.options.length > 1, 400, `السؤال ${i + 1}: يحتاج خيارين على الأقل`)
      need(right > 0, 400, `السؤال ${i + 1}: حدد الجواب الصحيح`)
      need(q.multi || right === 1, 400, `السؤال ${i + 1}: له أكثر من جواب صحيح، فعّل «أكثر من جواب»`)
    })
  }
  return exam
}

const summary = ({ questions, ...e }) => ({ ...e, count: questions.length })

export function createApp({ store, password, seed = true, content = [] }) {
  const fails = new Map()
  let seeded

  const allMeta = async () => (await Promise.all((await store.keys('meta/')).map(store.get))).filter(Boolean)
  const exam = async id => {
    need(/^[a-z0-9]{6,20}$/.test(id), 404, 'الامتحان غير موجود')
    const e = await store.get('exam/' + id)
    need(e, 404, 'الامتحان غير موجود')
    return e
  }
  const putExam = async e => { await store.set('exam/' + e.id, e); await store.set('meta/' + e.id, summary(e)) }
  const isFor = (e, uni) => !e.universities.length || e.universities.some(x => normUni(x) === normUni(uni))

  const open = {
    async unis() {
      const own = (await allMeta()).filter(e => e.published).flatMap(e => e.universities)
      return { universities: [...new Set(own)] }
    },

    // The sample shows only where the university has nothing of its own yet.
    async exams({ uni }) {
      need(normUni(uni), 400, 'اختر الجامعة')
      const list = (await allMeta()).filter(e => e.published && isFor(e, uni)), real = list.filter(e => !e.sample)
      return {
        exams: (real.length ? real : list).sort((a, b) => b.updatedAt - a.updatedAt)
          .map(({ id, title, count, sample }) => ({ id, title, count, sample }))
      }
    },

    async exam({ id }) {
      const e = await exam(id)
      need(e.published, 404, 'الامتحان غير منشور')
      return { exam: { id: e.id, title: e.title, sample: e.sample, questions: e.questions } }
    },

    async login({ password: p }, ip) {
      need(password && password.length >= 8, 503, 'لوحة الأستاذ مقفلة: عيّن ADMIN_PASSWORD من 8 أحرف أو أكثر في إعدادات الاستضافة')
      const f = fails.get(ip)
      need(!f || f.n < 10 || Date.now() > f.until, 429, 'محاولات كثيرة. انتظر خمس دقائق')
      if (await sha(String(p ?? '')) !== await sha(password)) {
        fails.set(ip, { n: (f && Date.now() < f.until ? f.n : 0) + 1, until: Date.now() + 300e3 })
        throw new Refuse(401, 'كلمة المرور غير صحيحة')
      }
      fails.delete(ip)
      const exp = Date.now() + SESSION
      return { token: `${exp}.${await hmac(password, 'admin:' + exp)}` }
    }
  }

  const admin = {
    list: async () => ({ exams: (await allMeta()).sort((a, b) => b.updatedAt - a.updatedAt) }),
    get: async ({ id }) => ({ exam: await exam(id) }),
    async put({ exam: e }) {
      need(e && typeof e === 'object', 400, 'بيانات ناقصة')
      const saved = cleanExam(e, e.id ? await exam(e.id) : null)
      await putExam(saved)
      return { exam: saved }
    },
    async remove({ id }) {
      await exam(id)
      await store.del('meta/' + id)
      await store.del('exam/' + id)
      return {}
    }
  }

  async function isAdmin(req) {
    const [exp, sig] = (req.headers.get('authorization') || '').replace('Bearer ', '').split('.')
    return !!password && password.length >= 8 && Number(exp) > Date.now() && sig === await hmac(password, 'admin:' + exp)
  }

  async function plant() {
    for (const e of content) {
      if (await store.get('site/content-' + e.id)) continue
      await putExam(cleanExam(e, { id: e.id }))
      await store.set('site/content-' + e.id, { at: Date.now() })
    }
    if (await store.get('site/seeded')) return
    if (await store.setNew('site/seeded', { at: Date.now() })) await putExam({ ...cleanExam(SAMPLE), sample: true })
  }

  return async function app(req, ip = '') {
    const reply = (status, body) => new Response(JSON.stringify(body), {
      status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
    })
    try {
      need(req.method === 'POST', 405, 'طلب غير صحيح')
      if (seed) await (seeded ??= plant().catch(e => { seeded = null; throw e }))
      const name = new URL(req.url).pathname.replace(/^\/api\//, '')
      const isAdm = name.startsWith('admin/')
      const table = isAdm ? admin : open, fn = isAdm ? name.slice(6) : name
      need(Object.hasOwn(table, fn), 404, 'طلب غير موجود')
      if (isAdm) need(await isAdmin(req), 401, 'سجّل الدخول من جديد')
      let body
      try { body = await req.json() } catch { body = null }
      need(body && typeof body === 'object', 400, 'بيانات غير صحيحة')
      return reply(200, await table[fn](body, ip))
    } catch (e) {
      if (e instanceof Refuse) return reply(e.status, { error: e.message })
      console.error(e)
      return reply(500, { error: 'حدث خطأ في الخادم. حاول مرة أخرى' })
    }
  }
}

const mk = (t, options, right, multi = false) => ({
  text: t, multi, options: options.map((x, i) => ({ text: x, ok: [right].flat().includes(i) }))
})
const SAMPLE = {
  title: 'نموذج تجريبي: معلومات علمية عامة', universities: [], published: true,
  questions: [
    mk('أي عضية في الخلية تنتج معظم جزيئات ATP؟', ['النواة', 'الميتوكوندريا', 'الرايبوسوم', 'جهاز كولجي'], 1),
    mk('ما الرمز الكيميائي لعنصر الصوديوم؟', ['S', 'So', 'Na', 'N'], 2),
    mk('ما وحدة قياس القوة في النظام الدولي؟', ['الجول', 'النيوتن', 'الواط', 'الباسكال'], 1),
    mk('ما مشتقة الدالة f(x) = x³ ؟', ['x²', '3x', '3x²', 'x⁴ / 4'], 2),
    mk('Which data structure removes the most recently added item first?', ['Queue', 'Stack', 'Linked list', 'Hash table'], 1),
    mk('أي مما يأتي من الغازات النبيلة؟ اختر كل ما ينطبق.', ['الهيليوم', 'النيتروجين', 'النيون', 'الكلور'], [0, 2], true),
    mk('كم زوجاً من الكروموسومات في الخلية الجسمية الطبيعية للإنسان؟', ['22', '23', '24', '46'], 1),
    mk('تزداد سرعة الصوت عند انتقاله من الهواء إلى الماء.', ['صح', 'خطأ'], 0),
    mk('إذا رُميت قطعة نقد عادلة مرتين، فما احتمال ظهور الصورة في المرتين؟', ['1/2', '1/3', '1/4', '3/4'], 2),
    mk('ما قيمة العدد الثنائي 1010 في النظام العشري؟', ['8', '10', '12', '20'], 1)
  ]
}
