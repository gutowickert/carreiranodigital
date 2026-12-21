// 21/12 só leitura: telefone do Mauro (pra entrar no disparo da Lotofácil)
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const ls = (await db.lista('leads', { negocio_id: 'fb0da70b-b512-45bc-9429-7016384f48e6' }, { limite: 2000 })).filter(l => /^mauro$/i.test(String(l.nome || '').trim()))
fs.writeFileSync(process.argv[2], JSON.stringify({ acao: 'base_importar', negocio_id: 'fb0da70b-b512-45bc-9429-7016384f48e6', texto: ls.map(l => `${l.nome};${l.telefone}`).join('\n'), etiquetas: ['disparo2112'] }))
console.log('mauro', ls.length)
