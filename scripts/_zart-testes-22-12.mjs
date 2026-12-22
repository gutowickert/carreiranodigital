// 10/12: testes SIMULADOS do atendimento da Zart (telefones 55000…, nada sai pro WhatsApp; avisos caem na conversa 5500000000001).
// Uso: MAIA_TESTE_LOCAL=1 npx tsx scripts/_resolve-testes.mjs <saida.json> [cenario,cenario] [--horas=+8]
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
if (process.env.MAIA_TESTE_LOCAL !== '1') throw new Error('rode com MAIA_TESTE_LOCAL=1')
const hArg = process.argv.find(a => a.startsWith('--horas=')), DESLOC = hArg ? Number(hArg.slice(8)) * 3600e3 : 0
if (DESLOC) { const D = Date; globalThis.Date = class extends D { constructor(...a) { a.length ? super(...a) : super(D.now() + DESLOC) } static now() { return D.now() + DESLOC } } }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const { comoCliente } = await jiti.import(path.join(RAIZ, 'lib/maia/simula.ts'))
const ID = 'fb0da70b-b512-45bc-9429-7016384f48e6'
const CEN = {
  a_pede_mais: { tel: "5500000222201", msgs: ["Olá! Posso ter mais informações sobre isso?", "Sim, quero ver"] },
  b_nao_gostou: { tel: "5500000222202", msgs: ["Oi! Vi o anúncio do bolão da Mega da Virada e quero saber das cotas.", "Não gostei de nenhum desses"] },
  c_escolhe: { tel: "5500000222203", msgs: ["Quais bolões da virada vocês têm?", "Quero o de 12 números"] },
  d_81: { tel: "5500000222204", msgs: ["Olá! Posso ter mais informações sobre isso?", "Tem de 10 números por 81 reais?"] },
  e_todos: { tel: "5500000222205", msgs: ["Bom dia, qual jogo que tem?", "manda todos os bolões"] },
}
const [saida, lista] = process.argv.slice(2)
const quais = lista && !lista.startsWith('--') ? lista.split(',') : Object.keys(CEN)
const res = {}
for (const k of quais) {
  const c = CEN[k]; const nome = 'Teste ' + k
  for (const t of c.msgs) {
    try { await comoCliente(ID, { telefone: c.tel, nome, texto: t }) } catch (e) { console.log('ERRO', k, e.message) }
  }
  const cv = await db.um('conversas', { negocio_id: ID, canal: 'cliente', telefone: c.tel })
  const ms = cv ? await db.lista('msgs', { conversa_id: cv.id }, { ordem: 'criado_em' }) : []
  res[k] = { modo: cv?.modo, msgs: ms.map(m => `${m.autor}: ${m.texto}`) }
  console.log('\n=== ' + k + ' (modo ' + cv?.modo + ')'); for (const m of res[k].msgs) console.log('  ' + m.replace(/\n/g, ' / '))
}
const dono = await db.um('conversas', { negocio_id: ID, canal: 'dono', telefone: '5500000000001' })
const md = dono ? await db.lista('msgs', { conversa_id: dono.id }, { ordem: 'criado_em' }) : []
res._avisos_equipe = md.map(m => `${m.autor}: ${m.texto}`)
console.log('\n=== AVISOS PRA EQUIPE (simulado)'); for (const m of res._avisos_equipe) console.log('  ' + m.replace(/\n/g, ' / ').slice(0, 300))
fs.writeFileSync(saida, JSON.stringify(res, null, 1))
