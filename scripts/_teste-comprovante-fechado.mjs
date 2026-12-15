// 15/12: o texto do comprovante com a lotérica fechada, em vários horários (não manda nada)
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const B = await jiti.import(path.join(RAIZ, 'lib/maia/boloes.ts'))
for (const n of (await db.lista('negocios')).filter(n => /zart|resolve/i.test(n.nome)))
  for (const [nome, t] of [['sáb 13h', '2026-12-12T16:00:00Z'], ['sáb 20h', '2026-12-12T23:00:00Z'], ['dom 15h', '2026-12-13T18:00:00Z'], ['seg 7h', '2026-12-14T10:00:00Z'], ['ter 19h', '2026-12-15T22:00:00Z'], ['ter 10h', '2026-12-15T13:00:00Z']])
    console.log(n.nome.padEnd(18), nome.padEnd(8), B.lotericaAberta(n, new Date(t)) ? 'ABERTA (resposta normal da IA)' : B.textoComprovanteFechado(n, { nome: 'Edson Silva' }, new Date(t)))
