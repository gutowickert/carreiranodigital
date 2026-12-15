// 15/12: prévia do prêmio da vez (não publica nada, não manda nada)
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const P = await jiti.import(path.join(RAIZ, 'lib/maia/premio-da-vez.ts'))
console.log(Object.keys(P).join(','))
for (const n of (await db.lista('negocios')).filter(n => /zart|resolve/i.test(n.nome))) {
  const esc = await P.escolhePremio(n, new Date(), {})
  console.log('\n==', n.nome, '| top:', JSON.stringify((esc.top || []).map(c => [c.nome, c.estimado, c.nota, c.porque])).slice(0, 700))
  console.log('fora:', JSON.stringify(esc.fora || []).slice(0, 1500))
}
