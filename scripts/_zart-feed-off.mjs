// 11/12 (Guto: "a Maia do Rodrigo cria posts que eu já falei que não queremos"): desliga os posts do feed do Zart (meta.feed.ligado=false).
// Stories, pedido dos bolões e atendimento seguem como estão. Mostra a peça de post pendente pra descartar pela API.
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const ID = 'fb0da70b-b512-45bc-9429-7016384f48e6'
const n = await db.um('negocios', { id: ID }); if (n.nome !== 'Lotérica do Zart') throw new Error('negócio errado')
const agora = new Date().toISOString()
await db.atualiza('negocios', { id: ID }, { meta: { ...n.meta, feed: { ...(n.meta.feed || {}), ligado: false, por: 'Guto 11/12: não queremos posts no feed feitos pela Maia (a equipe descartava todos)', em: agora } }, atualizado_em: agora })
await db.evento('config_ligada', ID, { por: 'Guto 11/12', feed: false })
const d = await db.um('negocios', { id: ID }); console.log('feed.ligado =', d.meta.feed.ligado, '| stories =', d.meta.stories.ligado, '| bolao =', d.meta.manha.bolao, '| atende =', d.meta.wa.atende)
const pc = (await db.lista('pecas', { negocio_id: ID })).filter(p => p.tipo === 'post' && !['descartada', 'no_ar'].includes(p.status))
for (const p of pc) console.log('pendente', p.id, p.status, p.titulo)
