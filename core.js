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
    why: text(q.why, 4000),
    scene: typeof q.scene === 'string' && /^[a-z]{2,20}(:[a-z0-9]{1,20})?$/.test(q.scene) ? q.scene : '',
    options: (Array.isArray(q.options) ? q.options : []).slice(0, 8)
      .map(o => ({ text: text(o.text, 2000), ok: !!o.ok })).filter(o => o.text)
  }))
  const exam = {
    id: old?.id || newId(),
    title: text(e.title, 160),
    universities: (Array.isArray(e.universities) ? e.universities : []).map(u => text(u, 120)).filter(Boolean).slice(0, 80),
    published: !!e.published,
    updatedAt: Date.now(),
    questions
  }
  need(exam.title, 400, 'اكتب عنوان الامتحان')
  if (exam.published) {
    need(exam.universities.length, 400, 'اكتب اسم الجامعة التي يظهر لها الامتحان')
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

export function createApp({ store, password, content = [] }) {
  const fails = new Map()
  let planted

  const allMeta = async () => (await Promise.all((await store.keys('meta/')).map(store.get))).filter(Boolean)
  const exam = async id => {
    need(/^[a-z0-9]{6,20}$/.test(id), 404, 'الامتحان غير موجود')
    const e = await store.get('exam/' + id)
    need(e, 404, 'الامتحان غير موجود')
    return e
  }
  // When the store fails, students get the last copy this instance read, or else the exam as shipped. Teachers still see the error.
  const good = new Map()
  let trouble = ''
  const steady = async (key, read, shipped) => {
    try { await ready(); const v = await read(); good.set(key, v); trouble = ''; return v } catch (e) {
      if (e instanceof Refuse) throw e
      console.error(e)
      trouble = `${e.name} ${/\b[45]\d\d\b/.exec(e.message)?.[0] ?? ''}`.trim()
      const v = good.get(key) ?? shipped()
      if (!v) throw e
      return v
    }
  }
  const shipped = content.filter(e => e.published).map((e, n) => ({ ...e, updatedAt: n, questions: e.questions.map((q, i) => ({ multi: false, image: '', ...q, id: `${e.id}-${i}`, options: q.options.map(o => ({ text: o.text, ok: !!o.ok })) })) }))
  const metaNow = () => steady('meta', allMeta, () => shipped.map(summary))
  const examNow = id => steady('exam/' + id, () => exam(id), () => shipped.find(e => e.id === id))
  const ready = () => planted ??= plant().catch(e => { planted = null; throw e })
  const putExam = async e => { await store.set('exam/' + e.id, e); await store.set('meta/' + e.id, summary(e)) }
  const isFor = (e, uni) => e.universities.some(x => normUni(x) === normUni(uni))

  const open = {
    // Only universities that a teacher wrote on a published exam.
    async unis() {
      const by = new Map()
      for (const e of await metaNow()) if (e.published) for (const name of e.universities) {
        const u = by.get(normUni(name)) ?? { name, exams: 0, questions: 0 }
        u.exams++; u.questions += e.count
        by.set(normUni(name), u)
      }
      return { universities: [...by.values()].sort((a, b) => a.name.localeCompare(b.name, 'ar')) }
    },

    async exams({ uni }) {
      need(normUni(uni), 400, 'اختر الجامعة')
      return {
        exams: (await metaNow()).filter(e => e.published && isFor(e, uni)).sort((a, b) => b.updatedAt - a.updatedAt)
          .map(({ id, title, count }) => ({ id, title, count }))
      }
    },

    async exam({ id }) {
      const e = await examNow(id)
      need(e.published, 404, 'الامتحان غير منشور')
      return { exam: { id: e.id, title: e.title, universities: e.universities, questions: e.questions } }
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
    await Promise.all(content.map(async e => {
      const key = 'site/content-' + e.id, done = await store.get(key), v = e.v ?? 1
      if (done && (done.v ?? 1) >= v) return
      const mine = done && await store.get('exam/' + e.id)
      if (!done) await putExam(cleanExam(e, { id: e.id }))
      // `renew` swaps in a rewritten exam, unless the teacher has edited the stored one. Questions that stay keep their id, so saved answers survive.
      else if (mine && e.renew && mine.updatedAt <= done.at) {
        const ids = new Map(mine.questions.map(q => [q.text, q.id]))
        await putExam(cleanExam({ ...mine, title: e.title, questions: e.questions.map(q => ({ ...q, id: ids.get(q.text) })) }, mine))
      } else if (mine) {
        const by = new Map(e.questions.map(q => [q.text, q]))
        for (const q of mine.questions) { const n = by.get(q.text); if (n?.why && !/[\u0600-\u06ff]/.test(q.why)) q.why = n.why; q.scene ||= n?.scene ?? '' }
        if (e.was) mine.universities = mine.universities.map(u => normUni(u) === normUni(e.was) ? e.universities[0] : u)
        await putExam(mine)
      }
      await store.set(key, { v, at: Date.now() })
    }))
    // Earlier versions planted a sample exam for every university.
    if (await store.get('site/seeded')) {
      for (const e of await allMeta()) if (e.sample && e.title === 'نموذج تجريبي: معلومات علمية عامة') { await store.del('meta/' + e.id); await store.del('exam/' + e.id) }
      await store.del('site/seeded')
    }
  }

  return async function app(req, ip = '') {
    const reply = (status, body) => new Response(JSON.stringify(body), {
      status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...trouble && { 'x-store': trouble } }
    })
    try {
      need(req.method === 'POST', 405, 'طلب غير صحيح')
      const name = new URL(req.url).pathname.replace(/^\/api\//, '')
      const isAdm = name.startsWith('admin/')
      const table = isAdm ? admin : open, fn = isAdm ? name.slice(6) : name
      need(Object.hasOwn(table, fn), 404, 'طلب غير موجود')
      if (isAdm) need(await isAdmin(req), 401, 'سجّل الدخول من جديد')
      if (isAdm) await ready()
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
