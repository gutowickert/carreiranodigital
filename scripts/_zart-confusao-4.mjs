// 17/12: números da equipe do Zart e modelos mandados (só leitura)
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const { foneDono } = await jiti.import(path.join(RAIZ, 'lib/maia/canal.ts'))
const NEG = 'fb0da70b-b512-45bc-9429-7016384f48e6'
const loc = s => new Date(new Date(s).getTime() - 3 * 3600e3).toISOString()
const n = await db.um('negocios', { id: NEG })
console.log('dono', n.dono_whatsapp, '->', foneDono(n.dono_whatsapp || ''), '| equipe', JSON.stringify(n.equipe_whatsapp), '->', (n.equipe_whatsapp || []).map(t => foneDono(String(t))))
const md = (await db.lista('eventos', { negocio_id: NEG, tipo: 'modelo_dono' }, { ordem: 'criado_em', desc: true, limite: 20 }))
for (const e of md) console.log('MODELO', loc(e.criado_em).slice(5, 16), e.detalhe?.conversa_id?.slice(0, 8), e.detalhe?.modelo, e.detalhe?.ok, e.detalhe?.erro || '')
const cf = (await db.lista('eventos', { negocio_id: NEG }, { ordem: 'criado_em', desc: true, limite: 600 })).filter(e => /config|equipe/.test(e.tipo) && loc(e.criado_em) >= '2026-12-15')
for (const e of cf) console.log('CFG', loc(e.criado_em).slice(5, 16), e.tipo, JSON.stringify(e.detalhe).slice(0, 200))
