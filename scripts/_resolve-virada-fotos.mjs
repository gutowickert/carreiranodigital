// 11/12 (Guto: "eu te passei os da Virada aqui"): sobe as fotos dos recibos de 10/12 (Boloes Virada 10-12) dos bolões da Virada
// que estavam sem foto e grava cada uma no seu bolão (novo evento boloes_virada com a mesma lista + foto). O de R$ 17 e o de 25,19 já têm.
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const B = await jiti.import(path.join(RAIZ, 'lib/maia/boloes.ts'))
const ID = 'd4ab1027-452e-4bee-bc39-15d0beebd032'
const PASTA = 'C:/Users/carre/Desktop/Clientes/Loterica Resolve/Boloes Virada 10-12/'
const MAPA = { 50.01: 'WhatsApp Image 2026-12-10 at 14.34.38.jpeg', 187.1: 'WhatsApp Image 2026-12-10 at 15.06.26 (1).jpeg', 249.47: 'WhatsApp Image 2026-12-10 at 15.06.26.jpeg', 405.4: 'WhatsApp Image 2026-12-10 at 15.06.25 (1).jpeg', 648.64: 'WhatsApp Image 2026-12-10 at 15.06.25.jpeg' }
const neg = await db.um('negocios', { id: ID }); if (neg.nome !== 'Lotérica Resolve') throw new Error('negócio errado')
const itens = await B.boloesVirada(neg)
let n = 0
for (const b of itens) {
  const arq = MAPA[Number(b.preco_cota)]
  if (b.foto || !arq) continue
  const buf = fs.readFileSync(PASTA + arq)
  const caminho = `${ID}/midias/virada-${String(b.preco_cota).replace('.', '-')}-${crypto.randomBytes(3).toString('hex')}.jpg`
  await db.sobe(caminho, buf, 'image/jpeg')
  b.foto = caminho; b.hash = crypto.createHash('md5').update(buf.toString('base64')).digest('hex'); n++
  console.log('foto', B.nomeCurto(b), '→', caminho)
}
if (n) await db.evento('boloes_virada', ID, { itens, fonte: 'fotos dos recibos de 10/12 (Guto, pelo Claude)', por: 'Claude 11/12' })
for (const b of await B.boloesVirada(neg)) console.log(B.nomeCurto(b), '| foto', b.foto ? 'sim' : 'NÃO')
