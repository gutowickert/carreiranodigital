// 20/12 (Guto: "junta tudo numa campanha só"): campanha de teste pausada e a principal sobe de R$ 30 pra R$ 40/dia (ordem na fila,
// a rotina de hora em hora executa e lê de volta na Meta). Total por dia igual.
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { enfileiraOrdem } = await jiti.import(path.join(RAIZ, 'lib/maia/meta.ts'))
const e = await enfileiraOrdem('fb0da70b-b512-45bc-9429-7016384f48e6', { campanha_id: '787f4a62-0716-4bdf-9277-a604ab6f60bf', verba_dia: 40, por: 'Guto', motivo: 'junta tudo numa campanha só (teste pausada)' })
console.log('ordem', e.id, e.detalhe?.estado || '')
