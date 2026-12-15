import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const ev = await db.lista('eventos', { negocio_id: 'fb0da70b-b512-45bc-9429-7016384f48e6', tipo: 'boloes_do_dia' }, { ordem: 'criado_em', desc: true, limite: 30 })
for (const e of ev.reverse()) console.log(new Date(Date.parse(e.criado_em) - 3 * 3600e3).toISOString().slice(0, 16), JSON.stringify(e.detalhe?.jogos || e.detalhe?.resumo || '').slice(0, 120))
