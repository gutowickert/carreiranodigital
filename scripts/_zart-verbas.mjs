// 18/12: verba das campanhas ativas do Zart (só leitura)
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
for (const c of await db.lista('campanhas', { negocio_id: 'fb0da70b-b512-45bc-9429-7016384f48e6', status: 'ativa' })) console.log(c.nome, '| R$', c.verba_dia, '/dia | anúncios', (c.meta_ad_ids || []).length)
