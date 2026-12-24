// The same API as server.js, on Netlify Functions, with Netlify Blobs as the store.
import { getStore } from '@netlify/blobs'
import { createApp } from '../../core.js'
import { content } from '../../content.js'

let app
export default async (req, context) => {
  app ??= createApp({ store: blobStore(), password: process.env.ADMIN_PASSWORD, content })
  return app(req, context.ip)
}
export const config = { path: '/api/*' }

function blobStore() {
  const s = getStore({ name: 'exam-site', consistency: 'strong' })
  return {
    get: k => s.get(k, { type: 'json' }),
    set: (k, v) => s.setJSON(k, v),
    setNew: async (k, v) => (await s.setJSON(k, v, { onlyIfNew: true })).modified,
    del: k => s.delete(k),
    keys: async p => (await s.list({ prefix: p })).blobs.map(b => b.key)
  }
}
