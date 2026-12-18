import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const { vendasDoNegocio } = await jiti.import(path.join(RAIZ, 'lib/maia/funil.ts'))
const NEG = 'd4ab1027-452e-4bee-bc39-15d0beebd032', LEAD = '89211723-9f09-4c5c-9d74-90247bccf4d4'
const gs = (await db.lista('lead_eventos', { negocio_id: NEG, tipo: 'ganho' })).filter(e => e.lead_id === LEAD)
console.log('ganho do Vitor:', gs.map(e => `${e.id} ${e.valor} ${e.criado_em}`))
for (const e of gs) await db.atualiza('lead_eventos', { id: e.id }, { tipo: 'ganho_excluido', detalhe: { ...(e.detalhe || {}), excluida: 'teste da equipe (Vitor), Guto 17/12' } })
const v = await vendasDoNegocio(NEG)
console.log('vendas no painel:', v.map(x => `${x.lead.nome} ${x.valor} ${x.em.slice(0, 10)}`).join(' | '), '| total', v.reduce((s, x) => s + x.valor, 0))
