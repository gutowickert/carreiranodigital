// 17/12: lista estratégica do disparo da Virada do Zart em 4 grupos (só leitura; grava .csv)
// A compradores · B conversaram e não fecharam (quentes) · C disseram não/sumiram (frios) · D lista da Amanda (balcão, nunca falaram com a Maia)
// Fora: optout, "não precisa mais", sem dinheiro, quem queria só jogo simples, currículo, o próprio Guto. Mauro (20 números, "confirma por volta de 20/12") vai pra Amanda chamar pessoalmente.
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const NEG = 'fb0da70b-b512-45bc-9429-7016384f48e6'
const dig = t => String(t || '').replace(/\D/g, '').slice(-8)
const leads = await db.lista('leads', { negocio_id: NEG }, { limite: 2000 })
const base = await db.lista('base', { negocio_id: NEG })
const vend = (await db.lista('eventos', { negocio_id: NEG, tipo: 'venda_pela_cota' }, { limite: 2000 }))
const valor = {}; for (const e of vend) { const id = e.detalhe?.lead_id; if (id) valor[id] = (valor[id] || 0) + Number(e.detalhe?.valor || 0) }
const FORA = /n[aã]o precisa mais|n[aã]o tem dinheiro/i, FORA_NOME = /^(guto|bruna becker|on-line)$/i, PESSOAL = /^mauro$/i
const sai = [], pessoal = [], linhas = new Map()
const poe = (tel, nome, grupo, obs) => { const k = dig(tel); if (k.length < 8 || linhas.has(k)) return; linhas.set(k, { grupo, nome: String(nome || '').replace(/[;\n]/g, ' ').trim(), telefone: String(tel).replace(/\D/g, ''), obs }) }
const ordem = { ganho: 0, proposta: 1, interessado: 1, conversando: 1, perdido: 2 }
for (const l of [...leads].sort((a, b) => (ordem[a.etapa] ?? 3) - (ordem[b.etapa] ?? 3))) {
  if (!l.telefone) continue
  if (FORA_NOME.test(String(l.nome || '').trim()) || FORA.test(l.motivo_perda || '')) { sai.push(`${l.nome} (${l.motivo_perda || l.etapa})`); continue }
  if (PESSOAL.test(String(l.nome || '').trim())) { pessoal.push(`${l.nome}: ${l.resumo}`); continue }
  if (l.etapa === 'ganho' || valor[l.id]) poe(l.telefone, l.nome, 'A-comprou', `comprou R$ ${(valor[l.id] || Number(l.valor) || 0).toFixed(2).replace('.', ',')}`)
  else if (l.etapa === 'perdido') poe(l.telefone, l.nome, 'C-frio', l.motivo_perda || 'perdido')
  else poe(l.telefone, l.nome, 'B-quente', String(l.produto || l.resumo || 'conversou').slice(0, 60))
}
for (const b of base) if (!b.optout) poe(b.telefone, b.nome, 'D-lista-amanda', 'cliente do balcão')
const ls = [...linhas.values()].sort((a, b) => a.grupo.localeCompare(b.grupo) || a.nome.localeCompare(b.nome))
const cont = {}; for (const l of ls) cont[l.grupo] = (cont[l.grupo] || 0) + 1
console.log(JSON.stringify(cont), 'total', ls.length, '| fora:', sai.join('; '), '| pessoal:', pessoal.join('; '))
if (process.argv[2]) fs.writeFileSync(process.argv[2], '\ufeffgrupo;nome;telefone;observação\r\n' + ls.map(l => [l.grupo, l.nome, l.telefone, l.obs].join(';')).join('\r\n'))
