// 22/12: só leitura: ordem dos bolões da Virada no cadastro da Zart
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const n = await db.um('negocios', { id: 'fb0da70b-b512-45bc-9429-7016384f48e6' })
const anda = (o, p) => { if (o == null) return; if (typeof o !== 'object') { if (/ordem|primeir|op[cç][oõ]es|todas as|6 bol|3\.?139/i.test(p + ' ' + o)) console.log(p, '=>', String(o).slice(0, 700)); return } for (const k in o) anda(o[k], p + '.' + k) }
anda(n, '')
