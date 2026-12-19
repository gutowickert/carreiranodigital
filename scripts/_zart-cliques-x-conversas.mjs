// 19/12: cliques no botão do WhatsApp do site do Zart (site_eventos) x conversas que chegaram com o código #Z... (só leitura)
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const { createClient } = await import('@supabase/supabase-js')
const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY)
const desde = new Date(Date.now() - 6 * 864e5).toISOString()
const { data: ev, error } = await sb.from('site_eventos').select('*').in('codigo_turma', ['zart-trafego', 'zart']).gte('criado_em', desde).order('criado_em', { ascending: false }).limit(5000)
if (error) { console.log('erro', error.message); process.exit() }
const dia = s => new Date(Date.parse(s) - 3 * 3600e3).toISOString().slice(0, 10)
const t = {}; for (const e of ev) { const d = dia(e.criado_em); t[d] ??= {}; t[d][e.evento] = (t[d][e.evento] || 0) + 1 }
console.log(JSON.stringify(t, null, 0))
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const msgs = await db.lista('msgs', { negocio_id: 'fb0da70b-b512-45bc-9429-7016384f48e6', autor: 'cliente' }, { ordem: 'criado_em', desc: true, limite: 800 })
const comCod = new Set(msgs.map(m => (/#(Z[A-Z0-9]{5})/.exec(m.texto || '') || [])[1]).filter(Boolean))
for (const e of ev.filter(e => e.evento === 'clique_whatsapp').slice(0, 40)) console.log(e.criado_em.slice(5, 16), e.ref, comCod.has(e.ref) ? 'CHEGOU' : 'não chegou', e.utm_campaign || '', e.utm_content || '', (e.meta?.onde || ''))
