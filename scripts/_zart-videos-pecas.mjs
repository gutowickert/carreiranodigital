// 18/12: lista as peças de vídeo do Zart e em que campanha estão (só leitura)
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const NEG = 'fb0da70b-b512-45bc-9429-7016384f48e6'
const ps = await db.lista('pecas', { negocio_id: NEG }, { ordem: 'criado_em', desc: true, limite: 80 })
for (const p of ps.filter(p => /video/.test(p.tipo))) console.log(p.criado_em.slice(0, 16), p.id.slice(0, 8), p.tipo, p.status, '|', p.titulo, '|', (p.gancho || '').slice(0, 60), '|', p.arquivo_path?.split('/').pop())
const cs = await db.lista('campanhas', { negocio_id: NEG }).catch(() => [])
for (const c of cs) console.log('CAMP', c.id.slice(0, 8), c.status, c.nome, JSON.stringify(c.peca_ids || c.detalhe?.peca_ids || '').slice(0, 200))
