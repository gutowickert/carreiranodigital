// 20/12 (Guto: "não bate mais lead no sistema"): conversas novas por negócio desde 17/12, erros recentes e a conversa do código ZR6UVQ (só leitura)
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const NEG = 'fb0da70b-b512-45bc-9429-7016384f48e6'
const negs = await db.lista('negocios')
const nome = id => (negs.find(n => n.id === id)?.nome || id).slice(0, 22)
const cvs = await db.lista('conversas', {}, { ordem: 'criado_em', desc: true, limite: 400 })
const dia = s => new Date(Date.parse(s) - 3 * 3600e3).toISOString().slice(5, 10)
const t = {}; for (const c of cvs.filter(c => c.canal !== 'dono' && Date.parse(c.criado_em) > Date.parse('2026-12-17T03:00Z'))) { const k = nome(c.negocio_id); t[k] ??= {}; t[k][dia(c.criado_em)] = (t[k][dia(c.criado_em)] || 0) + 1 }
console.log('conversas novas por negócio:'); for (const k in t) console.log('  ', k.padEnd(22), JSON.stringify(t[k]))
const ult = cvs.filter(c => c.negocio_id === NEG).slice(0, 5); console.log('últimas conversas do Zart:'); for (const c of ult) console.log('  ', c.criado_em, c.canal, c.nome, c.telefone || c.wa_id || '')
const m = (await db.lista('msgs', { negocio_id: NEG, autor: 'cliente' }, { ordem: 'criado_em', desc: true, limite: 300 })).filter(m => /ZR6UVQ|ZTQYX2|ZLVDNL|ZVUL98/.test(m.texto || ''))
for (const x of m) { const c = cvs.find(c => c.id === x.conversa_id) || await db.um('conversas', { id: x.conversa_id }); console.log('código', x.criado_em, (x.texto || '').slice(-8), '| conversa criada', c?.criado_em, c?.nome) }
const evs = await db.lista('eventos', {}, { ordem: 'criado_em', desc: true, limite: 2000 })
const erros = evs.filter(e => /erro|falha|webhook/i.test(e.tipo) && Date.parse(e.criado_em) > Date.now() - 3 * 864e5)
const pt = {}; for (const e of erros) { const k = e.tipo + ' · ' + nome(e.negocio_id); pt[k] = (pt[k] || 0) + 1 }
console.log('erros 3 dias:', JSON.stringify(pt, null, 1))
for (const e of erros.filter(e => !e.negocio_id || e.negocio_id === NEG).slice(0, 10)) console.log('  ', e.criado_em.slice(5, 16), e.tipo, JSON.stringify(e.detalhe).slice(0, 200))
