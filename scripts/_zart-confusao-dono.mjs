// 17/12: conversa da Maia com a equipe do Zart (14-17/12), pra ver as confusões (só leitura)
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const NEG = 'fb0da70b-b512-45bc-9429-7016384f48e6'
const loc = s => new Date(new Date(s).getTime() - 3 * 3600e3).toISOString()
const cvs = await db.lista('conversas', { negocio_id: NEG }, { ordem: 'criado_em', desc: true, limite: 400 })
const naoCli = cvs.filter(c => c.canal !== 'cliente')
for (const c of naoCli) console.log('CONVERSA', c.id, c.canal, c.nome, c.telefone || c.wa_id || '')
const ids = new Set(naoCli.map(c => c.id))
const msgs = (await db.lista('msgs', { negocio_id: NEG }, { ordem: 'criado_em', desc: true, limite: 1500 })).filter(m => ids.has(m.conversa_id) && loc(m.criado_em) >= (process.argv[2] || '2026-12-14T11'))
for (const m of msgs.reverse()) console.log(loc(m.criado_em).slice(5, 16), (naoCli.find(c => c.id === m.conversa_id)?.nome || '').slice(0, 12), m.autor, m.tipo, m.status || '', '|', String(m.texto || '').replace(/\s+/g, ' ').slice(0, 700))
