// Maia: o teste do FUNIL LOTÉRICA da vendedora (06/12, página /maia/lotericas, código #LOTERICA).
// Mesmo modo local do maia-teste-vendedora.mjs: banco do número da Maia em .oito-local, CRM da escola e agenda do Rick FALSOS,
// IA simulada (roteiro abaixo) e telefones 55000 (nada sai pra Meta). Simula um dono de lotérica de SP até a ligação marcada.
// Uso: node scripts/maia-teste-vendedora-loterica.mjs
import fs from 'node:fs'
import path from 'node:path'
import { createJiti } from 'jiti'

const RAIZ = path.resolve(import.meta.dirname, '..')
fs.rmSync(path.join(RAIZ, '.oito-local'), { recursive: true, force: true })
Object.assign(process.env, { OITO_LOCAL: '1', MAIA_LOCAL: '1', MAIA_LOCAL_PASTA: '.maia-teste/vendedora-loterica', MAIA_SEM_AVISO: '1', ANTHROPIC_API_KEY: 'teste', MAIA_VENDEDORA_LIGADA: '1' })
fs.rmSync(path.join(RAIZ, '.maia-teste/vendedora-loterica'), { recursive: true, force: true })
process.chdir(RAIZ)

const leads = [], andamentos = []
globalThis.__maiaEscolaFake = {
  async achaLead(suf) { return leads.filter(l => String(l.whatsapp).endsWith(suf)).slice(-1)[0] || null },
  async criaLead(l) { const n = { id: 'L' + (leads.length + 1), codigo_turma: 'maiaquiz', ...l }; leads.push(n); return n },
  async atualizaLead(id, c) { Object.assign(leads.find(l => l.id === id), c) },
  async andamento(lead_id, texto, etapa) { andamentos.push({ lead_id, texto, etapa }) },
  async push() {},
  async leadsQuiz() { return [] },
}
const criados = []
globalThis.__maiaAgendaFake = {
  async ocupado() { return criados.map(c => ({ ini: Date.parse(c.inicio), fim: Date.parse(c.fim) })) },
  async cria(ev) { const n = { id: 'EV' + (criados.length + 1), ...ev }; criados.push(n); return n },
  async ligacoes(de, ate) { return criados.filter(l => l.inicio >= de && l.inicio <= ate) },
}
const pedidos = []
let roteiroIA = null
globalThis.fetch = async (url, opts = {}) => {
  if (new URL(String(url)).host !== 'api.anthropic.com') throw new Error('fetch fora do roteiro: ' + url)
  const corpo = JSON.parse(opts.body)
  pedidos.push({ system: corpo.system, pedido: corpo.messages[0].content })
  return new Response(JSON.stringify({ content: [{ type: 'text', text: roteiroIA(corpo.messages[0].content) }] }), { status: 200, headers: { 'content-type': 'application/json' } })
}

let ok = 0, n = 0
const confere = (x, m, extra) => { n++; if (x) ok++; console.log((x ? '  ✔ ' : '  ✘ ') + m + (x || extra === undefined ? '' : ' → ' + JSON.stringify(extra).slice(0, 300))) }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true, moduleCache: true })
const { oitoDb: db } = await jiti.import(path.join(RAIZ, 'lib/oito/db.ts'))
const { atendeConversa } = await jiti.import(path.join(RAIZ, 'lib/oito/vendedor.ts'))
const L = await jiti.import(path.join(RAIZ, 'lib/maia/ligacao-rick.ts'))
const V = await jiti.import(path.join(RAIZ, 'lib/maia/vendedora.ts'))

const conversa = (tel, nome) => db.insere('wa_conversas', { telefone: tel, nome, fase: 'maia', modo: 'ia', ia_respostas: 0, rascunho: {} })
async function diz(cv, texto) { await db.insere('wa_msgs', { conversa_id: cv.id, autor: 'cliente', tipo: 'text', texto, status: 'recebido' }); await db.atualiza('wa_conversas', { id: cv.id }, { ultima_msg: texto }) }
const saidas = async (cv) => (await db.lista('wa_msgs', { conversa_id: cv.id }, { ordem: 'criado_em' })).filter(m => m.autor === 'ia').map(m => m.texto)
const passo = async (cv, texto, resposta) => { await diz(cv, texto); roteiroIA = resposta; const r = await atendeConversa(cv.id); console.log(`    DONO: ${texto}\n    MAIA: ${(await saidas(cv)).slice(-3).join(' / ')}`); return r }

console.log('Maia · teste do funil lotérica (modo local, nada sai pra Meta)')
console.log('\n=== Dono de lotérica de SP chega pelo site com #LOTERICA')
const cv = await conversa('5500011987650001', 'Sérgio')
let r = await passo(cv, 'Oi! Tenho uma lotérica e quero ver a Maia vendendo bolão no meu WhatsApp. #LOTERICA',
  () => '<msg>Oi, Sérgio! Aqui é a Maia. Ainda dá tempo de vender a Mega da Virada: até sábado, 12/12, a implantação sai pela metade do preço.</msg><msg>Pra eu te mostrar do jeito certo: de que cidade e estado é a lotérica?</msg><acao>nenhuma</acao><resumo>dono de lotérica, chegou pelo site</resumo>')
let p = pedidos.slice(-1)[0]
confere(/DONOS DE LOTÉRICA/.test(p.system) && /metade do preço/.test(p.system), 'usa o treinamento da lotérica, com a condição de 12/12')
// os valores da MAIA (a frase do número): só 997 e 497; os outros R$ do treinamento são a comparação com pessoas
const fraseNumero = (p.system.match(/3\) o número: "([^"]+)"/) || [])[1] || ''
const precos = (fraseNumero.match(/R\$\s?[\d.]+/g) || []).map(x => x.replace(/\D/g, ''))
confere(precos.length >= 3 && precos.every(v => ['997', '497'].includes(v)) && /R\$ 997 por mês, 24 horas/.test(fraseNumero) && /R\$ 997, sai por R\$ 497 até sábado, 12\/12/.test(fraseNumero) && /sem fidelidade/.test(fraseNumero), 'preços do Guto: R$ 997 por mês, implantação R$ 997 por R$ 497 até 12/12, sem fidelidade, nenhum outro valor', fraseNumero)
confere(/2\) quanto custaria com pessoas/.test(p.system) && /atendente/.test(p.system) && /madrugada nem no domingo/.test(p.system) && /R\$ 5 mil a R\$ 8 mil/.test(p.system) && p.system.indexOf('quanto custaria com pessoas') < p.system.indexOf('3) o número'), 'a comparação com pessoas (atendente, anúncios, posts; em média R$ 5 a 8 mil) vem antes do preço da Maia')
confere(/POR QUE IR PRO ONLINE/.test(p.system) && /23%/.test(p.system) && /app Loterias Caixa vende cota de bolão/.test(p.system) && /sem promessa de faturamento/.test(p.system), 'tem o "por que ir pro online", com dado de fonte e sem promessa')
const V2 = V.REGRAS_LOTERICA(new Date('2026-12-13T10:00:00-03:00'))
confere(/implantação é R\$ 997/.test(V2) && !/R\$ 497/.test(V2) && !/metade do preço/.test(V2), 'depois de 12/12 a implantação volta a R$ 997 e a condição some')
confere(/5 PERGUNTAS/.test(p.system) && /anúncio pago/.test(p.system) && /HOJE ou AMANHÃ/.test(p.system), 'as 5 perguntas do Guto e a prioridade de hoje ou amanhã estão no treinamento')
confere(/HORÁRIOS LIVRES DO RICK/.test(p.pedido) && /<anuncia>/.test(p.pedido), 'o pedido leva os horários livres do Rick e o campo do anúncio pago')
const lead = leads[0]
confere(lead?.qualificacao?.maia_funil === 'loterica' && lead.qualificacao.maia_etapa === 'conversando' && /Lotérica/.test(lead.negocio), 'lead marcado como funil lotérica, etapa conversando', lead)

r = await passo(cv, 'Lotérica Boa Sorte, de Campinas, SP', () => '<msg>Que bom! Vocês já vendem bolão pelo WhatsApp hoje?</msg><acao>nenhuma</acao><negocio>Lotérica Boa Sorte</negocio><cidade>Campinas</cidade><uf>SP</uf><resumo>lotérica em Campinas</resumo>')
r = await passo(cv, 'Vendemos, mas a gente demora pra responder', () => '<msg>Eu atendo o WhatsApp da lotérica 24 horas: mostro os bolões, explico a cota, peço nome e CPF, mando a chave Pix e passo o comprovante pra sua equipe conferir.</msg><msg>Mais ou menos quantas mensagens chegam por dia?</msg><acao>nenhuma</acao><vende_whats>sim, mas demora pra responder</vende_whats><resumo>-</resumo>')
r = await passo(cv, 'Umas 60, na Virada passa de 150', () => '<msg>Vocês postam no Instagram, stories dos resultados e dos bolões?</msg><acao>nenhuma</acao><msgs_dia>60 (Virada 150+)</msgs_dia><resumo>-</resumo>')
r = await passo(cv, 'Quase nunca, não dá tempo', () => '<msg>Entendi. E vocês fazem anúncio pago, no Facebook ou Instagram?</msg><acao>nenhuma</acao><posta_insta>quase nunca</posta_insta><resumo>-</resumo>')
r = await passo(cv, 'Não, nunca fizemos. Quanto custa?', () => '<msg>A Maia é a agência inteira da lotérica: anuncia o bolão, atende e vende no WhatsApp com Pix e comprovante pra equipe, chama de volta quem sumiu e posta os stories todo dia.</msg><msg>Com pessoas, seria um atendente (uns R$ 3 mil com encargos, sem madrugada nem domingo), mais anúncios e posts: em média de R$ 5 mil a R$ 8 mil por mês. A Maia faz tudo isso por R$ 997 por mês, 24 horas. A implantação, que é R$ 997, sai por R$ 497 até sábado, 12/12. Preço fixo, sem fidelidade.</msg><msg>Quer ver como fica na sua lotérica com o Rick? Tenho hoje mais tarde ou amanhã cedo.</msg><acao>nenhuma</acao><anuncia>nunca fez</anuncia><nota>quente</nota><resumo>-</resumo>')
const ditas = (await saidas(cv)).slice(-3).join(' ')
confere(/PREÇO \(valor antes do preço; perguntou, responda direto/.test(pedidos.slice(-1)[0].system) && ditas.indexOf('agência inteira') < ditas.indexOf('R$') && /R\$ 497/.test(ditas) && /12\/12/.test(ditas), 'perguntou o preço: valor antes do preço, depois R$ 997 por R$ 497 até 12/12 e mensalidade R$ 997, e convida pro Rick')
let escolhido = ''
r = await passo(cv, 'Pode ser o primeiro horário', (ped) => {
  escolhido = (ped.match(/\[(\d{4}-[^\]]+)\]/) || [])[1] || ''
  return `<msg>Confirmado, o Rick liga neste número. Antes eu te mando um lembrete aqui.</msg><acao>ligacao</acao><horario>[${escolhido}]</horario><nota>quente</nota><decide>dono</decide><resumo>Lotérica Boa Sorte, Campinas/SP, quer a Maia pra Virada</resumo>`
})
const q = leads[0].qualificacao
const ev = criados[0]
confere(r.acao === 'ligacao' && r.oferta === 'loterica' && ev && ev.inicio === escolhido, 'marcou 15 min na agenda do Rick no horário escolhido', { r, ev })
confere(q.maia_etapa === 'reuniao' && q.maia_oferta === 'online' && q.uf === 'SP', 'lead em "reunião", oferta online (fora do RS)', q)
const qf = q.maia_qualif || {}
confere(qf.cidade === 'Campinas' && qf.uf === 'SP' && qf.vende_whats && qf.msgs_dia && qf.posta_insta && qf.anuncia, 'as 5 respostas ficaram na qualificação do lead', qf)
confere(/#LOTERICA/.test(ev.descricao) && /Lotérica/.test(ev.titulo) && /Bolão no WhatsApp/.test(ev.descricao), 'o compromisso do Rick diz que é lotérica e traz as respostas', ev)
confere(andamentos.some(a => /Lotérica: ligação marcada/.test(a.texto) && a.etapa === 'maia_reuniao'), 'andamento no CRM: ligação marcada (lotérica)')

console.log('\n=== Lembrete pro dono antes da ligação')
const antes = new Date(Date.parse(escolhido) - 60 * 60e3)
const nLem = await L.lembraLigacoes(antes)
confere(nLem === 1, 'a rotina lembra o Rick e o dono da lotérica (no teste, o lembrete sai no console)', nLem)

console.log('\n=== Faltou: chama depois do horário')
const cvD = await db.um('wa_conversas', { id: cv.id })
r = await passo(cv, 'Desculpa, perdi a ligação', (ped) => /A LIGAÇÃO MARCADA JÁ PASSOU|LIGAÇÃO JÁ MARCADA/.test(ped) ? '<msg>Sem problema! Tenho outro horário hoje. Pode ser?</msg><acao>nenhuma</acao><resumo>-</resumo>' : '<msg>?</msg><acao>nenhuma</acao>')
confere(/LIGAÇÃO/.test(pedidos.slice(-1)[0].pedido) && /REMARCAR/.test(pedidos.slice(-1)[0].system), 'a Maia sabe da ligação marcada e tem a regra de remarcar no mesmo dia')

console.log('\n=== Sem o código: o funil regional segue igual')
const cv2 = await conversa('5500051999990002', 'Ana')
r = await passo(cv2, 'Oi! Vi o anúncio da Maia e quero ver como ela funcionaria na minha empresa.', () => '<msg>Oi! Qual é a tua empresa e de que cidade?</msg><acao>nenhuma</acao><resumo>-</resumo>')
confere(r.oferta === 'regional' && /Rio Grande do Sul/.test(pedidos.slice(-1)[0].system) && !/DONOS DE LOTÉRICA/.test(pedidos.slice(-1)[0].system), 'quem chega sem #LOTERICA continua no funil regional')

console.log('\n=== Quem quer comprar bolão não é cliente')
const cv3 = await conversa('5500021988880003', 'Zé')
r = await passo(cv3, 'Quero comprar uma cota do bolão #LOTERICA', () => '<msg>Aqui é a Maia, da escola Carreira no Digital. A gente não vende bolão: pra apostar, procure uma lotérica perto de você.</msg><acao>perdido</acao><motivo>apostador</motivo><resumo>-</resumo>')
const l3 = leads.find(l => String(l.whatsapp).endsWith('88880003'))
confere(r.acao === 'perdido' && l3?.qualificacao?.maia_etapa === 'perdido', 'apostador vai pra perdido (motivo: apostador)', l3?.qualificacao)

console.log(`\n${ok} de ${n} conferências ok`)
process.exit(ok === n ? 0 : 1)
