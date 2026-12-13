// 12/12: apaga SÓ as conversas simuladas (55000… / simulada) de UM negócio, com backup antes. Uso: npx tsx scripts/_maia-limpa-simulados.mjs <backup.json> --apaga <negocio_id>
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const ID = process.argv[4] || 'd4ab1027-452e-4bee-bc39-15d0beebd032'
const [arq, flag] = process.argv.slice(2)
const sim = x => x.simulada || /^55000/.test(String(x.telefone || ''))
const convs = (await db.lista('conversas', { negocio_id: ID })).filter(sim)
const leads = (await db.lista('leads', { negocio_id: ID })).filter(l => /^55000/.test(String(l.telefone || '')))
const copia = { _obs: 'Testes simulados (ramo advocacia, 12/12), telefones 55000…, nada saiu pro WhatsApp. Apagados do painel depois do teste.', conversas: convs, msgs: [], leads, lead_eventos: [], eventos: [] }
for (const c of convs) copia.msgs.push(...await db.lista('msgs', { conversa_id: c.id }, { ordem: 'criado_em' }))
for (const l of leads) copia.lead_eventos.push(...await db.lista('lead_eventos', { lead_id: l.id }))
const ids = new Set([...convs.map(c => c.id), ...leads.map(l => l.id)])
const evs = await db.lista('eventos', { negocio_id: ID }, { ordem: 'criado_em', desc: true, limite: 500 })
copia.eventos = evs.filter(e => { const s = JSON.stringify(e.detalhe || {}); return [...ids].some(i => s.includes(i)) || /55000/.test(s) })
fs.writeFileSync(arq, JSON.stringify(copia, null, 1))
console.log('copiado', convs.length, 'conversas', copia.msgs.length, 'msgs', leads.length, 'leads', copia.lead_eventos.length, 'lead_eventos', copia.eventos.length, 'eventos')
if (flag !== '--apaga') process.exit(0)
for (const c of convs) await db.apaga('msgs', { conversa_id: c.id })
for (const l of leads) await db.apaga('lead_eventos', { lead_id: l.id })
for (const e of copia.eventos) await db.apaga('eventos', { id: e.id })
for (const c of convs) await db.apaga('conversas', { id: c.id })
for (const l of leads) await db.apaga('leads', { id: l.id })
const sobra = (await db.lista('conversas', { negocio_id: ID })).length, sl = (await db.lista('leads', { negocio_id: ID })).length
console.log('apagado. ficaram conversas', sobra, 'leads', sl)
