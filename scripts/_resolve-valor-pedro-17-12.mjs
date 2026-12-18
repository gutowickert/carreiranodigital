import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const NEG = 'd4ab1027-452e-4bee-bc39-15d0beebd032'
const g = await db.lista('leads', { negocio_id: NEG, etapa: 'ganho' })
const p = g.filter(x => /Pedro/i.test(x.nome || ''))
if (p.length !== 1) { console.log('achei', p.length, 'Pedros; parei'); process.exit(1) }
const l = p[0]; console.log('antes:', l.nome, l.valor, l.ganho_em)
await db.atualiza('leads', { id: l.id }, { valor: 1260 })
await db.insere('lead_eventos', { negocio_id: NEG, lead_id: l.id, tipo: 'valor_corrigido', autor: 'equipe', detalhe: { valor: 1260, motivo: 'comprovante em PDF não lido; valor confirmado pelo Guto 17/12' } })
for (const e of await db.lista('eventos', { negocio_id: NEG, tipo: 'venda_pela_cota' })) if (e.detalhe?.lead_id === l.id) await db.atualiza('eventos', { id: e.id }, { detalhe: { ...e.detalhe, valor: 1260 } })
const d = await db.lista('leads', { negocio_id: NEG, etapa: 'ganho' })
console.log('vendas agora:', d.map(x => `${x.nome} ${x.valor ?? 'sem valor'}`).join(' | '), '| total', d.reduce((s, x) => s + Number(x.valor || 0), 0))
