// 15/12: organiza a lista de clientes da Amanda (Recebidos\CLIENTES - TELEFONES - 2026-12-15.xlsx, lida em linhas.json)
// cruza com quem já conversou/comprou no Zart e com a base do Recado. Não mostra telefone inteiro. "grava" importa na base.
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const R = await jiti.import(path.join(RAIZ, 'lib/maia/recado.ts'))
const NEG = 'fb0da70b-b512-45bc-9429-7016384f48e6'
const neg = await db.um('negocios', { id: NEG })
const linhas = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'))
const f4 = t => 'final ' + String(t).slice(-4)
const solto = R.normalizaTel(linhas[1]?.[0]); const foneNeg = JSON.stringify(neg.contexto || {}).replace(/\D/g, ' ')
console.log('número solto no topo:', solto ? f4(solto) : '-', foneNeg.includes(String(solto).slice(-8)) ? '(é o número da lotérica)' : '(não é o número da lotérica no cadastro)')
const leads = await db.lista('leads', { negocio_id: NEG })
const porTel = new Map(); for (const l of leads) for (const v of R.variantes(R.normalizaTel(l.telefone) || '')) porTel.set(v, l)
let base = []; try { base = await db.lista('base', { negocio_id: NEG }) } catch (e) { console.log('base:', String(e.message).slice(0, 120)) }
const naBase = new Set(base.flatMap(c => R.variantes(c.telefone)))
const vistos = new Set(), saida = []
for (const r of linhas.slice(3)) {
  const nomeBruto = String(r[1] || '').trim(), bruto = r[2]
  if (!nomeBruto && !bruto) continue
  const tel = R.normalizaTel(bruto)
  const rede = /rede deu venda/i.test(nomeBruto), nome = nomeBruto.replace(/rede deu venda/i, '').replace(/\s+/g, ' ').trim()
  const dig = String(bruto || '').replace(/\D/g, '').length
  const rep = tel && R.variantes(tel).some(v => vistos.has(v)); if (tel) R.variantes(tel).forEach(v => vistos.add(v))
  const lead = tel ? R.variantes(tel).map(v => porTel.get(v)).find(Boolean) : null
  const linha = { n: r[0], nome, tel, obs: [dig === 10 ? 'sem o 9 (corrigido)' : '', rede ? 'marcado "Rede deu venda"' : '', rep ? 'REPETIDO' : '', !tel ? 'TELEFONE INVÁLIDO' : ''].filter(Boolean).join('; '),
    ja_conversou: lead ? `${lead.etapa}${lead.nome ? ' (' + lead.nome.split(' ')[0] + ')' : ''}` : '', na_base: tel && R.variantes(tel).some(v => naBase.has(v)) ? 'sim' : '' }
  saida.push(linha)
  console.log(String(linha.n).padStart(2), linha.nome.padEnd(22), tel ? f4(tel) : '-', '|', linha.obs || 'ok', '|', linha.ja_conversou || 'nunca falou com a Maia', '|', linha.na_base ? 'já na base' : '')
}
fs.writeFileSync(process.argv[3], JSON.stringify(saida, null, 1))
console.log(saida.filter(x => x.tel && !/REPETIDO/.test(x.obs)).length, 'contatos válidos; base do Recado hoje:', base.length, 'contatos')
if (process.argv[4] === 'grava') {
  const texto = 'nome;telefone;etiquetas\n' + saida.filter(x => x.tel).map(x => `${x.nome};${x.tel};lotofacil, lista-amanda`).join('\n')
  console.log(JSON.stringify(await R.importaBase(neg, { texto, por: 'claude (lista da Amanda 15/12)' })))
}
