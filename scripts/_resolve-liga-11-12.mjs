// 11/12 (Guto: "ativa tudo da lotérica resolve"): liga stories, bolões da manhã e captação. Menu e pauta seguem desligados (decisão de 10/12).
// O atendimento liga pela ação atendimento_clientes da API (evento no histórico). Relê o negócio e troca só essas chaves.
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const ID = 'd4ab1027-452e-4bee-bc39-15d0beebd032'
const n = await db.um('negocios', { id: ID }); if (n.nome !== 'Lotérica Resolve') throw new Error('negócio errado')
const agora = new Date().toISOString(), por = 'Guto 11/12: ativa tudo'
const meta = { ...n.meta,
  stories: { ...n.meta.stories, ligado: true, ligado_em: agora, ligado_por: por },
  manha: { ...n.meta.manha, bolao: true, pauta: false, ligado_em: agora, ligado_por: por },
  captacao: true }
await db.atualiza('negocios', { id: ID }, { meta, atualizado_em: agora })
await db.evento('config_ligada', ID, { por, stories: true, manha_bolao: true, captacao: true })
const d = await db.um('negocios', { id: ID })
console.log('stories', d.meta.stories.ligado, '| manha.bolao', d.meta.manha.bolao, '| pauta', d.meta.manha.pauta, '| captacao', d.meta.captacao, '| menu', d.meta.atendimento?.menu_inicial?.ligado, '| token ainda lá?', !!d.meta.wa?.token)
