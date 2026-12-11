// 11/12: só leitura. A lista da Virada da Resolve (bolões, preço, foto).
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const B = await jiti.import(path.join(RAIZ, 'lib/maia/boloes.ts'))
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const neg = await db.um('negocios', { id: 'd4ab1027-452e-4bee-bc39-15d0beebd032' })
for (const b of await B.boloesVirada(neg)) console.log(B.nomeCurto(b), '| cotas', b.cotas, '| esgotado', !!b.esgotado, '| foto', b.foto || '-')
