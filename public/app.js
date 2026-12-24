'use strict'
{
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)]
const app = $('#app'), dlg = $('#dlg')
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
const L = 'ABCDEFGH'
const DEMO = window.DEMO

// ---------- plumbing ----------
const mem = {}
const ls = {
  get(k) { try { return JSON.parse(DEMO ? mem[k] : localStorage.getItem(k)) } catch { return null } },
  set(k, v) { try { DEMO ? mem[k] = JSON.stringify(v) : localStorage.setItem(k, JSON.stringify(v)) } catch {} },
  del(k) { try { DEMO ? delete mem[k] : localStorage.removeItem(k) } catch {} }
}
async function api(name, body = {}) {
  const init = { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + (ls.get('admin') || '') }, body: JSON.stringify(body) }
  let r
  try { r = DEMO ? await DEMO(new Request('https://demo.invalid/api/' + name, init)) : await fetch('/api/' + name, init) }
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
const foot = () => `<footer class="foot"><div class="wrap row"><small class="grow">تظهر النتيجة ومراجعة الأجوبة بعد إنهاء الامتحان.</small><button class="text" data-go="admin">دخول الأساتذة</button></div></footer>`
function go(v) { if (v === 'admin') { if (location.hash !== '#admin') history.replaceState(null, '', '#admin'); adminHome() } else { if (location.hash) history.replaceState(null, '', location.pathname + location.search); home() } }
document.addEventListener('click', e => { const b = e.target.closest('[data-go]'); if (b) go(b.dataset.go) })

// ---------- universities ----------
const UNIS = `جامعة بغداد|baghdad;الجامعة المستنصرية|mustansiriyah;جامعة النهرين|nahrain;الجامعة التكنولوجية|technology;الجامعة العراقية|iraqia;جامعة البصرة|basrah basra;جامعة الموصل|mosul;جامعة الكوفة|kufa;جامعة بابل|babylon;جامعة كربلاء|kerbala karbala;جامعة القادسية|qadisiyah;جامعة ذي قار|thi qar dhi qar;جامعة ميسان|misan maysan;جامعة واسط|wasit;جامعة ديالى|diyala;جامعة الأنبار|anbar;جامعة الفلوجة|fallujah;جامعة تكريت|tikrit;جامعة سامراء|samarra;جامعة كركوك|kirkuk;جامعة المثنى|muthanna;جامعة مدينة العلم|madenat alelem madinat alilm;جامعة سومر|sumer;جامعة نينوى|ninevah;جامعة تلعفر|telafer;جامعة الحمدانية|hamdaniya;جامعة القاسم الخضراء|qasim green;جامعة الكرخ للعلوم|karkh;جامعة ابن سينا للعلوم الطبية والصيدلانية|ibn sina;جامعة جابر بن حيان للعلوم الطبية والصيدلانية|jabir ibn hayyan;جامعة تكنولوجيا المعلومات والاتصالات|uoitc information technology;جامعة صلاح الدين|salahaddin erbil;جامعة هولير الطبية|hawler;جامعة السليمانية|sulaimani;جامعة دهوك|duhok;جامعة زاخو|zakho;جامعة كوية|koya;جامعة سوران|soran;جامعة حلبجة|halabja`
  .split(';').map(s => { const [ar, en] = s.split('|'); return { ar, en } })
const norm = s => String(s).toLowerCase().replace(/[\u064b-\u0652\u0640]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').filter(w => !['جامعه', 'الجامعه', 'كليه', 'الكليه', 'university', 'college', 'of', 'the'].includes(w)).map(w => w.length > 4 ? w.replace(/^ال/, '') : w).join(' ')
let known = UNIS.map(u => ({ ...u, n: norm(u.ar) }))
function addKnown(list) { for (const ar of list) { const n = norm(ar); if (n && !known.some(k => k.n === n)) known.push({ ar, en: '', n }) } }
function match(v) {
  const n = norm(v)
  if (!n) return []
  const exact = known.filter(k => k.n === n || k.en.split(' ').includes(n))
  if (exact.length) return exact
  const starts = known.filter(k => k.n.startsWith(n) || k.en.startsWith(n))
  return [...starts, ...known.filter(k => !starts.includes(k) && n.length > 1 && (k.n.includes(n) || k.en.includes(n)))]
}

// ---------- choose a university ----------
function omrArt() {
  const marks = [1, 3, 0, 2, 1, 0, 3, 2], rows = marks.map((m, r) => {
    const y = 62 + r * 40
    return `<text x="396" y="${y + 6}" font-size="17" font-weight="600" text-anchor="middle" fill="#c01f43">${r + 1}</text>` + [0, 1, 2, 3].map(i => {
      const x = 336 - i * 62, f = i === m
      return `<circle cx="${x}" cy="${y}" r="14" fill="#fff" stroke="#c01f43" stroke-width="1.8"/>` + (f
        ? `<circle cx="${x}" cy="${y}" r="13.5" fill="#3a3d43"/><path d="M${x - 9} ${y + 4}l14-13M${x - 7} ${y + 9}l17-15M${x} ${y + 11}l10-9" stroke="#6b6f77" stroke-width="1.6"/>`
        : `<text x="${x}" y="${y + 5}" font-size="13" text-anchor="middle" fill="#c01f43">${L[i]}</text>`)
    }).join('') + `<rect x="16" y="${y - 6}" width="26" height="12" fill="#22252a"/>`
  }).join('')
  return `<svg viewBox="0 0 420 372" aria-hidden="true" font-family="Readex Pro,Tahoma,sans-serif"><path d="M16 26h388" stroke="#c01f43" stroke-width="2"/><rect x="66" y="42" width="300" height="40" fill="#fdeaee"/><rect x="66" y="122" width="300" height="40" fill="#fdeaee"/><rect x="66" y="202" width="300" height="40" fill="#fdeaee"/><rect x="66" y="282" width="300" height="40" fill="#fdeaee"/>${rows}
  <g transform="translate(104 236) rotate(38)"><path d="M0 0l22-9v18z" fill="#ecc79a"/><path d="M0 0l8-3.300v6.600z" fill="#22252a"/><rect x="22" y="-9" width="150" height="6" fill="#ffd34d"/><rect x="22" y="-3" width="150" height="6" fill="#f2b90c"/><rect x="22" y="3" width="150" height="6" fill="#c9950a"/><rect x="172" y="-9" width="14" height="18" fill="#c3c7cd"/><rect x="186" y="-9" width="16" height="18" rx="4" fill="#e8798f"/></g></svg>`
}
function home() {
  show(`${top()}<main><section class="hero"><div class="wrap"><div class="ask"><h1>اختر جامعتك</h1>
  <label for="uni">ابحث بالاسم<input id="uni" type="search" autocomplete="off" placeholder="مثلاً: بغداد"></label></div><div class="sheet">${omrArt()}</div></div></section>
  <section class="wrap page"><div class="unis" id="unis"></div></section></main>${foot()}`)
  const inp = $('#uni')
  let own = []
  const list = () => norm(inp.value) ? match(inp.value) : [...known].sort((a, b) => own.includes(b.n) - own.includes(a.n))
  const draw = () => {
    const m = list()
    $('#unis').innerHTML = m.map(k => `<button data-u="${esc(k.ar)}">${esc(k.ar)}</button>`).join('') || `<p>لم نجد هذا الاسم. <button class="text" data-u="${esc(inp.value.trim())}">تابع باسم «${esc(inp.value.trim())}»</button></p>`
  }
  inp.oninput = draw
  inp.onkeydown = e => { if (e.key === 'Enter' && norm(inp.value)) $('#unis [data-u]').click() }
  $('#unis').onclick = e => { const b = e.target.closest('[data-u]'); if (b) enter(b.dataset.u) }
  draw()
  api('unis').then(d => { addKnown(d.universities); own = d.universities.map(norm); if (inp.isConnected) draw() }).catch(() => {})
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
  dir: 'rtl', brand: 'قاعة الامتحان', prev: 'السابق', next: 'التالي', finish: 'إنهاء الامتحان', close: 'إغلاق', multi: 'اختر كل الأجوبة الصحيحة.', done: 'مجاب',
  yours: 'جوابك', yoursOk: 'جوابك، صحيح', right: 'الجواب الصحيح', review: 'مراجعة الأجوبة', none: 'لم تجب عن هذا السؤال.', back: 'أكمل الحل',
  all: 'أعد الامتحان', home: 'اختر جامعة أخرى', q: (i, n) => `السؤال ${i} من ${n}`, score: (g, n) => `جاوبت ${g} من ${n} صح`, blank: n => `أسئلة بلا جواب: ${n}`
}
const EN = {
  dir: 'ltr', brand: 'Exam Hall', prev: 'Previous', next: 'Next', finish: 'Finish exam', close: 'Close', multi: 'Choose all correct answers.', done: 'answered',
  yours: 'Your answer', yoursOk: 'Your answer, correct', right: 'Correct answer', review: 'Review your answers', none: 'You did not answer this question.', back: 'Keep going',
  all: 'Retake the exam', home: 'Choose another university', q: (i, n) => `Question ${i} of ${n}`, score: (g, n) => `${g} of ${n} correct`, blank: n => `Unanswered questions: ${n}`
}
function examRoom(E, uni) {
  const T = /[\u0600-\u06ff]/.test(E.title + JSON.stringify(E.questions)) ? AR : EN, attr = `dir="${T.dir}" lang="${T === EN ? 'en' : 'ar'}"`
  const Q = E.questions, key = 'exam:' + E.id, saved = ls.get(key) || {}
  let A = {}, i
  for (const q of Q) { const p = saved[q.id]; if (Array.isArray(p) && p.length && p.every(k => q.options[k])) A[q.id] = p }

  function room() {
    i = Math.max(0, Q.findIndex(q => !A[q.id]))
    show(`${top('', T.brand)}<main class="deck wrap" ${attr}><div class="row"><h1 class="grow">${esc(E.title)}</h1>${T === EN ? '' : `<small>${esc(uni)}</small>`}</div>
    <div class="dots" id="dots"></div><section class="face" id="q"></section>
    <div class="row"><button id="prev">${T.prev}</button><span class="grow"></span><button id="end">${T.finish}</button><button class="main" id="next">${T.next}</button></div></main>`)
    $('#dots').onclick = e => { const b = e.target.closest('button'); if (b) jump(+b.dataset.n) }
    $('#prev').onclick = () => jump(i - 1)
    $('#next').onclick = () => jump(i + 1)
    $('#end').onclick = finish
    $('#q').onclick = e => { if (e.target.tagName === 'IMG') { dlg.className = 'pic'; dlg.innerHTML = `<form method="dialog">${img(Q[i].image)}<button>${T.close}</button></form>`; dlg.showModal() } }
    $('#q').onchange = () => { const p = $$('#q input:checked').map(x => +x.value); p.length ? A[Q[i].id] = p : delete A[Q[i].id]; ls.set(key, A); bar() }
    document.addEventListener('keydown', keys)
    leaveView = () => document.removeEventListener('keydown', keys)
    draw()
  }
  const jump = n => { if (n >= 0 && n < Q.length) { i = n; draw(); scrollTo(0, 0) } }
  function bar() {
    const last = i === Q.length - 1
    $('#dots').innerHTML = Q.map((q, n) => `<button data-n="${n}" class="${A[q.id] ? 'in' : ''}" aria-current="${n === i}" aria-label="${T.q(n + 1, Q.length)}${A[q.id] ? '. ' + T.done : ''}">${n + 1}</button>`).join('')
    $('#prev').disabled = !i
    $('#next').hidden = last
    $('#end').className = last || Q.every(q => A[q.id]) ? 'main' : ''
  }
  function draw() {
    const q = Q[i], p = A[q.id]
    $('#q').innerHTML = `<p class="small">${T.q(i + 1, Q.length)}</p><div class="stem" id="stem" dir="auto">${esc(q.text)}</div>${img(q.image)}${q.multi ? `<p class="small">${T.multi}</p>` : ''}
    <fieldset class="opts ${q.multi ? 'multi' : ''}" aria-labelledby="stem">${q.options.map((o, k) => `<label class="opt"><input type="${q.multi ? 'checkbox' : 'radio'}" name="o" id="o${k}" value="${k}" ${p?.includes(k) ? 'checked' : ''}><span class="bub">${L[k]}</span><span class="grow" dir="auto">${esc(o.text)}</span></label>`).join('')}</fieldset>`
    bar()
  }
  function keys(e) {
    if (dlg.open || e.ctrlKey || e.metaKey || e.altKey) return
    const k = e.key.length === 1 ? L.indexOf(e.key.toUpperCase()) : -1, fwd = T === EN ? 'ArrowRight' : 'ArrowLeft', bwd = T === EN ? 'ArrowLeft' : 'ArrowRight'
    if (k >= 0 && Q[i].options[k]) $('#o' + k).click()
    else if (e.key === fwd || e.key === bwd) { e.preventDefault(); jump(i + (e.key === fwd ? 1 : -1)) }
  }
  async function finish() {
    const blank = Q.filter(q => !A[q.id]).length
    if (blank && !await confirmBox(`${T.finish}${T === EN ? '?' : '؟'}`, `<p>${T.blank(blank)}</p>`, T.finish, T.back, T.dir)) return
    ls.del(key)
    const good = Q.filter(q => isRight(q, A[q.id])).length
    show(`${top('', T.brand)}<main ${attr}><section class="score"><div class="wrap"><div class="big">${Math.round(good / Q.length * 100)}%</div><div><h1>${T.score(good, Q.length)}</h1><p>${esc(E.title)}</p></div></div></section>
    <section class="wrap narrow page"><div class="row"><button class="main" id="all">${T.all}</button><button data-go="home">${T.home}</button></div><h2 style="margin-block:32px 14px">${T.review}</h2>
    ${Q.map((q, n) => { const p = A[q.id] || []; return `<article class="rev"><h3>${T.q(n + 1, Q.length)}</h3><p class="pre" dir="auto">${esc(q.text)}</p>${img(q.image)}<div>${q.options.map((o, k) => { const m = p.includes(k); return `<div class="o ${o.ok ? 'right' : m ? 'wrong' : ''}"><b>${L[k]}</b><span dir="auto">${esc(o.text)}</span>${o.ok || m ? `<em>${o.ok ? (m ? T.yoursOk : T.right) : T.yours}</em>` : ''}</div>` }).join('')}</div>${p.length ? '' : `<p class="small">${T.none}</p>`}</article>` }).join('')}</section></main>`)
    $('#all').onclick = () => { A = {}; room() }
  }
  room()
}

// ---------- admin ----------
const out = `<button class="text" id="out">خروج</button>`
function adminShell(html) { show(`${top(out)}${html}`); $('#out').onclick = () => { ls.del('admin'); go('home') } }
async function guard(fn) { try { return await fn() } catch (e) { if (e.status === 401) { ls.del('admin'); login() } toast(e.message) } }
function login() {
  show(`${top()}<main class="wrap narrow page"><h1>دخول الأساتذة</h1><form class="form" id="f"><label for="pw">كلمة المرور<input id="pw" type="password" autocomplete="current-password" required></label>${DEMO ? '<p class="small">كلمة مرور هذه التجربة: demo1234</p>' : ''}<p class="err" id="err" role="alert"></p><div><button class="main">دخول</button></div></form></main>`)
  $('#f').onsubmit = async e => {
    e.preventDefault(); $('#err').textContent = ''
    try { ls.set('admin', (await api('login', { password: $('#pw').value })).token); adminHome() } catch (x) { $('#err').textContent = x.message }
  }
}
function adminHome() {
  if (!ls.get('admin')) return login()
  guard(async () => {
    const { exams } = await api('admin/list')
    adminShell(`<main class="wrap page"><div class="row"><h1 class="grow">الامتحانات</h1><button class="main" id="new">امتحان جديد</button></div>
    ${exams.length ? `<div class="found"><ul>${exams.map(e => `<li data-id="${e.id}"><div><h3>${esc(e.title)} <span class="tag">${!e.published ? 'مسودة' : 'منشور'}</span></h3><p class="facts"><span>${esc(e.universities.join('، ') || 'كل الجامعات')}</span><span>${nQ(e.count)}</span></p></div><div class="row"><button data-a="edit">تعديل</button><button data-a="copy">نسخة</button><button class="text" data-a="del">حذف</button></div></li>`).join('')}</ul></div>` : '<p style="margin-top:20px">لا توجد امتحانات بعد. ابدأ بامتحان جديد.</p>'}</main>`)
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
  const opt = () => ({ text: '', ok: false }), blank = () => ({ text: '', image: '', multi: false, options: [opt(), opt(), opt(), opt()] })
  const fld = (k, label, attr = '', cls = '', help = '') => `<label class="${cls}" for="e-${k}">${label}<input id="e-${k}" data-k="${k}" value="${esc(E[k])}" ${attr}>${help && `<small>${help}</small>`}</label>`
  adminShell(`<main class="wrap page"><h1>${E.id ? 'تعديل الامتحان' : 'امتحان جديد'}</h1>
  <div id="ed"><section class="sec grid">${fld('title', 'عنوان الامتحان', 'maxlength="160"', 'w')}
  <div class="w"><label for="e-uni">الجامعات التي يظهر لها الامتحان<input id="e-uni" list="unis" placeholder="اكتب اسم الجامعة ثم Enter"></label><datalist id="unis">${known.map(k => `<option value="${esc(k.ar)}">`).join('')}</datalist><div class="row" id="us" style="margin-top:8px"></div></div></section>
  <section class="sec"><div class="row"><h2 class="grow" id="qn"></h2><button id="paste">لصق أسئلة من نص</button></div><div class="stackv" id="qs"></div><div><button id="addq">أضف سؤالاً</button></div></section></div>
  <div class="sticky row" style="margin-top:28px"><p class="err grow" id="err" role="alert"></p><button id="back">رجوع</button><button id="draft">${E.published ? 'إيقاف النشر وحفظ' : 'حفظ كمسودة'}</button><button class="main" id="pub">${E.published ? 'حفظ التعديلات' : 'نشر الامتحان'}</button></div></main>`)

  const drawU = () => { $('#us').innerHTML = E.universities.length ? E.universities.map((u, i) => `<button data-u="${i}" aria-label="إزالة ${esc(u)}">${esc(u)} ×</button>`).join('') : '<small>بلا اختيار: يظهر الامتحان لكل الجامعات.</small>' }
  const qHtml = (q, i) => `<article class="qe" data-q="${i}"><div class="row"><h3 class="grow">السؤال ${i + 1}</h3><button class="text" data-a="up" ${i ? '' : 'disabled'} aria-label="انقل لأعلى">أعلى</button><button class="text" data-a="dn" ${i < E.questions.length - 1 ? '' : 'disabled'} aria-label="انقل لأسفل">أسفل</button><button class="text" data-a="rm">حذف</button></div>
  <label for="q${i}">نص السؤال<textarea id="q${i}" data-f="text" rows="2" dir="auto">${esc(q.text)}</textarea></label>
  ${q.image ? `${img(q.image)}<div><button class="text" data-a="noimg">إزالة الصورة</button></div>` : ''}
  ${q.options.map((o, k) => `<div class="oe"><input type="${q.multi ? 'checkbox' : 'radio'}" name="r${i}" id="r${i}-${k}" data-ok="${k}" ${o.ok ? 'checked' : ''} aria-label="الخيار ${L[k]} صحيح"><b>${L[k]}</b><input id="t${i}-${k}" data-o="${k}" dir="auto" value="${esc(o.text)}" aria-label="نص الخيار ${L[k]}"></div>`).join('')}
  <small>حدد الدائرة بجانب الجواب الصحيح. الخيارات الفارغة لا تُحفظ.</small>
  <div class="row">${q.options.length < 8 ? '<button data-a="opt">أضف خياراً</button>' : ''}<label class="btn check" for="i${i}" style="cursor:pointer">${q.image ? 'غيّر الصورة' : 'أضف صورة'}<input type="file" id="i${i}" accept="image/*" data-img hidden></label><label class="check" for="m${i}"><input type="checkbox" id="m${i}" data-multi ${q.multi ? 'checked' : ''}>أكثر من جواب صحيح</label></div></article>`
  const drawQ = () => { $('#qs').innerHTML = E.questions.map(qHtml).join(''); $('#qn').textContent = `الأسئلة: ${E.questions.length}` }
  const one = i => { $(`[data-q="${i}"]`).outerHTML = qHtml(E.questions[i], i) }

  const addU = () => { const v = $('#e-uni').value.trim(); if (!v) return; const m = match(v), u = m.length === 1 ? m[0].ar : v; if (!E.universities.some(x => norm(x) === norm(u))) E.universities.push(u); $('#e-uni').value = ''; touched = true; drawU() }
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
Answer: B</pre><p class="small">تصلح أيضاً: أ) ب) ج) د) مع «الجواب:»، أو نجمة * قبل الخيار الصحيح.</p><label for="bulk">الأسئلة<textarea id="bulk" rows="9" dir="auto"></textarea></label><div class="row"><button class="main" value="yes">أضف الأسئلة</button><button value="">رجوع</button></div></form>`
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
  const fresh = t => { q = { text: t, options: [] }; out.push(q); last = 'text' }
  for (const raw of src.split(/\r?\n/)) {
    const s = raw.trim(); let m
    if (!s) { if (q?.options.length) last = 'gap'; continue }
    if (q?.options.length && (m = /^(?:answers?|ans|الجواب(?: الصحيح)?|الإجابة(?: الصحيحة)?|الاجابة(?: الصحيحة)?)\s*[:：\-]\s*(.+)$/i.exec(s))) {
      const found = m[1].split(/[\s,،+&]+|\band\b/).map(x => x.replace(/[).\-]+$/, '')).filter(x => x.length === 1).map(idx).filter(k => k >= 0 && q.options[k])
      if (found.length) q.options.forEach((o, k) => { o.ok = found.includes(k) })
      last = 'done'; continue
    }
    if (q?.options.length && (m = /^(?:explanation|الشرح|التوضيح)\s*[:：\-]\s*(.*)$/i.exec(s))) { last = 'why'; continue } // explanations are not used
    if (q && (m = /^(\*?)\s*\(?([A-Ha-hأابجدهوزح])ـ?\s*[).\-:]\s*(\*?)\s*(.+?)\s*(\*?)$/.exec(s)) && idx(m[2]) === q.options.length) {
      q.options.push({ text: m[4], ok: !!(m[1] || m[3] || m[5]) }); last = 'opt'; continue
    }
    const numbered = /^(?:س|Q|سؤال)?\s*[\d٠-٩]+\s*[).:\-–]\s*(.+)$/i.exec(s)
    if (!q || (numbered && q.options.length) || last === 'gap' || last === 'done') { fresh(numbered ? numbered[1] : s); continue }
    if (last === 'why') continue
    else if (last === 'opt') q.options.at(-1).text += ' ' + s
    else q.text += '\n' + s
  }
  return out.filter(x => x.options.length).map(x => ({ ...x, multi: x.options.filter(o => o.ok).length > 1 }))
}
window.parseQuestions = parse

addEventListener('hashchange', () => go(location.hash === '#admin' ? 'admin' : 'home'))
go(location.hash === '#admin' ? 'admin' : 'home')
}
