// 15/12: manda UM cartão de Pix de teste (R$ 1,00) pelo WhatsApp do Zart pra um telefone que escreveu pro número da lotérica nas últimas 24 h
// uso: node scripts/_teste-pix-cartao.mjs 5551XXXXXXXXX
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const W = await jiti.import(path.join(RAIZ, 'lib/maia/wa-negocio.ts'))
const P = await jiti.import(path.join(RAIZ, 'lib/maia/pix.ts'))
const para = process.argv[2]; if (!para) { console.log('falta o telefone'); process.exit(1) }
const neg = await db.um('negocios', { id: 'fb0da70b-b512-45bc-9429-7016384f48e6' })
const w = W.waDoNegocio(neg)
const c = P.cartaoPix(P.PAGINAS_PIX.zart, 1, 'Teste do Pix (R$ 1)')
console.log(await W.enviaPixNeg(w, para, c))
