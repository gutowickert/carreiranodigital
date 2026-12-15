// 15/12: quais arquivos são os vídeos campeões do Zart (peças das campanhas), só leitura
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const NEG = 'fb0da70b-b512-45bc-9429-7016384f48e6'
const ps = await db.lista('pecas', { negocio_id: NEG }, { ordem: 'criado_em', limite: 500 })
for (const p of ps.filter(p => /video|anuncio/i.test(p.tipo) || /rodrigo|bilh|whats/i.test(p.titulo || ''))) {
  const campos = Object.fromEntries(Object.entries(p).filter(([k, v]) => v && /arquivo|midia|video|url|caminho|meta|ad_id|anuncio/i.test(k)))
  console.log(p.criado_em.slice(5, 10), p.tipo, p.status, '|', p.titulo, '|', JSON.stringify(campos).slice(0, 400))
}
