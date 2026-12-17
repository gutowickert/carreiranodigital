// 17/12: dados por trás das confusões (só leitura)
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const NEG = 'fb0da70b-b512-45bc-9429-7016384f48e6'
const loc = s => new Date(new Date(s).getTime() - 3 * 3600e3).toISOString()
const bs = await db.lista('boloes', { negocio_id: NEG }, { ordem: 'criado_em', desc: true, limite: 200 })
console.log('CHAVES BOLAO', Object.keys(bs[0] || {}).join(','))
for (const b of bs.filter(b => /virada/i.test(b.jogo || ''))) console.log('BOLAO', loc(b.criado_em).slice(5, 16), b.id.slice(0, 8), b.jogo, b.numeros_por_jogo, 'x', b.jogos, 'R$', b.preco_cota, 'esg', b.esgotado, 'atualiz', b.atualizado_em ? loc(b.atualizado_em).slice(5, 16) : '', (b.foto || '').split('/').pop())
const evs = (await db.lista('eventos', { negocio_id: NEG }, { ordem: 'criado_em', desc: true, limite: 1500 })).filter(e => loc(e.criado_em) >= '2026-12-14T13')
for (const e of evs.reverse().filter(e => /bolao|esgot|venda|escal|equipe|devolv|atendente|template|fila/i.test(e.tipo + JSON.stringify(e.detalhe || {})))) console.log('EV', loc(e.criado_em).slice(5, 16), e.tipo, JSON.stringify(e.detalhe || {}).replace(/\d{11,}/g, '#').slice(0, 260))
try { const vs = (await db.lista('vendas', { negocio_id: NEG }, { ordem: 'criado_em', desc: true, limite: 30 })).filter(v => loc(v.criado_em) >= '2026-12-16T12'); for (const v of vs) console.log('VENDA', loc(v.criado_em).slice(5, 16), JSON.stringify(v).replace(/\d{11,}/g, '#').slice(0, 300)) } catch (e) { console.log('vendas?', e.message) }
