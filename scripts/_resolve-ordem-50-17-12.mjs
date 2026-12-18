import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const NEG = 'd4ab1027-452e-4bee-bc39-15d0beebd032'
const neg = await db.um('negocios', { id: NEG })
const b = neg.meta.boloes
const novo = { ...b, ordem_virada_antes: b.ordem_virada,
  ordem_virada: [{ numeros: 8, preco: 50.01 }, { numeros: 12, preco: 249.47 }, { numeros: 15, preco: 405.4 }, { numeros: 11, preco: 187.1 }, { numeros: 16, preco: 648.64 }],
  barato_so_se_pedir: 30, barato_por: 'Guto 17/12: só vendia o de R$ 17; começa pelo de R$ 50, os de 17 e 25 só se pedir mais barato' }
await db.atualiza('negocios', { id: NEG }, { meta: { ...neg.meta, boloes: novo } })
console.log('gravado:', JSON.stringify(novo.ordem_virada), 'piso', novo.barato_so_se_pedir)
