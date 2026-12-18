// 18/12: o que a Maia pediu pro carrossel do Zart (pauta/peças) (só leitura)
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const NEG = 'fb0da70b-b512-45bc-9429-7016384f48e6'
const evs = await db.lista('eventos', { negocio_id: NEG }, { ordem: 'criado_em', desc: true, limite: 3000 })
for (const e of evs.filter(e => /carross/i.test(JSON.stringify(e.detalhe || {}))).slice(0, 8)) console.log('EV', e.criado_em.slice(0, 16), e.tipo, JSON.stringify(e.detalhe).slice(0, 1500), '\n')
const pecas = await db.lista('pecas', { negocio_id: NEG }, { ordem: 'criado_em', desc: true, limite: 60 })
for (const p of pecas.filter(p => /carross/i.test(JSON.stringify(p))).slice(0, 5)) console.log('PECA', p.criado_em.slice(0, 16), p.tipo, p.status, p.titulo, JSON.stringify(p).slice(0, 1200), '\n')
