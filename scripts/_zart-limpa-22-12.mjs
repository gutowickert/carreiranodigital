// 22/12: apaga SÓ os 5 contatos simulados deste teste (55000002222xx), com cópia antes
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const ID = 'fb0da70b-b512-45bc-9429-7016384f48e6', meu = x => /^55000002222\d\d$/.test(String(x.telefone || ''))
const cs = (await db.lista('conversas', { negocio_id: ID }, { limite: 1000 })).filter(meu), ls = (await db.lista('leads', { negocio_id: ID }, { ordem: 'criado_em', desc: true, limite: 200 })).filter(meu)
const ids = [...cs, ...ls].map(x => x.id)
const evs = (await db.lista('eventos', { negocio_id: ID }, { ordem: 'criado_em', desc: true, limite: 300 })).filter(e => { const s = JSON.stringify(e.detalhe || {}); return ids.some(i => s.includes(i)) })
const msgs = [], le = []; for (const c of cs) msgs.push(...await db.lista('msgs', { conversa_id: c.id })); for (const l of ls) le.push(...await db.lista('lead_eventos', { lead_id: l.id }))
fs.writeFileSync('C:/Users/carre/Desktop/Clientes/Loterica do Zart/Ordem boloes 22-12/testes-simulados.json', JSON.stringify({ cs, ls, msgs, le, evs }, null, 1))
for (const c of cs) await db.apaga('msgs', { conversa_id: c.id })
for (const l of ls) await db.apaga('lead_eventos', { lead_id: l.id })
for (const e of evs) await db.apaga('eventos', { id: e.id })
for (const c of cs) await db.apaga('conversas', { id: c.id })
for (const l of ls) await db.apaga('leads', { id: l.id })
console.log('apagados', cs.length, 'conversas', ls.length, 'contatos', msgs.length, 'mensagens'); console.log('sobraram meus:', (await db.lista('conversas', { negocio_id: ID }, { limite: 1000 })).filter(meu).length)
