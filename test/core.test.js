import test from 'node:test'
import assert from 'node:assert/strict'
import { createApp, normUni } from '../core.js'
import { content } from '../content.js'

function setup(password = 'secret-pass') {
  const m = new Map(), c = v => structuredClone(v)
  const store = {
    get: async k => c(m.get(k) ?? null), set: async (k, v) => void m.set(k, c(v)),
    setNew: async (k, v) => !m.has(k) && !!m.set(k, c(v)), del: async k => void m.delete(k),
    keys: async p => [...m.keys()].filter(k => k.startsWith(p))
  }
  const app = createApp({ store, password, seed: false })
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
  assert.equal(exam.questions.length, 2)
  assert.notEqual(exam.questions[0].id, exam.questions[1].id)
})

test('drafts stay closed', async () => {
  const s = await ready({ published: false })
  assert.equal((await s.call('exams', { uni: 'بغداد' })).exams.length, 0)
  assert.equal((await s.call('exam', { id: s.exam.id })).status, 404)
})

test('the sample gives way to a real exam', async () => {
  const s = await ready(), app = createApp({ store: s.store, password: 'secret-pass' })
  const list = async uni => (await (await app(new Request('http://x/api/exams', { method: 'POST', body: JSON.stringify({ uni }) }))).json()).exams.map(e => e.sample)
  assert.deepEqual(await list('بغداد'), [false])
  assert.deepEqual(await list('بابل'), [true])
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
  const bad = { title: 'T', published: true, questions: [{ text: 'q', options: [{ text: 'a' }, { text: 'b' }] }] }
  assert.equal((await s.call('admin/put', { exam: bad }, s.admin)).status, 400)
  assert.equal((await s.call('admin/put', { exam: { ...bad, published: false } }, s.admin)).status, 200)
})

test('shipped exams are valid, reach their university, and stay deleted', async () => {
  const s = setup(), post = async (app, name, b, t = '') => (await app(new Request('http://x/api/' + name, { method: 'POST', headers: { authorization: 'Bearer ' + t }, body: JSON.stringify(b) }))).json()
  const make = () => createApp({ store: s.store, password: 'secret-pass', content })
  let app = make()
  for (const uni of ['مدينة العلم', 'كلية مدينة العلم الجامعة']) assert.deepEqual((await post(app, 'exams', { uni })).exams.map(e => [e.id, e.count, e.sample]), [['anatomyskeletal3', 40, false]])
  assert.doesNotMatch(JSON.stringify((await post(app, 'exam', { id: 'anatomyskeletal3' })).exam), /[\u0600-\u06ff]/)
  assert.equal((await post(app, 'exams', { uni: 'بغداد' })).exams[0].sample, true)
  const { token } = await post(app, 'login', { password: 'secret-pass' })
  await post(app, 'admin/remove', { id: 'anatomyskeletal3' }, token)
  app = make()
  assert.equal((await post(app, 'exams', { uni: 'مدينة العلم' })).exams[0].sample, true)
})
