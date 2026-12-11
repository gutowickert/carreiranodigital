// 11/12: só leitura. As anotações "ao ligar" do cadastro da Resolve.
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const n = await db.um('negocios', { id: 'd4ab1027-452e-4bee-bc39-15d0beebd032' })
const m = n.meta
console.log('stories.obs:', m.stories.obs); console.log('manha.obs:', m.manha.obs); console.log('captacao_modo:', JSON.stringify(m.captacao_modo), '| captacao_por:', m.captacao_por)
console.log('feed_dias_por:', m.feed_dias_por); console.log('cobranca:', JSON.stringify(n.contexto?.cobranca || n.meta?.cobranca || null).slice(0,300))
console.log('ligar_ate:', n.contexto?.implantacao?.ligar_ate)
const camp = await db.lista('campanhas', { negocio_id: n.id }); console.log('campanhas:', camp.map(c => c.nome + ' ' + c.status).join(' | ') || 'nenhuma')
const pc = await db.lista('pecas', { negocio_id: n.id }); console.log('pecas:', pc.map(p => p.id.slice(0,8) + ' ' + p.tipo + ' ' + p.status).join(' | '))
const ev = await db.lista('eventos', { negocio_id: n.id, tipo: 'modelos_status' }, { ordem: 'criado_em', desc: true, limite: 1 }); console.log('modelos:', JSON.stringify(ev[0]?.detalhe || null))
const ps = await db.lista('eventos', { negocio_id: n.id, tipo: 'social_post' }, { ordem: 'criado_em' }); for (const p of ps) console.log('post', p.id, p.detalhe.quando, p.detalhe.status)
