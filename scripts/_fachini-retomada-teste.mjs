// 12/12: o texto das retomadas da Fachini (ramo advocacia) pros contatos simulados. Só gera o texto, nada é enviado.
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const { textoRetomada } = await jiti.import(path.join(RAIZ, 'lib/maia/atendente.ts'))
const ID = 'eb79ba81-e811-49be-b68d-7e4ec3518b56'
const neg = await db.um('negocios', { id: ID })
for (const [tel, rot] of [['5500000200105', 'parou no meio (cuidadora)'], ['5500000200109', 'parou na oferta (quanto recebe)'], ['5500000200112', 'parou nos dados (certo)']]) {
  const lead = await db.um('leads', { negocio_id: ID, telefone: tel })
  if (!lead) { console.log('sem lead', tel); continue }
  for (const n of [1, 3]) console.log(`\n[${rot} · retomada ${n}${n === 3 ? ' (despedida)' : ''}]\n${await textoRetomada(neg, lead, n)}`)
}
