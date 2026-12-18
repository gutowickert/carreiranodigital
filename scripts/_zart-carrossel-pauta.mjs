// 18/12: item do carrossel "A lotérica por dentro" da pauta de 15-19/12 do Zart (só leitura)
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const e = (await db.lista('eventos', { negocio_id: 'fb0da70b-b512-45bc-9429-7016384f48e6', tipo: 'pauta_semana' }, { ordem: 'criado_em', desc: true, limite: 5 })).find(e => (e.detalhe?.dias || []).includes('2026-12-17'))
console.log(JSON.stringify(e.detalhe.itens.find(i => i.dia === '2026-12-17'), null, 1))
