// 17/12: baixa as fotos dos bolões de 15 números da Virada do Zart pra comparar com o bilhete novo (só leitura)
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const NEG = 'fb0da70b-b512-45bc-9429-7016384f48e6', SAI = process.argv[2]
const evs = await db.lista('eventos', { negocio_id: NEG, tipo: 'boloes_virada' }, { ordem: 'criado_em', desc: true, limite: 60 })
const fotos = new Map()
for (const e of evs) for (const b of e.detalhe?.itens || []) if (Number(b.numeros_por_jogo) === 15 && b.foto) fotos.set(b.foto, b)
for (const [f, b] of fotos) { const buf = await db.baixa(f); const nome = path.basename(f); fs.writeFileSync(path.join(SAI, nome), buf); console.log(nome, b.hash || '', JSON.stringify({ ...b, foto: undefined }).slice(0, 200)) }
console.log('ATUAL', JSON.stringify(evs[0].detalhe.itens.map(b => ({ n: b.numeros_por_jogo, p: b.preco_cota, e: b.esgotado, f: (b.foto || '').split('/').pop() }))))
