// 11/12: só leitura. Compara as chaves de ligar (meta e status) da Resolve com a outra lotérica. Sem token, sem telefone.
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const negs = await db.lista('negocios', {})
const lim = (o, d = 0) => { if (o === null || typeof o !== 'object') { const s = String(o); return /token|secret|senha/i.test(s) ? '***' : (/^\+?\d{10,}$/.test(s) ? '#num' : s.slice(0, 40)) }
  if (Array.isArray(o)) return `[${o.length}]`; if (d > 1) return '{..}'; const r = {}; for (const [k, v] of Object.entries(o)) r[k] = /token|secret|senha|chave/i.test(k) ? '***' : lim(v, d + 1); return r }
for (const n of negs) { if (!/resolve|zart|aldeota|lot/i.test(n.nome + n.nicho)) continue
  console.log('====', n.id, n.nome, '| status', n.status, '| verba', n.verba_dia)
  for (const k of ['wa','atendimento','stories','manha','captacao','menu','cobranca','feed_dias','sem_aprovacao','capi_site','anuncio','operacao','pauta','ligado','social']) if (n.meta?.[k] !== undefined) console.log(' ', k, JSON.stringify(lim(n.meta[k])))
  console.log('  outras chaves meta:', Object.keys(n.meta || {}).join(','))
  console.log('  colunas:', Object.keys(n).filter(k => !['meta','contexto'].includes(k)).map(k => k + '=' + lim(n[k])).join(' | ')) }
