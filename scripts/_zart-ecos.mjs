// 20/12: mensagens que a equipe mandou pelo celular (ecos) desde 18/12: pra quem foram e se a pessoa existe no sistema (só leitura)
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const NEG = 'fb0da70b-b512-45bc-9429-7016384f48e6'
const evs = (await db.lista('eventos', { negocio_id: NEG, tipo: 'historico_eco' }, { ordem: 'criado_em', desc: true, limite: 300 })).filter(e => Date.parse(e.criado_em) > Date.parse('2026-12-18T03:00Z'))
const cvs = await db.lista('conversas', { negocio_id: NEG }, { limite: 2000 })
const tels = new Set(cvs.map(c => String(c.telefone || '').replace(/\D/g, '')))
console.log('ecos desde 18/12:', evs.length)
const vistos = {}
for (const e of evs) {
  let txt; try { const b = await db.baixa(e.detalhe.caminho); txt = typeof b === 'string' ? b : Buffer.from(await (b.arrayBuffer ? b.arrayBuffer() : b)).toString() } catch (er) { console.log('não li', e.detalhe.caminho, er.message); continue }
  const tos = [...new Set([...txt.matchAll(/"to"\s*:\s*"(\d+)"/g)].map(m => m[1]))]
  for (const t of tos) { const k = t; vistos[k] ??= { n: 0, ultimo: e.criado_em, existe: tels.has(t) || [...tels].some(x => x && (x.endsWith(t.slice(-8)))) }; vistos[k].n++ }
}
for (const [t, v] of Object.entries(vistos)) console.log(t.slice(0, 6) + '****' + t.slice(-2), 'msgs', v.n, '| último', v.ultimo.slice(5, 16), '| no sistema:', v.existe ? 'sim' : 'NÃO')
