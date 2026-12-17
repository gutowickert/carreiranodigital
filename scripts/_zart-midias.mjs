// 17/12: o que tem no banco de mídias do Zart (só leitura)
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const NEG = 'fb0da70b-b512-45bc-9429-7016384f48e6'
const ms = await db.lista('midias', { negocio_id: NEG }, { ordem: 'criado_em', desc: true, limite: 500 })
console.log('CHAVES', Object.keys(ms[0] || {}).join(','))
const c = {}; for (const m of ms) { const k = `${m.tipo}|${m.origem || m.fonte || ''}|${m.status || ''}|${m.uso || ''}`; c[k] = (c[k] || 0) + 1 }
console.log(ms.length, JSON.stringify(c, null, 1))
for (const m of ms.slice(0, 8)) console.log(JSON.stringify({ ...m, analise: undefined, descricao: String(m.descricao || '').slice(0, 80) }).slice(0, 400))
