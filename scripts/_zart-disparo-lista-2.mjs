// 17/12: motivos de perda, resumo dos que conversaram e recados já feitos no Zart (só leitura)
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const NEG = 'fb0da70b-b512-45bc-9429-7016384f48e6'
const leads = await db.lista('leads', { negocio_id: NEG }, { limite: 2000 })
for (const l of leads.filter(l => l.etapa === 'perdido')) console.log('PERDIDO', (l.nome || '').slice(0, 18).padEnd(18), '|', String(l.motivo_perda || '').slice(0, 90))
for (const l of leads.filter(l => ['conversando', 'interessado', 'proposta'].includes(l.etapa))) console.log('CONV', l.etapa.slice(0, 5), (l.nome || '').slice(0, 16).padEnd(16), '|', String(l.produto || '').slice(0, 30), '|', String(l.resumo || '').replace(/\s+/g, ' ').slice(0, 110))
const recs = await db.lista('recados', { negocio_id: NEG }).catch(e => { console.log('recados?', e.message); return [] })
for (const r of recs) console.log('RECADO', r.criado_em?.slice(0, 10), r.status, (r.titulo || '').slice(0, 50), JSON.stringify(r.etiquetas || []), String(r.texto || '').slice(0, 120))
