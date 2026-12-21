// 21/12: só leitura — base e recados do Zart
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const NEG = 'fb0da70b-b512-45bc-9429-7016384f48e6'
const base = await db.lista('base', { negocio_id: NEG }, { limite: 2000 })
const et = {}; for (const b of base) for (const e of (b.etiquetas || [])) et[e] = (et[e] || 0) + 1
console.log('base', base.length, 'optout', base.filter(b => b.optout).length, JSON.stringify(et))
const rec = await db.lista('recados', { negocio_id: NEG }, { limite: 50 })
for (const r of rec) console.log(r.id, r.status, r.modelo_status, r.modelo_nome, JSON.stringify(r.etiquetas), r.criado_em, '|', r.titulo, '|', String(r.texto || '').slice(0, 300).replace(/\n/g, ' / '))
const env = await db.lista('recado_envios', { negocio_id: NEG }, { limite: 500 }).catch(e => [])
console.log('envios', env.length)
const n = await db.um('negocios', { id: NEG }); console.log('meta.recado', JSON.stringify(n.meta?.recado), 'wa', JSON.stringify(n.meta?.wa || n.wa || '').slice(0, 200))
