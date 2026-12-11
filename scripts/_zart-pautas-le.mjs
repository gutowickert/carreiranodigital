// 11/12: só leitura. As pautas da semana do Zart: status, quando foi mandada, pra quem (só os 4 últimos dígitos) e os itens.
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const ID = 'fb0da70b-b512-45bc-9429-7016384f48e6'
for (const e of await db.lista('eventos', { negocio_id: ID, tipo: 'pauta_semana' }, { ordem: 'criado_em', desc: true, limite: 10 })) {
  const d = e.detalhe || {}
  console.log('== pauta', e.id, 'criada', String(e.criado_em).slice(0, 16), '| semana', d.semana, d.extra ? '(extra)' : '', '| status', d.status, '| aprovada', d.aprovada_por || '-', String(d.aprovada_em || '').slice(0, 16), '| envios', JSON.stringify(d.envios || null))
  for (const i of d.itens || []) console.log('   ', i.dia, i.formato, i.recebido ? 'RECEBIDO' : 'falta', '|', i.titulo, '| midias', (i.midia_ids || []).length)
}
const ev = (await db.lista('eventos', { negocio_id: ID }, { ordem: 'criado_em', desc: true, limite: 600 })).filter(e => /pauta/.test(e.tipo))
for (const e of ev.slice(0, 20)) console.log('ev', String(e.criado_em).slice(0, 16), e.tipo, JSON.stringify(e.detalhe || {}).replace(/\d{10,}/g, '#').slice(0, 140))
const mid = await db.lista('midias', { negocio_id: ID }, { ordem: 'criado_em', desc: true, limite: 15 })
console.log('midias recentes:', mid.map(m => String(m.criado_em).slice(5, 10) + ' ' + m.tipo + ' ' + (m.origem || '')).join(' | '))
