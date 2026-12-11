// 11/12: prepara (e confere) a versão sem o código/QR das fotos da Virada da Resolve, a mesma que vai pro cliente
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const B = await jiti.import(path.join(RAIZ, 'lib/maia/boloes.ts')); const S = await jiti.import(path.join(RAIZ, 'lib/maia/stories.ts'))
const neg = await db.um('negocios', { id: 'd4ab1027-452e-4bee-bc39-15d0beebd032' })
const out = process.argv[2]
for (const b of await B.boloesVirada(neg)) { const c = await S.fotoSemCodigo(neg, b.foto).catch(e => 'ERRO ' + e.message); console.log(B.nomeCurto(b), '→', c)
  if (out && c && !String(c).startsWith('ERRO')) fs.writeFileSync(path.join(out, 'limpa-' + String(b.preco_cota) + '.jpg'), await db.baixa(c)) }
