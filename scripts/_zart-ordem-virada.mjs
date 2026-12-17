// 17/12: ordem dos bolões da Virada pedida pelo Zart (meta.boloes.ordem_virada) e confere a ordem das fotos
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const NEG = 'fb0da70b-b512-45bc-9429-7016384f48e6'
const neg = await db.um('negocios', { id: NEG })
if (process.argv[2] === 'grava') {
  const meta = { ...(neg.meta || {}), boloes: { ...(neg.meta?.boloes || {}), ordem_virada: [{ numeros: 8, preco: 40 }, { numeros: 12, preco: 1600 }, { numeros: 15, preco: 405.4 }] } }
  await db.atualiza('negocios', { id: NEG }, { meta }); neg.meta = meta
  await db.insere('eventos', { negocio_id: NEG, tipo: 'config_alterada', detalhe: { por: 'equipe', campo: 'meta.boloes.ordem_virada', valor: meta.boloes.ordem_virada, pedido: 'Zart 17/12' } }).catch(e => console.log('evento x', e.message))
}
console.log('regra:', JSON.stringify(neg.meta?.boloes))
const b = await jiti.import(path.join(RAIZ, 'lib/maia/boloes.ts'))
const v = (await b.boloesVirada(neg)).filter(x => !x.esgotado && x.foto)
const regra = neg.meta?.boloes?.ordem_virada || []
const pos = x => { const i = regra.findIndex(r => (!r.numeros || r.numeros === x.numeros_por_jogo) && (!r.preco || Math.abs(x.preco_cota - r.preco) <= Math.max(2, r.preco * 0.03))); return i < 0 ? 1e3 : i }
const vistos = new Set(); for (const x of v.sort((a, c) => pos(a) - pos(c) || a.preco_cota - c.preco_cota)) { const k = x.numeros_por_jogo + '-' + x.preco_cota; if (vistos.has(k)) continue; vistos.add(k); console.log(pos(x) < 1e3 ? 'REGRA ' + (pos(x) + 1) : 'resto  ', x.numeros_por_jogo + " núm", 'R$ ' + x.preco_cota) }
console.log('faltam à venda:', regra.filter(r => !v.some(x => pos(x) === regra.indexOf(r))).map(r => r.numeros + ' núm R$ ' + r.preco).join('; ') || 'nenhum')
