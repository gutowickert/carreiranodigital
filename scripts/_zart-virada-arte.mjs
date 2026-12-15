import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const B = await jiti.import(path.join(RAIZ, 'lib/maia/boloes.ts'))
const neg = await db.um('negocios', { id: 'fb0da70b-b512-45bc-9429-7016384f48e6' })
const semAc = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
const descArte = (desc) => /\barte\b|divulga/.test(desc) && (!/recibo|bilhete|comprovante de aposta/.test(desc) || /arte (de anuncio|da |do |pronta)|pronta para anuncio|whatsapp|18\+/.test(desc))
for (const b of (await B.boloesVirada(neg)).filter(b => !b.esgotado && b.foto)) {
  const md = await db.um('midias', { path: b.foto }).catch(() => null)
  console.log(b.numeros_por_jogo, b.preco_cota, descArte(semAc(String(md?.descricao || ''))) ? 'ARTE' : 'bilhete', '|', String(md?.descricao || '').slice(0, 70))
}
