// 11/12 (equipe da Resolve: "os do dia vamos fazer a partir de segunda"): meta.boloes_do_dia_desde = 2026-12-14
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const ID = 'd4ab1027-452e-4bee-bc39-15d0beebd032'
const n = await db.um('negocios', { id: ID }); if (n.nome !== 'Lotérica Resolve') throw new Error('negócio errado')
await db.atualiza('negocios', { id: ID }, { meta: { ...n.meta, boloes_do_dia_desde: '2026-12-14', boloes_do_dia_desde_por: 'equipe 11/12 no WhatsApp: os do dia a partir de segunda' }, atualizado_em: new Date().toISOString() })
console.log('ok', (await db.um('negocios', { id: ID })).meta.boloes_do_dia_desde)
