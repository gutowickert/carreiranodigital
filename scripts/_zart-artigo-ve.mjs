// 21/12: só leitura — de onde vem "do lotérica do Zart"
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const NEG = 'fb0da70b-b512-45bc-9429-7016384f48e6'
const n = await db.um('negocios', { id: NEG })
console.log('nome:', JSON.stringify(n.nome), 'artigo:', n.meta?.artigo)
const txt = JSON.stringify(n)
for (const m of txt.matchAll(/.{0,80}\b[dn]?o [Ll]ot[eé]rica.{0,40}/g)) console.log('CADASTRO>', m[0])
const ms = await db.lista('msgs', { negocio_id: NEG }, { limite: 1500 }).catch(e => (console.log('erro', e.message), []))
const ruins = ms.filter(m => /\b[dn]o lot[eé]rica/i.test(m.texto || ''))
console.log('mensagens lidas', ms.length, 'com do/no lotérica', ruins.length)
for (const m of ruins.slice(0, 8)) console.log(m.criado_em, m.autor, String(m.texto).slice(0, 160).replace(/\n/g, ' / '))
const ass = ms.filter(m => /assistente/i.test(m.texto || '')).sort((a, b) => String(b.criado_em).localeCompare(String(a.criado_em)))
console.log('com "assistente":', ass.length, 'datas das msgs', ms.map(m=>m.criado_em).sort()[0], '→', ms.map(m=>m.criado_em).sort().at(-1))
for (const m of ass.slice(0, 6)) console.log(m.criado_em, m.autor, String(m.texto).slice(0, 200).replace(/\n/g, ' / '))
const hoje = ms.filter(m => String(m.criado_em) >= '2026-12-21T12:00').sort((a,b)=>String(a.criado_em).localeCompare(String(b.criado_em)))
console.log('HOJE', hoje.length)
for (const m of hoje.filter(m=>m.autor!=='cliente').slice(-25)) console.log(m.criado_em.slice(11,16), m.autor, String(m.texto).slice(0, 140).replace(/\n/g, ' / '))
