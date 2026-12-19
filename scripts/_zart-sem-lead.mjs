// 19/12 (Guto: "não bate lead há 2 dias, confere tudo"): conversas, mensagens e leads do Zart por dia (só leitura)
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const NEG = 'fb0da70b-b512-45bc-9429-7016384f48e6'
const dia = s => new Date(Date.parse(s) - 3 * 3600e3).toISOString().slice(0, 10)
const conta = (arr, campo) => { const r = {}; for (const x of arr) { const d = dia(x[campo]); r[d] = (r[d] || 0) + 1 } return Object.entries(r).sort().slice(-10) }
const cvs = await db.lista('conversas', { negocio_id: NEG }, { ordem: 'criado_em', desc: true, limite: 300 })
console.log('conversas novas (cliente) por dia:', JSON.stringify(conta(cvs.filter(c => c.canal !== 'dono'), 'criado_em')))
const leads = await db.lista('leads', { negocio_id: NEG }, { ordem: 'criado_em', desc: true, limite: 300 })
console.log('leads por dia:', JSON.stringify(conta(leads, 'criado_em')))
const ids = new Set(cvs.filter(c => c.canal !== 'dono').map(c => c.id))
const msgs = await db.lista('msgs', { negocio_id: NEG }, { ordem: 'criado_em', desc: true, limite: 1500 }).catch(e => (console.log('msgs sem negocio_id', e.message), []))
const cli = msgs.filter(m => m.autor === 'cliente')
console.log('msgs de cliente por dia:', JSON.stringify(conta(cli, 'criado_em')))
console.log('msgs da maia por dia:', JSON.stringify(conta(msgs.filter(m => m.autor === 'maia'), 'criado_em')))
console.log('última msg de cliente:', cli[0]?.criado_em, (cli[0]?.texto || '').slice(0, 80))
for (const m of cli.slice(0, 12)) console.log('  ', m.criado_em.slice(5, 16), (m.texto || '[' + (m.tipo || 'mídia') + ']').slice(0, 70))
const neg = await db.um('negocios', { id: NEG })
console.log('negócio:', neg.status, '| whatsapp:', neg.whatsapp || neg.contexto?.whatsapp, '| phone_id:', neg.wa_phone_id || neg.meta?.wa_phone_id || '?', '| site:', neg.site || neg.contexto?.site || neg.meta?.site)
const evs = await db.lista('eventos', { negocio_id: NEG }, { ordem: 'criado_em', desc: true, limite: 60 })
console.log('eventos recentes:'); for (const e of evs.slice(0, 25)) console.log('  ', e.criado_em.slice(5, 16), e.tipo, JSON.stringify(e.detalhe || {}).slice(0, 90))
