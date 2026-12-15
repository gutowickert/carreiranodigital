// 15/12: baixa os 2 vídeos campeões do Zart pra pasta do cliente
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const DEST = 'C:/Users/carre/Desktop/Clientes/Loterica do Zart/Videos campeoes 15-12'
fs.mkdirSync(DEST, { recursive: true })
for (const [nome, cam] of [['1 - Equipe - Mega da Virada R$ 1 bilhao.mp4', 'fb0da70b-b512-45bc-9429-7016384f48e6/pecas/0518c674-f91b-4fec-8a9d-9bc2f8dd941f-1796247387012.mp4'], ['2 - Rodrigo - bolao pelo WhatsApp.mp4', 'fb0da70b-b512-45bc-9429-7016384f48e6/pecas/61801902-6840-49b7-87ee-308771820502-1796126663145.mp4']]) {
  const b = await db.baixa(cam); fs.writeFileSync(path.join(DEST, nome), b); console.log(nome, (b.length / 1e6).toFixed(1), 'MB')
}
