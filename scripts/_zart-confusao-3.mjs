// 17/12: histórico da lista da Virada do Zart, só o de 15 números (só leitura)
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const NEG = 'fb0da70b-b512-45bc-9429-7016384f48e6'
const loc = s => new Date(new Date(s).getTime() - 3 * 3600e3).toISOString()
const evs = (await db.lista('eventos', { negocio_id: NEG, tipo: 'boloes_virada' }, { ordem: 'criado_em', desc: true, limite: 60 })).reverse()
for (const e of evs) { const q = (e.detalhe?.itens || []).filter(b => Number(b.numeros_por_jogo) === 15 || Number(b.numeros_por_jogo) === 12); console.log(loc(e.criado_em).slice(5, 16), e.detalhe?.por, '|', String(e.detalhe?.fonte || '').replace(/\s+/g, ' ').slice(0, 120), '||', q.map(b => `${b.numeros_por_jogo}n R$${b.preco_cota} ${b.esgotado ? 'ESG' : 'venda'} ${(b.foto || '').split('/').pop()}`).join(' ; ')) }
// clientes que viram o de 15 em 10-14/12
const msgs = (await db.lista('msgs', { negocio_id: NEG }, { ordem: 'criado_em', desc: true, limite: 3000 })).filter(m => m.autor === 'maia' && loc(m.criado_em) >= '2026-12-10T00' && loc(m.criado_em) < '2026-12-14T15' && /15 n[úu]meros|405/.test(m.texto || ''))
console.log('MSGS DA MAIA PRA CLIENTE COM 15/405 (10-14/12):', msgs.length); for (const m of msgs.slice(0, 6)) console.log(loc(m.criado_em).slice(5, 16), String(m.texto).replace(/\s+/g, ' ').slice(0, 200))
