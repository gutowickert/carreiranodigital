// 17/12 (Guto: "programar um disparo do Zart; lista do Zart + compradores; lista estratégica"): junta a base (lista da Amanda)
// com os contatos do funil e separa em grupos (só leitura; grava o .csv na pasta do Zart se passar a pasta)
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const NEG = 'fb0da70b-b512-45bc-9429-7016384f48e6'
const loc = s => s ? new Date(new Date(s).getTime() - 3 * 3600e3).toISOString().slice(0, 10) : ''
const dig = t => String(t || '').replace(/\D/g, '').slice(-8)
const base = await db.lista('base', { negocio_id: NEG })
const leads = await db.lista('leads', { negocio_id: NEG }, { limite: 2000 })
console.log('CHAVES LEAD', Object.keys(leads[0] || {}).join(','))
const cvs = await db.lista('conversas', { negocio_id: NEG, canal: 'cliente' }, { limite: 2000 })
const evs = await db.lista('eventos', { negocio_id: NEG }, { ordem: 'criado_em', desc: true, limite: 5000 })
const vendasEv = evs.filter(e => /venda|ganho/.test(e.tipo))
console.log('tipos de venda:', [...new Set(vendasEv.map(e => e.tipo))].join(','))
const etapas = {}; for (const l of leads) etapas[l.etapa] = (etapas[l.etapa] || 0) + 1
console.log('leads', leads.length, JSON.stringify(etapas), '| base', base.length, 'optout', base.filter(b => b.optout).length)
// valor comprado por lead
const valor = {}, qtd = {}
for (const e of vendasEv) { const id = e.detalhe?.lead_id; const v = Number(e.detalhe?.valor || 0); if (id && v) { valor[id] = (valor[id] || 0) + v; qtd[id] = (qtd[id] || 0) + 1 } }
const porTel = new Map()
const add = (tel, o) => { const k = dig(tel); if (k.length < 8) return; porTel.set(k, { ...(porTel.get(k) || { tel, grupos: new Set() }), ...o, grupos: new Set([...(porTel.get(k)?.grupos || []), ...(o.grupos || [])]) }) }
for (const b of base) add(b.telefone, { nome: b.nome, grupos: ['lista-amanda'], optout: b.optout, ultimo_recado: loc(b.ultimo_recado_em) })
for (const l of leads) {
  if (!l.telefone) continue
  const cv = cvs.find(c => c.lead_id === l.id)
  const g = l.etapa === 'ganho' || valor[l.id] ? 'comprou' : 'conversou'
  add(l.telefone, { nome: porTel.get(dig(l.telefone))?.nome || l.nome, grupos: [g], etapa: l.etapa, valor: valor[l.id] || Number(l.valor || 0) || 0, vendas: qtd[l.id] || 0, criado: loc(l.criado_em), ultima: loc(cv?.ultima_msg_em || l.atualizado_em), origem: l.origem || '' })
}
const todos = [...porTel.values()].map(x => ({ ...x, grupos: [...x.grupos] }))
const c = {}; for (const x of todos) { const k = x.grupos.sort().join('+'); c[k] = (c[k] || 0) + 1 }
console.log('GRUPOS', JSON.stringify(c))
const comp = todos.filter(x => x.grupos.includes('comprou')).sort((a, b) => b.valor - a.valor)
console.log('COMPRADORES', comp.length, 'soma R$', comp.reduce((s, x) => s + x.valor, 0)); for (const x of comp) console.log('  ', (x.nome || '').slice(0, 22).padEnd(22), 'R$', x.valor, 'x', x.vendas, '| desde', x.criado, '| última', x.ultima)
const conv = todos.filter(x => !x.grupos.includes('comprou') && x.grupos.includes('conversou'))
const porMes = {}; for (const x of conv) { const k = (x.ultima || '').slice(0, 7); porMes[k] = (porMes[k] || 0) + 1 }
console.log('CONVERSARAM SEM COMPRAR', conv.length, JSON.stringify(porMes), '| desde 01/12:', conv.filter(x => x.ultima >= '2026-12-01').length)
const etp = {}; for (const x of conv) etp[x.etapa] = (etp[x.etapa] || 0) + 1; console.log('  etapas', JSON.stringify(etp))
if (process.argv[2]) fs.writeFileSync(process.argv[2], JSON.stringify(todos, null, 1))
