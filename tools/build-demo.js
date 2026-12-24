// Builds dist/demo.html: the whole site in one page, with the server running inside the
// browser and nothing stored. For showing the site only: nothing a teacher saves in it lasts.
import { readFileSync as read, writeFileSync, mkdirSync } from 'node:fs'
const at = p => new URL('../' + p, import.meta.url)
const f = p => read(at(p), 'utf8')
const safe = s => s.replace(/<\/script/gi, '<\\/script')
const put = (h, a, b) => { if (!h.includes(a)) throw new Error('missing ' + a); return h.replace(a, () => b) }
let h = f('public/index.html')
h = put(h, '<title>قاعة الامتحان</title>', '<title>تجربة قاعة الامتحان</title>\n<meta name="claude:search" content="A working demo of an Arabic online exam site. A student picks a university, moves freely between its multiple choice questions, then finishes to see a score and a review of every answer. No timer and no sign-up. Teachers log in to write or paste questions. Red and white like an optical answer sheet. Also: quiz app, MCQ practice, mock exam.">')
h = put(h, '<link rel="icon" href="icon.svg">\n', '')
h = put(h, '<link rel="stylesheet" href="style.css">', `<style>${f('public/style.css')}</style>`)
h = put(h, '<script src="app.js"></script>', `<script>
${safe(f('core.js').replace(/^export /gm, ''))}
{
const m = new Map(), c = v => structuredClone(v)
window.DEMO = createApp({ password: 'demo1234', store: {
  get: async k => c(m.get(k) ?? null), set: async (k, v) => { m.set(k, c(v)) },
  setNew: async (k, v) => !m.has(k) && !!m.set(k, c(v)), del: async k => { m.delete(k) },
  keys: async p => [...m.keys()].filter(k => k.startsWith(p)) } })
}
</script>
<script>${safe(f('public/app.js'))}</script>`)
mkdirSync(at('dist'), { recursive: true })
writeFileSync(at('dist/demo.html'), h)
