// 17/12: quais mídias do Zart o sistema ainda usa (bolões à venda, peças/anúncios) (só leitura)
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const NEG = 'fb0da70b-b512-45bc-9429-7016384f48e6'
const ms = await db.lista('midias', { negocio_id: NEG }, { ordem: 'criado_em', desc: true, limite: 500 })
const v = (await db.lista('eventos', { negocio_id: NEG, tipo: 'boloes_virada' }, { ordem: 'criado_em', desc: true, limite: 1 }))[0].detalhe.itens
const d = (await db.lista('eventos', { negocio_id: NEG, tipo: 'boloes_do_dia' }, { ordem: 'criado_em', desc: true, limite: 1 }))[0]?.detalhe?.itens || []
const usadosBolao = new Set([...v, ...d].map(b => b.foto).filter(Boolean))
const pecas = await db.lista('pecas', { negocio_id: NEG }, { limite: 500 })
const txtPecas = JSON.stringify(pecas)
const cat = { bolao_em_uso: 0, recibo: 0, em_peca: 0, outra: 0 }
const outras = []
for (const m of ms) {
  const base = path.basename(m.path)
  if (usadosBolao.has(m.path) || [...usadosBolao].some(f => f.endsWith(base))) cat.bolao_em_uso++
  else if (txtPecas.includes(base) || txtPecas.includes(m.id)) { cat.em_peca++; outras.push('PECA ' + base + ' ' + String(m.descricao).slice(0, 70)) }
  else if (/recibo|bilhete|comprovante|bol[aã]o|cota/i.test(m.descricao || '')) cat.recibo++
  else { cat.outra++; outras.push('OUTRA ' + base + ' ' + String(m.descricao).slice(0, 90)) }
}
console.log(JSON.stringify(cat)); console.log('fotos dos bolões em uso:', [...usadosBolao].length, [...usadosBolao].slice(0, 3))
console.log(outras.join('\n'))
console.log('PECAS', pecas.length, 'status', JSON.stringify(pecas.reduce((a, p) => (a[p.status] = (a[p.status] || 0) + 1, a), {})))
