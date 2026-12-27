'use strict'
{
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)]
const app = $('#app'), dlg = $('#dlg')
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
const L = 'ABCDEFGH'

// ---------- plumbing ----------
const ls = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)) } catch { return null } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)) } catch {} },
  del(k) { try { localStorage.removeItem(k) } catch {} }
}
async function api(name, body = {}) {
  const init = { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + (ls.get('admin') || '') }, body: JSON.stringify(body) }
  let r
  try { r = await fetch('/api/' + name, init) }
  catch { throw Object.assign(new Error('لا يوجد اتصال بالإنترنت'), { status: 0 }) }
  const d = await r.json().catch(() => ({}))
  if (!r.ok) throw Object.assign(new Error(d.error || (r.status === 413 ? 'حجم البيانات كبير جداً' : 'حدث خطأ في الخادم')), { status: r.status })
  return d
}
let toastT
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 3200) }
function confirmBox(title, body, yes, no = 'رجوع', dir = 'rtl') {
  if (dlg.open) dlg.close()
  dlg.className = ''
  dlg.innerHTML = `<form method="dialog" class="stackv" dir="${dir}"><h2>${esc(title)}</h2><div>${body}</div><div class="row"><button class="main" value="yes">${esc(yes)}</button><button value="">${esc(no)}</button></div></form>`
  dlg.returnValue = ''
  dlg.showModal()
  return new Promise(r => dlg.addEventListener('close', () => r(dlg.returnValue === 'yes'), { once: true }))
}
const plural = (n, one, two, few, many) => n === 1 ? one : n === 2 ? two : n % 100 >= 3 && n % 100 <= 10 ? `${n} ${few}` : `${n} ${many}`
const nQ = n => plural(n, 'سؤال واحد', 'سؤالان', 'أسئلة', 'سؤالاً')
const img = s => s ? `<img src="${esc(s)}" alt="صورة السؤال">` : ''

let leaveView = () => {}
function show(html) { leaveView(); leaveView = () => {}; if (dlg.open) dlg.close(); app.innerHTML = html; scrollTo(0, 0) }
const top = (extra = '', name = 'قاعة الامتحان') => `<header class="top"><div class="wrap"><button class="brand" data-go="home"><i aria-hidden="true"><b></b><b></b><b></b><b></b></i>${name}</button><span class="grow"></span>${extra}</div></header>`
const foot = () => `<footer class="foot"><div class="wrap row"><small class="grow">قاعة الامتحان</small><button class="text" data-go="admin">دخول الأساتذة</button></div></footer>`
function go(v) { if (v === 'admin') { if (location.hash !== '#admin') history.replaceState(null, '', '#admin'); adminHome() } else { if (location.hash) history.replaceState(null, '', location.pathname + location.search); home() } }
document.addEventListener('click', e => { const b = e.target.closest('[data-go]'); if (b) go(b.dataset.go) })

// ---------- universities ----------
const norm = s => String(s).toLowerCase().replace(/[\u064b-\u0652\u0640]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').filter(w => !['جامعه', 'الجامعه', 'كليه', 'الكليه', 'university', 'college', 'of', 'the'].includes(w)).map(w => w.length > 4 ? w.replace(/^ال/, '') : w).join(' ')
let known = [] // names from published exams, offered to the teacher while typing

// ---------- choose a university ----------
const nE = n => plural(n, 'امتحان واحد', 'امتحانان', 'امتحانات', 'امتحاناً')
// Rows of answer bubbles, a few of them marked.
const art = () => `<svg viewBox="0 0 520 300" aria-hidden="true">${Array.from({ length: 40 }, (_, i) => { const r = i / 5 | 0, c = i % 5, on = (r * 7 + 3) % 5 === c; return `<circle cx="${40 + r * 62}" cy="${34 + c * 58}" r="19" ${on ? 'class="on"' : ''} style="animation-delay:${.2 + r * .09}s"/>` }).join('')}</svg>`
function home() {
  show(`${top()}<main><section class="hero"><div class="wrap"><div><h1>اختر جامعتك</h1><p>تبدأ الأسئلة مباشرة. إذا أخطأت في سؤال، يظهر لك شرح متحرك يوضح الجواب.</p></div>${art()}</div></section>
  <section class="wrap page" id="box"><p class="small">جارٍ التحميل…</p></section></main>${foot()}`)
  const box = $('#box')
  api('unis').then(({ universities: U }) => {
    if (!box.isConnected) return
    if (!U.length) return void (box.innerHTML = '<h2>لا توجد امتحانات منشورة الآن</h2><p>ارجع لاحقاً، أو اسأل أستاذك عن موعد النشر.</p>')
    box.innerHTML = `${U.length > 6 ? '<label for="uni" class="find">ابحث عن جامعتك<input id="uni" type="search" autocomplete="off"></label>' : ''}<div class="unis" id="unis"></div>`
    const draw = () => {
      const n = norm($('#uni')?.value || ''), m = U.filter(u => norm(u.name).includes(n))
      $('#unis').innerHTML = m.map(u => `<button data-u="${esc(u.name)}"><span class="grow"><b>${esc(u.name)}</b><small>${nE(u.exams)}، ${nQ(u.questions)}</small></span><span class="go" aria-hidden="true">ابدأ</span></button>`).join('') || '<p>لا توجد امتحانات لجامعة بهذا الاسم.</p>'
    }
    if ($('#uni')) $('#uni').oninput = draw
    $('#unis').onclick = e => { const b = e.target.closest('[data-u]'); if (b) enter(b.dataset.u) }
    draw()
  }).catch(e => { if (box.isConnected) { box.innerHTML = `<p class="err">${esc(e.message)}</p><button id="re" style="margin-top:14px">حاول مرة أخرى</button>`; $('#re').onclick = home } })
}
let entering = false
async function enter(uni) {
  if (entering) return
  entering = true
  try {
    const { exams } = await api('exams', { uni })
    if (exams.length === 1) return await openExam(exams[0].id, uni)
    show(`${top()}<main class="wrap narrow page"><h1>${esc(uni)}</h1>${exams.length ? `<div class="found"><ul>${exams.map(e => `<li><div><h3>${esc(e.title)}</h3><p class="small">${nQ(e.count)}</p></div><button class="main" data-id="${e.id}">ابدأ</button></li>`).join('')}</ul></div>` : '<p style="margin-block:12px 20px">لا توجد أسئلة منشورة لهذه الجامعة الآن.</p>'}<button data-go="home">اختر جامعة أخرى</button></main>`)
    app.querySelector('.found')?.addEventListener('click', e => { const b = e.target.closest('[data-id]'); if (b) openExam(b.dataset.id, uni).catch(x => toast(x.message)) })
  } catch (e) { toast(e.message) } finally { entering = false }
}
async function openExam(id, uni) { examRoom((await api('exam', { id })).exam, uni) }

// ---------- exam ----------
const isRight = (q, p = []) => q.options.every((o, k) => o.ok === p.includes(k))
// A set of questions with no Arabic in it gets English labels and runs left to right.
const AR = {
  dir: 'rtl', brand: 'قاعة الامتحان', prev: 'السابق', next: 'التالي', finish: 'إنهاء الامتحان', close: 'إغلاق', multi: 'اختر كل الأجوبة الصحيحة.', check: 'تأكيد الجواب',
  ok: 'صحيح', no: 'خطأ', left: 'متبقٍ', yours: 'جوابك', yoursOk: 'جوابك، صحيح', right: 'الجواب الصحيح', why: 'الشرح', replay: 'إعادة العرض', showWhy: 'اعرض الشرح', review: 'مراجعة الأخطاء', none: 'لم تجب عن هذا السؤال.', back: 'أكمل الحل',
  all: 'أعد الامتحان', home: 'اختر جامعة أخرى', map: 'الأسئلة', q: (i, n) => `السؤال ${i} من ${n}`, score: (g, n) => `جاوبت ${g} من ${n} صح`, blank: n => `أسئلة بلا جواب: ${n}`, perfect: 'كل أجوبتك صحيحة.'
}
const EN = {
  dir: 'ltr', brand: 'Exam Hall', prev: 'Previous', next: 'Next', finish: 'Finish exam', close: 'Close', multi: 'Choose all correct answers.', check: 'Submit answer',
  ok: 'Correct', no: 'Incorrect', left: 'Remaining', yours: 'Your answer', yoursOk: 'Your answer, correct', right: 'Correct answer', why: 'Explanation', replay: 'Replay', showWhy: 'Show explanation', review: 'Review your mistakes', none: 'You did not answer this question.', back: 'Keep going',
  all: 'Retake the exam', home: 'Choose another university', map: 'Questions', q: (i, n) => `Question ${i} of ${n}`, score: (g, n) => `${g} of ${n} correct`, blank: n => `Unanswered questions: ${n}`, perfect: 'Every answer is correct.'
}
// Subscripts are written _{k}.
const rich = s => esc(s).replace(/_\{([^{}]{1,16})\}/g, '<sub>$1</sub>')
// Only opacity is animated, on plain inline spans, so mixed Arabic and English keep their order.
const ink = s => { const w = s.split(/(\s+)/), step = Math.min(.05, 1.8 / w.length); return w.map((x, i) => x.trim() ? `<span style="animation-delay:${(.4 + i * step).toFixed(2)}s">${rich(x)}</span>` : x).join('') }
const canExplain = q => !!(q.why || scene(q.scene))
function explain(el, q, p, T) {
  const N = /[\u0600-\u06ff]/.test(q.why || '') ? AR : T
  el.dir = N.dir; el.lang = N === AR ? 'ar' : 'en'
  const names = f => q.options.filter(f).map(o => o.text).join(T === EN ? ', ' : '، ')
  const art = () => scene(q.scene) || `<div class="swap" dir="auto">${p.length ? `<s>${rich(names((o, k) => p.includes(k) && !o.ok) || names((o, k) => p.includes(k)))}</s>` : ''}<b>${rich(names(o => o.ok))}</b></div>`
  const play = () => { el.innerHTML = `<div class="row"><h2 class="grow">${N.why}</h2><button class="text" data-replay>${N.replay}</button></div><div class="stage">${art()}</div>${q.why ? `<p class="ink pre" dir="auto">${ink(q.why)}</p>` : ''}`; playScene(el); $$('[data-replay]').forEach(b => { if (el.contains(b)) b.onclick = () => { play(); el.querySelector('[data-replay]').focus() } }) }
  el.hidden = false; play()
}
const optRow = (q, p, T) => q.options.map((o, k) => { const m = p.includes(k); return `<div class="o ${o.ok ? 'right' : m ? 'wrong' : ''}"><span class="bub">${L[k]}</span><span class="grow" dir="auto">${rich(o.text)}</span>${o.ok || m ? `<em>${o.ok ? (m ? T.yoursOk : T.right) : T.yours}</em>` : ''}</div>` }).join('')

function examRoom(E, uni) {
  const T = /[\u0600-\u06ff]/.test(JSON.stringify(E.questions.map(q => [q.text, q.options]))) ? AR : EN, attr = `dir="${T.dir}" lang="${T === EN ? 'en' : 'ar'}"`
  const Q = E.questions, key = 'exam:' + E.id, saved = ls.get(key) || {}
  let A = {}, i
  for (const q of Q) { const p = saved[q.id]; if (Array.isArray(p) && p.length && p.every(k => q.options[k])) A[q.id] = p }

  function room() {
    i = Math.max(0, Q.findIndex(q => !A[q.id]))
    show(`${top(`<button id="end" class="quiet">${T.finish}</button>`, T.brand)}<div class="prog" aria-hidden="true"><i id="bar"></i></div>
    <main class="wrap room" ${attr}><div class="work"><p class="small"><bdi>${esc(E.title)}</bdi></p><section id="q"></section><section id="why" class="whybox" aria-live="polite" hidden></section>
    <nav class="row nav"><button id="prev">${T.prev}</button><span class="grow"></span><button class="main" id="next"></button></nav></div>
    <aside><h2>${T.map}</h2><div class="dots" id="dots"></div><dl id="sum"></dl></aside></main>`)
    app.firstElementChild.dir = T.dir
    $('#dots').onclick = e => { const b = e.target.closest('button'); if (b) jump(+b.dataset.n) }
    $('#prev').onclick = () => jump(i - 1)
    $('#next').onclick = () => i === Q.length - 1 ? finish() : jump(i + 1)
    $('#end').onclick = finish
    $('#q').onclick = e => {
      if (e.target.tagName === 'IMG') { dlg.className = 'pic'; dlg.innerHTML = `<form method="dialog">${img(Q[i].image)}<button>${T.close}</button></form>`; dlg.showModal() }
      if (e.target.closest('#check')) answer($$('#q input:checked').map(x => +x.value))
    }
    $('#q').onchange = () => { const p = $$('#q input:checked').map(x => +x.value); Q[i].multi ? $('#check').disabled = !p.length : answer(p) }
    document.addEventListener('keydown', keys)
    leaveView = () => document.removeEventListener('keydown', keys)
    draw()
  }
  const jump = n => { if (n >= 0 && n < Q.length) { i = n; draw(); scrollTo(0, 0) } }
  function bar() {
    const st = q => A[q.id] ? isRight(q, A[q.id]) ? 'ok' : 'no' : '', n = s => Q.filter(q => st(q) === s).length
    $('#dots').innerHTML = Q.map((q, k) => `<button data-n="${k}" class="${st(q)}" aria-current="${k === i}" aria-label="${T.q(k + 1, Q.length)}${st(q) ? '. ' + T[st(q)] : ''}">${k + 1}</button>`).join('')
    const cur = $('#dots [aria-current=true]'), box = $('#dots')
    if (box.scrollWidth > box.clientWidth) box.scrollLeft += cur.getBoundingClientRect().left - box.getBoundingClientRect().left - box.clientWidth / 2 + 18
    $('#bar').style.width = (Q.length - n('')) / Q.length * 100 + '%'
    $('#sum').innerHTML = [['ok', n('ok')], ['no', n('no')], ['left', n('')]].map(([k, v]) => `<div class="${k}"><dt>${T[k]}</dt><dd>${v}</dd></div>`).join('')
    $('#prev').disabled = !i
    $('#next').textContent = i === Q.length - 1 ? T.finish : T.next
  }
  function draw() {
    const q = Q[i], p = A[q.id]
    $('#q').innerHTML = `<h1 class="num">${T.q(i + 1, Q.length)}</h1><div class="stem" id="stem" dir="auto">${rich(q.text)}</div>${img(q.image)}${q.multi && !p ? `<p class="small">${T.multi}</p>` : ''}
    ${p ? `<div class="opts done ${q.multi ? 'multi' : ''}">${optRow(q, p, T)}</div>` : `<fieldset class="opts ${q.multi ? 'multi' : ''}" aria-labelledby="stem">${q.options.map((o, k) => `<label class="o"><input type="${q.multi ? 'checkbox' : 'radio'}" name="o" id="o${k}" value="${k}"><span class="bub">${L[k]}</span><span class="grow" dir="auto">${rich(o.text)}</span></label>`).join('')}</fieldset>${q.multi ? `<button class="main" id="check" disabled>${T.check}</button>` : ''}`}`
    $('#why').hidden = true; $('#why').innerHTML = ''
    if (p && !isRight(q, p) && canExplain(q)) explain($('#why'), q, p, T)
    bar()
  }
  function answer(p) {
    if (A[Q[i].id] || !p.length) return
    A[Q[i].id] = p; ls.set(key, A); draw()
    $('#next').focus({ preventScroll: true })
    if (!$('#why').hidden) { const r = $('#why').getBoundingClientRect(); if (r.bottom > innerHeight) $('#why').scrollIntoView({ block: r.height < innerHeight ? 'end' : 'start', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }) }
  }
  function keys(e) {
    if (dlg.open || e.ctrlKey || e.metaKey || e.altKey) return
    const k = e.key.length === 1 ? L.indexOf(e.key.toUpperCase()) : -1, fwd = T === EN ? 'ArrowRight' : 'ArrowLeft', bwd = T === EN ? 'ArrowLeft' : 'ArrowRight'
    if (k >= 0 && !A[Q[i].id] && Q[i].options[k]) $('#o' + k).click()
    else if (e.key === fwd || e.key === bwd) { e.preventDefault(); jump(i + (e.key === fwd ? 1 : -1)) }
  }
  async function finish() {
    const blank = Q.filter(q => !A[q.id]).length
    if (blank && !await confirmBox(`${T.finish}${T === EN ? '?' : '؟'}`, `<p>${T.blank(blank)}</p>`, T.finish, T.back, T.dir)) return
    ls.del(key)
    const bad = Q.filter(q => !isRight(q, A[q.id])), good = Q.length - bad.length
    show(`${top('', T.brand)}<main ${attr}><section class="score"><div class="wrap"><div class="big">${Math.round(good / Q.length * 100)}%</div><div><h1>${T.score(good, Q.length)}</h1><p><bdi>${esc(E.title)}</bdi></p><div class="row"><button class="main" id="all">${T.all}</button><button data-go="home" class="quiet">${T.home}</button></div></div></div></section>
    <section class="wrap narrow page">${bad.length ? `<h2>${T.review}</h2>${bad.map((q, n) => { const p = A[q.id] || []; return `<article class="rev"><h3>${T.q(Q.indexOf(q) + 1, Q.length)}</h3><p class="pre" dir="auto">${rich(q.text)}</p>${img(q.image)}<div class="opts done">${optRow(q, p, T)}</div>${p.length ? '' : `<p class="small">${T.none}</p>`}${canExplain(q) ? `<div><button data-why="${n}">${/[\u0600-\u06ff]/.test(q.why || '') ? AR.showWhy : T.showWhy}</button></div><section class="whybox" hidden></section>` : ''}</article>` }).join('')}` : `<h2>${T.perfect}</h2>`}</section></main>`)
    app.firstElementChild.dir = T.dir
    $('#all').onclick = () => { A = {}; room() }
    app.querySelector('.page').onclick = e => { const b = e.target.closest('[data-why]'); if (b) { const q = bad[b.dataset.why], el = b.closest('.rev').querySelector('.whybox'); b.parentElement.remove(); explain(el, q, A[q.id] || [], T) } }
  }
  room()
}

// ---------- admin ----------
const out = `<button class="text" id="out">خروج</button>`
function adminShell(html) { show(`${top(out)}${html}`); $('#out').onclick = () => { ls.del('admin'); go('home') } }
async function guard(fn) { try { return await fn() } catch (e) { if (e.status === 401) { ls.del('admin'); login() } toast(e.message) } }
function login() {
  show(`${top()}<main class="wrap narrow page"><h1>دخول الأساتذة</h1><form class="form" id="f"><label for="pw">كلمة المرور<input id="pw" type="password" autocomplete="current-password" required></label><p class="err" id="err" role="alert"></p><div><button class="main">دخول</button></div></form></main>`)
  $('#f').onsubmit = async e => {
    e.preventDefault(); $('#err').textContent = ''
    try { ls.set('admin', (await api('login', { password: $('#pw').value })).token); adminHome() } catch (x) { $('#err').textContent = x.message }
  }
}
function adminHome() {
  if (!ls.get('admin')) return login()
  guard(async () => {
    const { exams } = await api('admin/list')
    known = [...new Map(exams.flatMap(e => e.universities).map(u => [norm(u), u])).values()]
    adminShell(`<main class="wrap page"><div class="row"><h1 class="grow">الامتحانات</h1><button class="main" id="new">امتحان جديد</button></div>
    ${exams.length ? `<div class="found"><ul>${exams.map(e => `<li data-id="${e.id}"><div><h3>${esc(e.title)} <span class="tag">${!e.published ? 'مسودة' : 'منشور'}</span></h3><p class="facts"><span>${esc(e.universities.join('، ') || 'بلا جامعة')}</span><span>${nQ(e.count)}</span></p></div><div class="row"><button data-a="edit">تعديل</button><button data-a="copy">نسخة</button><button class="text" data-a="del">حذف</button></div></li>`).join('')}</ul></div>` : '<p style="margin-top:20px">لا توجد امتحانات بعد. ابدأ بامتحان جديد.</p>'}</main>`)
    $('#new').onclick = () => editor({ title: '', universities: [], published: false, questions: [] })
    app.querySelector('.found')?.addEventListener('click', ev => {
      const b = ev.target.closest('[data-a]'); if (!b) return
      const id = b.closest('li').dataset.id, a = b.dataset.a
      guard(async () => {
        if (a === 'del') {
          const e = exams.find(x => x.id === id)
          if (await confirmBox('حذف الامتحان؟', `<p>سيُحذف «${esc(e.title)}» بكل أسئلته، ولا يمكن استرجاعه.</p>`, 'احذف')) { await api('admin/remove', { id }); adminHome() }
          return
        }
        const d = await api('admin/get', { id })
        if (a === 'copy') editor({ ...d.exam, id: undefined, title: d.exam.title + ' (نسخة)', published: false })
        else editor(d.exam)
      })
    })
  })
}

function editor(E) {
  let touched = false
  const opt = () => ({ text: '', ok: false }), blank = () => ({ text: '', image: '', why: '', multi: false, options: [opt(), opt(), opt(), opt()] })
  const fld = (k, label, attr = '', cls = '', help = '') => `<label class="${cls}" for="e-${k}">${label}<input id="e-${k}" data-k="${k}" value="${esc(E[k])}" ${attr}>${help && `<small>${help}</small>`}</label>`
  adminShell(`<main class="wrap page"><h1>${E.id ? 'تعديل الامتحان' : 'امتحان جديد'}</h1>
  <div id="ed"><section class="sec grid">${fld('title', 'عنوان الامتحان', 'maxlength="160"', 'w')}
  <div class="w"><label for="e-uni">الجامعات التي يظهر لها الامتحان<input id="e-uni" list="unis" placeholder="اكتب اسم الجامعة ثم Enter"></label><datalist id="unis">${known.map(k => `<option value="${esc(k)}">`).join('')}</datalist><div class="row" id="us" style="margin-top:8px"></div></div></section>
  <section class="sec"><div class="row"><h2 class="grow" id="qn"></h2><button id="paste">لصق أسئلة من نص</button></div><div class="stackv" id="qs"></div><div><button id="addq">أضف سؤالاً</button></div></section></div>
  <div class="sticky row" style="margin-top:28px"><p class="err grow" id="err" role="alert"></p><button id="back">رجوع</button><button id="draft">${E.published ? 'إيقاف النشر وحفظ' : 'حفظ كمسودة'}</button><button class="main" id="pub">${E.published ? 'حفظ التعديلات' : 'نشر الامتحان'}</button></div></main>`)

  const drawU = () => { $('#us').innerHTML = E.universities.length ? E.universities.map((u, i) => `<button data-u="${i}" aria-label="إزالة ${esc(u)}">${esc(u)} ×</button>`).join('') : '<small>لا تظهر للطلاب إلا الجامعات التي تكتبها هنا.</small>' }
  const qHtml = (q, i) => `<article class="qe" data-q="${i}"><div class="row"><h3 class="grow">السؤال ${i + 1}</h3><button class="text" data-a="up" ${i ? '' : 'disabled'} aria-label="انقل لأعلى">أعلى</button><button class="text" data-a="dn" ${i < E.questions.length - 1 ? '' : 'disabled'} aria-label="انقل لأسفل">أسفل</button><button class="text" data-a="rm">حذف</button></div>
  <label for="q${i}">نص السؤال<textarea id="q${i}" data-f="text" rows="2" dir="auto">${esc(q.text)}</textarea></label>
  ${q.image ? `${img(q.image)}<div><button class="text" data-a="noimg">إزالة الصورة</button></div>` : ''}
  ${q.options.map((o, k) => `<div class="oe"><input type="${q.multi ? 'checkbox' : 'radio'}" name="r${i}" id="r${i}-${k}" data-ok="${k}" ${o.ok ? 'checked' : ''} aria-label="الخيار ${L[k]} صحيح"><b>${L[k]}</b><input id="t${i}-${k}" data-o="${k}" dir="auto" value="${esc(o.text)}" aria-label="نص الخيار ${L[k]}"></div>`).join('')}
  <small>حدد الدائرة بجانب الجواب الصحيح. الخيارات الفارغة لا تُحفظ.</small>
  <div class="row">${q.options.length < 8 ? '<button data-a="opt">أضف خياراً</button>' : ''}<label class="btn check" for="i${i}" style="cursor:pointer">${q.image ? 'غيّر الصورة' : 'أضف صورة'}<input type="file" id="i${i}" accept="image/*" data-img hidden></label><label class="check" for="m${i}"><input type="checkbox" id="m${i}" data-multi ${q.multi ? 'checked' : ''}>أكثر من جواب صحيح</label></div>
  <label for="w${i}">الشرح عند الخطأ<textarea id="w${i}" data-f="why" rows="2" dir="auto">${esc(q.why)}</textarea>${scene(q.scene) ? '<small>لهذا السؤال رسم متحرك يظهر مع الشرح.</small>' : ''}</label></article>`
  const drawQ = () => { $('#qs').innerHTML = E.questions.map(qHtml).join(''); $('#qn').textContent = `الأسئلة: ${E.questions.length}` }
  const one = i => { $(`[data-q="${i}"]`).outerHTML = qHtml(E.questions[i], i) }

  const addU = () => { const v = $('#e-uni').value.trim(); if (!v) return; const u = known.find(k => norm(k) === norm(v)) || v; if (!E.universities.some(x => norm(x) === norm(u))) E.universities.push(u); $('#e-uni').value = ''; touched = true; drawU() }
  $('#e-uni').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); addU() } }
  $('#e-uni').onchange = addU
  $('#us').onclick = e => { const b = e.target.closest('[data-u]'); if (b) { E.universities.splice(+b.dataset.u, 1); touched = true; drawU() } }

  $('#ed').addEventListener('input', e => {
    const t = e.target, d = t.dataset
    touched = true
    if (d.k) E[d.k] = t.type === 'checkbox' ? t.checked : t.value
    const box = t.closest('[data-q]'); if (!box) return
    const q = E.questions[+box.dataset.q]
    if (d.f) q[d.f] = t.value
    if (d.o) q.options[+d.o].text = t.value
    if (d.ok) { if (!q.multi) q.options.forEach(o => { o.ok = false }); q.options[+d.ok].ok = t.checked }
  })
  $('#ed').addEventListener('change', async e => {
    const t = e.target, box = t.closest('[data-q]'); if (!box) return
    const i = +box.dataset.q, q = E.questions[i]
    if ('multi' in t.dataset) { q.multi = t.checked; if (!q.multi) { const f = q.options.find(o => o.ok); q.options.forEach(o => { o.ok = o === f }) } one(i) }
    if ('img' in t.dataset && t.files[0]) { try { q.image = await shrink(t.files[0]); touched = true; drawQ() } catch { toast('تعذر فتح هذه الصورة. جرّب JPG أو PNG') } }
  })
  $('#qs').onclick = async e => {
    const b = e.target.closest('[data-a]'); if (!b) return
    const i = +b.closest('[data-q]').dataset.q, Q = E.questions, a = b.dataset.a
    touched = true
    if (a === 'opt') { Q[i].options.push(opt()); one(i); return $(`#t${i}-${Q[i].options.length - 1}`).focus() }
    if (a === 'noimg') { Q[i].image = ''; return one(i) }
    if (a === 'rm') { if (Q[i].text && !await confirmBox('حذف السؤال؟', `<p dir="auto">${esc(Q[i].text.slice(0, 160))}</p>`, 'احذف')) return; Q.splice(i, 1) }
    if (a === 'up') [Q[i - 1], Q[i]] = [Q[i], Q[i - 1]]
    if (a === 'dn') [Q[i + 1], Q[i]] = [Q[i], Q[i + 1]]
    drawQ()
  }
  $('#addq').onclick = () => { E.questions.push(blank()); touched = true; drawQ(); $(`#q${E.questions.length - 1}`).focus() }
  $('#paste').onclick = () => {
    dlg.className = ''
    dlg.innerHTML = `<form method="dialog" class="stackv"><h2>لصق أسئلة من نص</h2><p class="small">كل خيار في سطر، والجواب في سطر بعده:</p><pre class="why" dir="ltr" style="margin:0;font-size:14px;white-space:pre-wrap">1. What is 2 + 2?
A) 3
B) 4
Answer: B
Explanation: 2 + 2 = 4</pre><p class="small">تصلح أيضاً: أ) ب) ج) د) مع «الجواب:» و«الشرح:»، أو نجمة * قبل الخيار الصحيح.</p><label for="bulk">الأسئلة<textarea id="bulk" rows="9" dir="auto"></textarea></label><div class="row"><button class="main" value="yes">أضف الأسئلة</button><button value="">رجوع</button></div></form>`
    dlg.returnValue = ''; dlg.showModal()
    dlg.addEventListener('close', () => {
      if (dlg.returnValue !== 'yes') return
      const got = parse($('#bulk').value), bad = got.filter(q => !q.options.some(o => o.ok)).length
      if (!got.length) return toast('لم نجد أسئلة. تأكد أن كل خيار في سطر ويبدأ بحرف مثل A) أو أ)')
      E.questions.push(...got.map(q => ({ ...blank(), ...q }))); touched = true; drawQ()
      toast(`أضفنا ${nQ(got.length)}${bad ? `. بلا جواب محدد: ${bad}` : ''}`)
    }, { once: true })
  }
  $('#back').onclick = async () => { if (!touched || await confirmBox('الخروج بلا حفظ؟', '<p>ستفقد التعديلات التي لم تحفظها.</p>', 'اخرج', 'ابقَ هنا')) adminHome() }
  const save = async published => {
    addU(); $('#err').textContent = ''; $('#pub').disabled = $('#draft').disabled = true
    try { await api('admin/put', { exam: { ...E, published } }); toast(published ? 'الامتحان منشور' : 'حُفظت المسودة'); touched = false; adminHome() }
    catch (e) { $('#err').textContent = e.status === 401 ? 'انتهت جلستك. افتح الموقع في نافذة أخرى وسجّل الدخول ثم احفظ من هنا' : e.message; $('#pub').disabled = $('#draft').disabled = false }
  }
  $('#pub').onclick = () => save(true)
  $('#draft').onclick = () => save(false)
  const bye = e => { if (touched) e.preventDefault() }
  addEventListener('beforeunload', bye); leaveView = () => removeEventListener('beforeunload', bye)
  drawU(); drawQ()
}
async function shrink(file) {
  const b = await createImageBitmap(file), k = Math.min(1, 1000 / Math.max(b.width, b.height))
  const c = Object.assign(document.createElement('canvas'), { width: Math.round(b.width * k), height: Math.round(b.height * k) }), g = c.getContext('2d')
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(b, 0, 0, c.width, c.height)
  return c.toDataURL('image/jpeg', .75)
}
function parse(src) {
  const AR = 'أبجدهوزح', idx = c => { c = c.toUpperCase().replace('ا', 'أ'); return L.includes(c) ? L.indexOf(c) : AR.indexOf(c) }
  const out = []
  let q = null, last = null
  const fresh = t => { q = { text: t, options: [], why: '' }; out.push(q); last = 'text' }
  for (const raw of src.split(/\r?\n/)) {
    const s = raw.trim(); let m
    if (!s) { if (q?.options.length) last = 'gap'; continue }
    if (q?.options.length && (m = /^(?:answers?|ans|الجواب(?: الصحيح)?|الإجابة(?: الصحيحة)?|الاجابة(?: الصحيحة)?)\s*[:：\-]\s*(.+)$/i.exec(s))) {
      const found = m[1].split(/[\s,،+&]+|\band\b/).map(x => x.replace(/[).\-]+$/, '')).filter(x => x.length === 1).map(idx).filter(k => k >= 0 && q.options[k])
      if (found.length) q.options.forEach((o, k) => { o.ok = found.includes(k) })
      last = 'done'; continue
    }
    if (q?.options.length && (m = /^(?:explanation|الشرح|التوضيح)\s*[:：\-]\s*(.*)$/i.exec(s))) { q.why = m[1]; last = 'why'; continue }
    if (q && (m = /^(\*?)\s*\(?([A-Ha-hأابجدهوزح])ـ?\s*[).\-:]\s*(\*?)\s*(.+?)\s*(\*?)$/.exec(s)) && idx(m[2]) === q.options.length) {
      q.options.push({ text: m[4], ok: !!(m[1] || m[3] || m[5]) }); last = 'opt'; continue
    }
    const numbered = /^(?:س|Q|سؤال)?\s*[\d٠-٩]+\s*[).:\-–]\s*(.+)$/i.exec(s)
    if (!q || (numbered && q.options.length) || last === 'gap' || last === 'done') { fresh(numbered ? numbered[1] : s); continue }
    if (last === 'why') q.why += '\n' + s
    else if (last === 'opt') q.options.at(-1).text += ' ' + s
    else q.text += '\n' + s
  }
  return out.filter(x => x.options.length).map(x => ({ ...x, multi: x.options.filter(o => o.ok).length > 1 }))
}
window.parseQuestions = parse

addEventListener('hashchange', () => go(location.hash === '#admin' ? 'admin' : 'home'))
go(location.hash === '#admin' ? 'admin' : 'home')
}
