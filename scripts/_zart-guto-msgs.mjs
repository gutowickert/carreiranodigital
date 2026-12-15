import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
for (const m of await db.lista('msgs', { conversa_id: 'c93d56ad-0ecb-4446-b7c7-162323fb2068' }, { ordem: 'criado_em' })) console.log(m.criado_em.slice(11, 19), m.autor, m.tipo, m.status, String(m.texto).replace(/\n/g, ' ').slice(0, 90))
