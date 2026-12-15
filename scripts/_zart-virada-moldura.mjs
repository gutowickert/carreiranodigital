// 15/12: gera (e guarda) as fotos da Virada na moldura da lotérica e baixa pra conferir
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const B = await jiti.import(path.join(RAIZ, 'lib/maia/boloes.ts'))
const S = await jiti.import(path.join(RAIZ, 'lib/maia/stories.ts'))
const neg = await db.um('negocios', { id: 'fb0da70b-b512-45bc-9429-7016384f48e6' })
const v = (await B.boloesVirada(neg)).filter(b => !b.esgotado && b.foto)
const vistos = new Set(); let i = 0
for (const b of v) {
  if (vistos.has(b.foto)) continue; vistos.add(b.foto)
  const c = await S.fotoComMoldura(neg, b.foto, v.filter(x => x.foto === b.foto), { titulo: 'Mega da Virada' })
  console.log(++i, b.numeros_por_jogo, b.preco_cota, b.premio_estimado, '→', c)
  if (c) fs.writeFileSync(path.join(process.argv[2], `virada${i}.jpg`), await db.baixa(c))
}
