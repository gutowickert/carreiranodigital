// 15/12: o que o prêmio da vez fez desde 06/12 (Zart e Resolve), só leitura
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const br = t => new Date(Date.parse(t) - 3 * 3600e3).toISOString().slice(0, 16).replace('T', ' ')
const negs = Object.fromEntries((await db.lista('negocios')).map(n => [n.id, n.nome]))
const ev = (await db.lista('eventos', {}, { ordem: 'criado_em', desc: true, limite: 6000 })).filter(e => /^premio/.test(e.tipo) && e.criado_em >= '2026-12-06').reverse()
for (const e of ev) { const d = e.detalhe || {}; console.log(br(e.criado_em), (negs[e.negocio_id] || '').slice(0, 18), e.tipo, d.status || '', d.jogo || '', d.estimado || '', d.erro ? 'ERRO ' + d.erro.slice(0, 160) : '', d.aviso_guto ? 'aviso ' + JSON.stringify(d.aviso_guto) : '', (d.historico || []).map(h => br(h.em).slice(5) + ' ' + h.o).join(' | ').slice(0, 300)) }
console.log(ev.length, 'eventos')
const neg = (await db.lista('negocios')).find(n => /zart/i.test(n.nome)); console.log('cfg zart', JSON.stringify(neg.meta?.premio_da_vez || {}).slice(0, 600))
