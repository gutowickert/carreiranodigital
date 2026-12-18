// 17/12 noite: avisos de campanha do Zart de hoje (só leitura)
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const NEG = 'fb0da70b-b512-45bc-9429-7016384f48e6'
const loc = s => new Date(new Date(s).getTime() - 3 * 3600e3).toISOString()
const evs = (await db.lista('eventos', { negocio_id: NEG }, { ordem: 'criado_em', desc: true, limite: 400 })).filter(e => loc(e.criado_em) >= '2026-12-17T12')
for (const e of evs.reverse()) if (!/^(msg|boloes|story|fila_dono|modelo_dono)/.test(e.tipo)) console.log(loc(e.criado_em).slice(11, 16), e.tipo, JSON.stringify(e.detalhe || {}).replace(/\d{11,}/g, '#').slice(0, 260))
const cs = await db.lista('campanhas', { negocio_id: NEG }).catch(() => [])
for (const c of cs) console.log('CAMP', c.id.slice(0, 8), c.status, c.meta_id || c.meta_campanha_id || '', (c.nome || '').slice(0, 60))
