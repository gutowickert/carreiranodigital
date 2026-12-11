// 11/12: liga ou desliga os stories da Resolve (só essa chave). Uso: node scripts/_resolve-stories.mjs on|off "<motivo>"
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const ID = 'd4ab1027-452e-4bee-bc39-15d0beebd032', [q, motivo = ''] = process.argv.slice(2)
if (!['on', 'off'].includes(q)) throw new Error('use on|off')
const n = await db.um('negocios', { id: ID }); if (n.nome !== 'Lotérica Resolve') throw new Error('negócio errado')
const agora = new Date().toISOString()
await db.atualiza('negocios', { id: ID }, { meta: { ...n.meta, stories: { ...n.meta.stories, ligado: q === 'on', [q === 'on' ? 'ligado_em' : 'desligado_em']: agora, mudou_por: motivo } }, atualizado_em: agora })
const d = await db.um('negocios', { id: ID }); console.log('stories.ligado =', d.meta.stories.ligado, '| atende =', d.meta.wa.atende, '| bolao =', d.meta.manha.bolao)
