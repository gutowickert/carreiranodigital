// 14/12: confere os pontos do relatório da Amanda (só leitura)
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const B = await jiti.import(path.join(RAIZ, 'lib/maia/boloes.ts'))
const ZART = 'fb0da70b-b512-45bc-9429-7016384f48e6'
const neg = await db.um('negocios', { id: ZART })
const br = s => new Date(s).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })
const reais = (await db.lista('conversas', { negocio_id: ZART }, { limite: 2000 })).filter(c => !c.simulada && !/^55000/.test(String(c.telefone)))
const cvIds = new Set(reais.filter(c => c.canal === 'cliente').map(c => c.id))
const nomeCv = new Map(reais.map(c => [c.id, (c.nome || '') + ' final ' + String(c.telefone).slice(-4)]))
const desde = '2026-12-08T03:00:00Z'
const ms = (await db.lista('msgs', { negocio_id: ZART }, { ordem: 'criado_em', desde: ['criado_em', desde], limite: 20000 })).filter(m => cvIds.has(m.conversa_id))
console.log('msgs de cliente-canal desde 08/12:', ms.length)
// 1. R$ 29 depois de 08/12 15h39
const r29 = ms.filter(m => m.autor === 'maia' && /\(imagem\)/.test(m.texto) && /R\$ ?29\b/.test(m.texto) && m.criado_em > '2026-12-08T18:39:00Z')
console.log('\n1) fotos do R$ 29 depois do aviso:', r29.length); for (const m of r29) console.log('  ', br(m.criado_em), nomeCv.get(m.conversa_id), m.texto.slice(0, 80))
// 2. Lotofácil 17 números
const lf = ms.filter(m => m.autor === 'maia' && /lotof/i.test(m.texto) && /17 n/.test(m.texto))
console.log('\n2) Lotofácil "17 números" pro cliente:', lf.length); for (const m of lf) console.log('  ', br(m.criado_em), nomeCv.get(m.conversa_id), m.texto.slice(0, 90))
const hoje = await B.boloesDeHoje(neg).catch(() => null)
console.log('   lista do dia agora:', hoje?.data, (hoje?.itens || []).map(b => B.nomeCurto(b)).join(' | '))
// 3. quantas fotos da Virada cada conversa recebeu, por dia
console.log('\n3) fotos da Virada por conversa (1º envio), por dia:')
const porDia = {}
for (const id of cvIds) {
  const l = ms.filter(m => m.conversa_id === id && m.autor === 'maia' && /\(imagem\) Mega da Virada/.test(m.texto))
  if (!l.length) continue
  const d = br(l[0].criado_em).slice(0, 5)
  const primeiraLeva = l.filter(m => Date.parse(m.criado_em) - Date.parse(l[0].criado_em) < 60e3).length
  ;(porDia[d] ||= []).push(`${primeiraLeva}${l.length > primeiraLeva ? '+' + (l.length - primeiraLeva) : ''}`)
}
for (const [d, v] of Object.entries(porDia)) console.log('  ', d, v.join(' '))
// 4. a cliente 8034: status de entrega
const cv = reais.find(c => c.id === '8a62131c-dca7-4a9e-948c-5e868e452b13')
const m8 = await db.lista('msgs', { conversa_id: cv.id }, { ordem: 'criado_em' })
console.log('\n5) cliente 8034:'); for (const m of m8.filter(x => x.criado_em > "2026-12-13T18:50:00Z")) console.log('  ', br(m.criado_em), m.autor, m.status, String(m.texto).slice(0, 60))
