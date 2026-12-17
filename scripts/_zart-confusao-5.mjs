// 17/12: conversa da Bruna Becker (final 9064) em 15/12, pra ver os 5 min (só leitura)
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const NEG = 'fb0da70b-b512-45bc-9429-7016384f48e6'
const loc = s => new Date(new Date(s).getTime() - 3 * 3600e3).toISOString()
const cvs = (await db.lista('conversas', { negocio_id: NEG, canal: 'cliente' }, { ordem: 'criado_em', desc: true, limite: 400 })).filter(c => String(c.telefone || '').endsWith('9064') || String(c.telefone || '').endsWith('6712'))
for (const c of cvs) { console.log('CV', c.id.slice(0, 8), c.nome, c.modo); const ms = await db.lista('msgs', { conversa_id: c.id }, { ordem: 'criado_em' }); for (const m of ms.filter(m => loc(m.criado_em) >= '2026-12-15T08')) console.log(' ', loc(m.criado_em).slice(5, 19), m.autor, m.tipo, '|', String(m.texto || '').replace(/\s+/g, ' ').slice(0, 140)) }
const ev = (await db.lista('eventos', { negocio_id: NEG }, { ordem: 'criado_em', desc: true, limite: 1500 })).filter(e => /modo_humano|conversa_devolvida/.test(e.tipo) && loc(e.criado_em) >= '2026-12-15T09' && loc(e.criado_em) < '2026-12-15T18')
for (const e of ev.reverse()) console.log('EV', loc(e.criado_em).slice(5, 19), e.tipo, JSON.stringify(e.detalhe).slice(0, 160))
