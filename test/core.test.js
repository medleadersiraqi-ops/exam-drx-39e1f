import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createApp, normUni } from '../core.js'
import { content } from '../content.js'

function setup(password = 'secret-pass') {
  const m = new Map(), c = v => structuredClone(v)
  const store = {
    get: async k => c(m.get(k) ?? null), set: async (k, v) => void m.set(k, c(v)),
    setNew: async (k, v) => !m.has(k) && !!m.set(k, c(v)), del: async k => void m.delete(k),
    keys: async p => [...m.keys()].filter(k => k.startsWith(p))
  }
  const app = createApp({ store, password })
  const call = async (name, body = {}, token = '') => {
    const r = await app(new Request('http://x/api/' + name, { method: 'POST', headers: { authorization: 'Bearer ' + token }, body: JSON.stringify(body) }), 'ip')
    return { status: r.status, ...(await r.json()) }
  }
  return { m, call, store }
}
const q = { text: 'q1', options: [{ text: 'r', ok: true }, { text: 'w' }] }
async function ready(over = {}) {
  const s = setup()
  s.admin = (await s.call('login', { password: 'secret-pass' })).token
  const r = await s.call('admin/put', { exam: { title: 'T', universities: ['جامعة بغداد'], published: true, questions: [q, q], ...over } }, s.admin)
  assert.equal(r.status, 200, r.error)
  s.exam = r.exam
  return s
}

test('university spellings match', () => {
  for (const v of ['بغداد', 'جامعه بغداد', ' جامعة  بغداد ']) assert.equal(normUni(v), normUni('جامعة بغداد'))
  assert.equal(normUni('البصرة'), normUni('جامعة البصره'))
  assert.notEqual(normUni('بابل'), normUni('بغداد'))
  assert.equal(normUni('University of Baghdad'), 'baghdad')
})

test('an exam shows only to its university, and opens', async () => {
  const s = await ready()
  assert.equal((await s.call('exams', { uni: 'بغداد' })).exams.length, 1)
  assert.equal((await s.call('exams', { uni: 'البصرة' })).exams.length, 0)
  const { exam } = await s.call('exam', { id: s.exam.id })
  assert.ok(exam.universities.length, 'the result page links back to the university')
  assert.equal(exam.questions.length, 2)
  assert.notEqual(exam.questions[0].id, exam.questions[1].id)
})

test('drafts stay closed', async () => {
  const s = await ready({ published: false })
  assert.equal((await s.call('exams', { uni: 'بغداد' })).exams.length, 0)
  assert.equal((await s.call('exam', { id: s.exam.id })).status, 404)
})

test('students see only the universities written on published exams', async () => {
  const s = await ready()
  await s.call('admin/put', { exam: { title: 'draft', universities: ['جامعة بابل'], questions: [] } }, s.admin)
  assert.deepEqual((await s.call('unis')).universities, [{ name: 'جامعة بغداد', exams: 1, questions: 2 }])
  assert.equal((await s.call('admin/put', { exam: { title: 'T', published: true, universities: [], questions: [q] } }, s.admin)).status, 400)
})

test('the admin side is closed without a valid login', async () => {
  const s = await ready()
  for (const t of ['', 'x.y', `${Date.now() + 1e6}.abc`]) assert.equal((await s.call('admin/list', {}, t)).status, 401)
  assert.equal((await setup('').call('login', { password: '' })).status, 503)
  for (let i = 0; i < 10; i++) await s.call('login', { password: 'no' })
  assert.equal((await s.call('login', { password: 'secret-pass' })).status, 429)
  assert.equal((await s.call('admin/get', { id: '../../etc' }, s.admin)).status, 404)
})

test('an unfinished question blocks publishing only', async () => {
  const s = await ready()
  const bad = { title: 'T', published: true, universities: ['x'], questions: [{ text: 'q', options: [{ text: 'a' }, { text: 'b' }] }] }
  assert.equal((await s.call('admin/put', { exam: bad }, s.admin)).status, 400)
  assert.equal((await s.call('admin/put', { exam: { ...bad, published: false } }, s.admin)).status, 200)
})

test('shipped exams: planted once, old copies gain explanations, edits and deletions stay', async () => {
  const s = setup(), post = async (app, name, b, t = '') => (await app(new Request('http://x/api/' + name, { method: 'POST', headers: { authorization: 'Bearer ' + t }, body: JSON.stringify(b) }))).json()
  const make = () => createApp({ store: s.store, password: 'secret-pass', content })
  let app = make()
  for (const uni of ['مدينة العلم', 'كلية مدينة العلم الجامعة']) assert.deepEqual((await post(app, 'exams', { uni })).exams.map(e => [e.id, e.count]), [['anatomyskeletal3', 40]])
  assert.equal((await post(app, 'exams', { uni: 'بغداد' })).exams.length, 0)
  assert.deepEqual((await post(app, 'exams', { uni: 'اشور' })).exams.map(e => e.count).sort(), [20, 20, 50, 70, 70, 70])
  for (const e of content) assert.deepEqual((await post(app, 'exam', { id: e.id })).exam.questions.map(q => q.scene), e.questions.map(q => q.scene), 'every drawing name survives saving')
  const { exam } = await post(app, 'exam', { id: 'anatomyskeletal3' })
  assert.doesNotMatch(JSON.stringify(exam.questions.map(q => [q.text, q.options])), /[\u0600-\u06ff]/)
  const drawn = readFileSync(new URL('../public/scenes.js', import.meta.url), 'utf8')
  for (const q of content.flatMap(e => e.questions)) { assert.equal(q.options.filter(o => o.ok).length, 1); assert.ok(q.why); assert.ok(new RegExp(`^  ${q.scene.split(':')[0]}(:|,)`, 'm').test(drawn), q.scene) }

  // what the first release stored, with one question edited by the teacher, plus the old sample
  const old = s.m.get('exam/anatomyskeletal3')
  old.questions.forEach(q => { delete q.why; delete q.scene })
  old.questions[1].text = 'edited'
  old.questions[2].why = 'English'
  old.questions[3].why = 'شرح الأستاذ'
  s.m.set('site/content-anatomyskeletal3', { at: 1 })
  s.m.set('site/seeded', { at: 1 })
  for (const k of ['meta/', 'exam/']) s.m.set(k + 'sample123', { id: 'sample123', title: 'نموذج تجريبي: معلومات علمية عامة', sample: true, published: true, universities: [], questions: [], count: 10 })
  s.m.set('site/content-physicsohm3', { v: 1 })
  for (const k of ['meta/', 'exam/']) s.m.get(k + 'physicsohm3').universities = ['جامعة عاشور', 'جامعة بابل']
  app = make()
  const now = (await post(app, 'exam', { id: 'anatomyskeletal3' })).exam.questions
  assert.equal(now[0].scene, 'cartilage')
  assert.match(now[2].why, /الهيكل/)
  assert.equal(now[3].why, 'شرح الأستاذ')
  assert.deepEqual(s.m.get('meta/physicsohm3').universities, ['جامعة آشور', 'جامعة بابل'])
  assert.deepEqual([now[1].text, now[1].scene], ['edited', ''])
  assert.equal(s.m.has('meta/sample123'), false)

  const { token } = await post(app, 'login', { password: 'secret-pass' })
  await post(app, 'admin/remove', { id: 'anatomyskeletal3' }, token)
  app = make()
  assert.equal((await post(app, 'exams', { uni: 'مدينة العلم' })).exams.length, 0)
})

test('a rewritten exam replaces the stored one, unless the teacher edited it', async () => {
  const s = setup(), Q = (text, ok) => ({ text, why: 'شرح', options: [{ text: 'a', ok }, { text: 'b', ok: !ok }] })
  const go = async (v, questions) => { const app = createApp({ store: s.store, password: 'secret-pass', content: [{ id: 'renewed1', v, renew: true, title: 'T', universities: ['x'], published: true, questions }] }); return (await (await app(new Request('http://x/api/exam', { method: 'POST', body: '{"id":"renewed1"}' }))).json()).exam.questions }
  const one = await go(1, [Q('keep', true), Q('drop', true)]), two = await go(2, [Q('new', false), Q('keep', true)])
  assert.deepEqual(two.map(q => q.text), ['new', 'keep'])
  assert.equal(two[1].id, one[0].id)
  s.m.get('exam/renewed1').updatedAt = Date.now() + 5000
  assert.deepEqual((await go(3, [Q('other', true)])).map(q => q.text), ['new', 'keep'])
})

test('students keep their exams while the store is failing', async () => {
  const s = setup(), down = async () => { throw new Error('store down') }
  const post = async (app, name, b) => { const r = await app(new Request('http://x/api/' + name, { method: 'POST', body: JSON.stringify(b) })); return [r.status, await r.json()] }
  const dead = createApp({ store: { get: down, set: down, setNew: down, del: down, keys: down }, password: 'secret-pass', content })
  assert.equal((await post(dead, 'unis', {}))[1].universities.length, 2)
  assert.equal((await post(dead, 'exams', { uni: 'اشور' }))[1].exams.length, 6)
  for (const e of content) assert.equal((await post(dead, 'exam', { id: e.id }))[1].exam.questions.length, e.questions.length)
  assert.equal((await post(dead, 'exam', { id: 'missing123' }))[0], 500)
  let broken = false
  const store = Object.fromEntries(Object.entries(s.store).map(([k, f]) => [k, (...a) => broken ? down() : f(...a)])), app = createApp({ store, password: 'secret-pass', content })
  const before = await post(app, 'exam', { id: 'laserphysics70' })
  broken = true
  assert.deepEqual(await post(app, 'exam', { id: 'laserphysics70' }), before)
})

test('every label in the drawings is in Arabic', () => {
  globalThis.window = globalThis
  for (const f of ['scenes-ar.js', 'scenes.js']) (0, eval)(readFileSync(new URL('../public/' + f, import.meta.url), 'utf8'))
  const latin = /^(anti-[AB]|Anti-A,?B?|max|homeo|stasis|GH|PRL|TSH|ACTH|FSH|HA|[AB]HA|Cu|SPF [35]0|LH|Na|Ca|Cl|Rh D)$/i
  for (const e of content) for (const q of e.questions) {
    assert.match(q.why, /[\u0600-\u06ff]/)
    for (const [, s] of scene(q.scene).matchAll(/<text[^>]*>(.*?)<\/text>/g)) {
      const words = s.replace(/<[^>]+>/g, '').replace(/&gt;|[⁺⁻²]/g, '')
      if (/[A-Za-z]{2}/.test(words) && !/[\u0600-\u06ff]/.test(words) && (!/^[=μF\d]|^[VIR] =/.test(words) || /[a-z]{4}/.test(words)) && !latin.test(words.trim())) assert.fail(q.scene + ': ' + words)
    }
  }
})
