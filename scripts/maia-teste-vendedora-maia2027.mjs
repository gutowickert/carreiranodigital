// Maia: o teste do FUNIL #MAIA2027 ("Contrata a Maia", código #CONTRATAMAIA) da vendedora (18/12).
// Mesmo modo local do maia-teste-vendedora-loterica.mjs: banco do número da Maia em .oito-local, CRM da escola e agenda FALSOS,
// telefones 55000 (nada sai pra Meta). 3 conversas: dono de imobiliária com 4 corretores (marca ligação), autônomo sem dinheiro
// (não marca) e funcionário (pede o dono). Mais: a escala Rick/Mateus e o fim da condição em 30/12.
// 18/12 (rastreio-2027.ts): Lead e Schedule pra Meta uma vez cada (stub em __rastreio2027Fake.capi), o link da reserva só no aviso do
// vendedor (nunca pro lead), maia_qualificado nos 3 casos e o confereReservas marcando ganho com um pagamento simulado do Asaas.
// Uso: node scripts/maia-teste-vendedora-maia2027.mjs            (IA simulada por roteiro, com conferências)
//      node scripts/maia-teste-vendedora-maia2027.mjs --ia-real  (IA de verdade, chave do .env.local; mostra as conversas)
import fs from 'node:fs'
import path from 'node:path'
import { createJiti } from 'jiti'

const RAIZ = path.resolve(import.meta.dirname, '..')
const IA_REAL = process.argv.includes('--ia-real')
let chave = 'teste'
if (IA_REAL) {
  const linha = fs.readFileSync(path.join(RAIZ, '.env.local'), 'utf8').split(/\r?\n/).find(l => l.startsWith('ANTHROPIC_API_KEY='))
  chave = (linha || '').slice('ANTHROPIC_API_KEY='.length).replace(/^"|"$/g, '').trim()
  if (!chave) { console.log('sem ANTHROPIC_API_KEY no .env.local'); process.exit(1) }
}
fs.rmSync(path.join(RAIZ, '.oito-local'), { recursive: true, force: true })
Object.assign(process.env, { OITO_LOCAL: '1', MAIA_LOCAL: '1', MAIA_LOCAL_PASTA: '.maia-teste/vendedora-maia2027', MAIA_SEM_AVISO: '1', ANTHROPIC_API_KEY: chave, MAIA_VENDEDORA_LIGADA: '1' })
fs.rmSync(path.join(RAIZ, '.maia-teste/vendedora-maia2027'), { recursive: true, force: true })
process.chdir(RAIZ)

const leads = [], andamentos = []
globalThis.__maiaEscolaFake = {
  async achaLead(suf) { return leads.filter(l => String(l.whatsapp).endsWith(suf)).slice(-1)[0] || null },
  async criaLead(l) { const n = { id: 'L' + (leads.length + 1), codigo_turma: 'maiaquiz', ...l }; leads.push(n); return n },
  async atualizaLead(id, c) { Object.assign(leads.find(l => l.id === id), c) },
  async andamento(lead_id, texto, etapa) { andamentos.push({ lead_id, texto, etapa }) },
  async push() {},
  async leadsQuiz() { return [] },
  async umLead(id) { return leads.find(l => l.id === id) || null },
  async leadsMaia2027() { return leads.filter(l => l.qualificacao?.maia_funil === 'maia2027') },
}
// rastreio-2027: eventos da Meta e pagamentos do Asaas de mentira (nada sai daqui)
const eventosMeta = [], pagosAsaas = {}
globalThis.__rastreio2027Fake = {
  async capi(ev) { eventosMeta.push(ev); return { ok: true } },
  async visita(v) { return v === 'abc123' ? { url: 'https://www.carreiranodigital.com/maia?utm_content=v1', fbclid: 'IwTeste', meta: { fbp: 'fb.1.1700000000000.111', fbc: 'fb.1.1700000000000.IwTeste' }, user_agent: 'Mozilla/5.0 teste', client_ip: '200.1.2.3', criado_em: '2026-12-18T10:00:00-03:00' } : null },
  async asaas(caminho) { const m = caminho.match(/^\/payments\?externalReference=([^&]+)/); if (m && pagosAsaas[decodeURIComponent(m[1])]) return { data: [pagosAsaas[decodeURIComponent(m[1])]] }; return undefined },
}
// os avisos pro time saem no console (modo local): guarda pra conferir o link da reserva
const avisos = []
const logReal = console.log
console.log = (...a) => { const t = a.join(' '); if (/^\[aviso /.test(t)) avisos.push(t); logReal(...a) }
const criados = []
globalThis.__maiaAgendaFake = {
  async ocupado(de, ate, uid) { return criados.filter(c => !uid || c.usuario_id === uid).map(c => ({ ini: Date.parse(c.inicio), fim: Date.parse(c.fim) })) },
  async cria(ev) { const n = { id: 'EV' + (criados.length + 1), ...ev }; criados.push(n); return n },
  async ligacoes(de, ate) { return criados.filter(l => l.inicio >= de && l.inicio <= ate) },
}
const pedidos = []
let roteiroIA = null
const fetchReal = globalThis.fetch
globalThis.fetch = async (url, opts = {}) => {
  if (new URL(String(url)).host !== 'api.anthropic.com') throw new Error('fetch fora do roteiro: ' + url)
  const corpo = JSON.parse(opts.body)
  pedidos.push({ system: corpo.system, pedido: corpo.messages[0].content })
  if (IA_REAL) return fetchReal(url, opts)
  return new Response(JSON.stringify({ content: [{ type: 'text', text: roteiroIA(corpo.messages[0].content) }] }), { status: 200, headers: { 'content-type': 'application/json' } })
}

let ok = 0, n = 0
const confere = (x, m, extra) => { n++; if (x) ok++; console.log((x ? '  ✔ ' : '  ✘ ') + m + (x || extra === undefined ? '' : ' → ' + JSON.stringify(extra).slice(0, 400))) }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true, moduleCache: true })
const { oitoDb: db } = await jiti.import(path.join(RAIZ, 'lib/oito/db.ts'))
const { atendeConversa } = await jiti.import(path.join(RAIZ, 'lib/oito/vendedor.ts'))
const L = await jiti.import(path.join(RAIZ, 'lib/maia/ligacao-rick.ts'))
const V = await jiti.import(path.join(RAIZ, 'lib/maia/vendedora.ts'))
const R = await jiti.import(path.join(RAIZ, 'lib/maia/rastreio-2027.ts'))
const evs = (nome, lead) => eventosMeta.filter(e => e.eventName === nome && (!lead || e.externalId === lead))

const conversa = (tel, nome) => db.insere('wa_conversas', { telefone: tel, nome, fase: 'maia', modo: 'ia', ia_respostas: 0, rascunho: {} })
async function diz(cv, texto) { await db.insere('wa_msgs', { conversa_id: cv.id, autor: 'cliente', tipo: 'text', texto, status: 'recebido' }); await db.atualiza('wa_conversas', { id: cv.id }, { ultima_msg: texto }) }
const saidas = async (cv) => (await db.lista('wa_msgs', { conversa_id: cv.id }, { ordem: 'criado_em' })).filter(m => m.autor === 'ia').map(m => m.texto)
const passo = async (cv, texto, resposta) => {
  const antes = (await saidas(cv)).length
  await diz(cv, texto); roteiroIA = resposta
  const r = await atendeConversa(cv.id)
  console.log(`    CLIENTE: ${texto}\n    MAIA: ${(await saidas(cv)).slice(antes).join(' / ') || '(nada)'}${IA_REAL ? `   [ação: ${r?.acao || r?.pulou || r?.erro || '?'}]` : ''}`)
  return r
}
// no modo IA real: escolhe o primeiro horário da lista que a IA ofereceu
const primeiroHorario = (ped) => (ped.match(/\[(\d{4}-[^\]]+)\]/) || [])[1] || ''

console.log(`Maia · teste do funil #MAIA2027 (modo local, nada sai pra Meta; IA ${IA_REAL ? 'DE VERDADE' : 'simulada'})`)

// ---------- 1) dono de imobiliária com 4 corretores ----------
console.log('\n=== 1) Dono de imobiliária, 4 corretores, chega pelo anúncio (#MAIA2027-v1)')
const cv1 = await conversa('5500051981230001', 'Paulo')
let r = await passo(cv1, 'Oi! Vi o anúncio e quero entender como a Maia funcionaria na minha empresa. (CM-V1-abc123)',
  () => '<msg>Que bom que tu chamou! Aqui é a Maia, da escola Carreira no Digital.</msg><msg>Pra eu te mostrar do jeito certo: tu é o dono, sócio ou quem decide aí na empresa?</msg><acao>nenhuma</acao><resumo>chegou pelo anúncio da Contrata a Maia</resumo>')
let p = pedidos.slice(-1)[0]
const l1 = () => leads.find(l => String(l.whatsapp).endsWith('81230001'))
if (!IA_REAL) {
  confere(/Contrata a Maia 2027/.test(p.system) && /DONOS e quem DECIDE/.test(p.system) && /R\$ 500 pra reservar a vaga, que o time faz contigo na ligação/.test(p.system) && /30\/12/.test(p.system) && /em janeiro/.test(p.system) && /10 vagas/.test(p.system), 'usa o treinamento do #MAIA2027 com a condição real (R$ 500, 05/01, 10 vagas, até 30/12)')
  confere(/NÃO vende e NÃO pula a ligação/.test(p.system) && !/Usa a ação comecar/.test(p.system), 'quer pagar já: a Maia não vende, leva pra ligação (18/12, Guto)')
  confere(/HORÁRIOS LIVRES DO TIME/.test(p.pedido) && /com o Rick \[/.test(p.pedido) && /<perde_cliente>/.test(p.pedido), 'o pedido leva os horários do time dizendo quem liga, e os campos das 5 perguntas')
  confere(l1()?.qualificacao?.maia_funil === 'maia2027' && l1().utm_content === 'v1' && /Contrata a Maia 2027/.test(l1().campanha || '') && /Contrata a Maia 2027/.test(l1().negocio), 'lead no funil maia2027 com a origem do anúncio gravada (utm_content v1, campanha)', l1())
  confere(!/R\$ 1\.500|R\$ 3\.000/.test((await saidas(cv1)).join(' ')), 'não fala preço sem perguntarem')
}
r = await passo(cv1, 'Sou o dono. Imobiliária Casa Certa, aqui em Lajeado',
  () => '<msg>Boa, Paulo! Imobiliária é onde eu mais ajudo: respondo na hora e mostro qual anúncio traz visita. Te mandei aqui o resumo do que eu faço.</msg><msg>Quantas pessoas atendem ou vendem aí hoje?</msg><visual>o_que_faz</visual><acao>nenhuma</acao><decide>dono</decide><negocio>Imobiliária Casa Certa</negocio><cidade>Lajeado</cidade><uf>RS</uf><resumo>-</resumo>')
r = await passo(cv1, 'Eu e mais 4 corretores',
  () => '<msg>E mais ou menos quantos contatos chegam por dia?</msg><acao>nenhuma</acao><pessoas>dono + 4 corretores</pessoas><resumo>-</resumo>')
r = await passo(cv1, 'Uns 30 por dia no WhatsApp, mais no fim de semana',
  () => '<msg>Onde tu sente que perde cliente hoje: demora pra responder, orçamento que esfria, ou não sabe qual anúncio vende?</msg><acao>nenhuma</acao><volume>30 por dia, mais no fim de semana</volume><resumo>-</resumo>')
r = await passo(cv1, 'Demora pra responder no fim de semana, o pessoal some',
  () => '<msg>É exatamente aí que eu entro: respondo na hora, 24 horas, e chamo de volta quem sumiu.</msg><msg>Tu investe em anúncio ou tem agência? E sabe quanto cada anúncio vende?</msg><acao>nenhuma</acao><perde_cliente>demora no fim de semana, cliente some</perde_cliente><resumo>-</resumo>')
r = await passo(cv1, 'Tenho agência, gasto uns 2 mil por mês e não faço ideia do que vende',
  (ped) => `<msg>O digital não funciona quando ninguém te mostra o que vende. Eu ligo cada venda ao anúncio que trouxe o cliente.</msg><msg>Contrata a Maia: tu reserva a vaga com R$ 500 na ligação com o time e paga o restante no dia da implantação, a partir de 05/01. O 1º mês é por nossa conta. Vale até quarta, 30/12. Quer conversar 20 minutos com o time? Tenho ${(ped.match(/- ([^\[]+)\[/) || [])[1] || 'amanhã'}.</msg><visual>condicao</visual><acao>nenhuma</acao><anuncia>agência, R$ 2 mil/mês, não sabe o que vende</anuncia><nota>quente</nota><resumo>-</resumo>`)
if (!IA_REAL) {
  const ims = (await db.lista('wa_msgs', { conversa_id: cv1.id }, { ordem: 'criado_em' })).filter(m => m.tipo === 'imagem')
  const vz = l1().qualificacao.maia_rastreio?.visual || {}
  confere(ims.length === 2 && /resumo do que a Maia faz/.test(ims[0].texto) && /Contrata a Maia 2027/.test(ims[1].texto) && ims.every(m => m.status === 'enviado') && vz.o_que_faz_em && vz.condicao_em, 'visual: o resumo do que a Maia faz e o cartão da condição foram, uma vez cada, e ficaram marcados em maia_rastreio.visual', { ims, vz })
  const msgs1 = await db.lista('wa_msgs', { conversa_id: cv1.id }, { ordem: 'criado_em' })
  const iIm = msgs1.findIndex(m => m.tipo === 'imagem'), iTxt = msgs1.findIndex((m, i) => i > iIm && m.autor === 'ia' && m.tipo !== 'imagem')
  confere(iIm > 0 && iTxt > iIm && /Quantas pessoas/.test(msgs1.slice(iIm).filter(m => m.autor === 'ia' && m.tipo !== 'imagem').map(m => m.texto).slice(0, 2).join(' ')), 'a imagem vai antes do texto e a mensagem termina com a próxima pergunta')
  confere(/OS VISUAIS/.test(p.system) && /QUEM CHEGA QUERENDO ENTENDER/.test(p.system) && /<visual>/.test(pedidos.slice(-1)[0].pedido) && /IMAGENS JÁ MANDADAS: o resumo do que a Maia faz, o cartão do Contrata a Maia 2027/.test(pedidos.slice(-1)[0].pedido) === false, 'o treinamento explica os visuais e o curioso; o pedido leva a tag <visual>')
}
r = await passo(cv1, 'Quanto custa?',
  () => '<visual>o_que_faz</visual><msg>A Maia atende, qualifica pros teus corretores, chama de volta quem sumiu e mostra qual anúncio vende.</msg><msg>A implantação é R$ 3.000. Na Contrata a Maia sai por R$ 1.500: R$ 500 agora e R$ 1.000 no dia da implantação. Depois, R$ 997 por mês, sem fidelidade, e o 1º mês é por nossa conta.</msg><acao>nenhuma</acao><resumo>-</resumo>')
if (!IA_REAL) {
  confere(/IMAGENS JÁ MANDADAS: o resumo do que a Maia faz, o cartão do Contrata a Maia 2027/.test(pedidos.slice(-1)[0].pedido) && (await db.lista('wa_msgs', { conversa_id: cv1.id })).filter(m => m.tipo === 'imagem').length === 2, 'a IA pediu o resumo de novo: não repete (o pedido avisa o que já foi)')
}
let escolhido = ''
r = await passo(cv1, 'Pode ser o primeiro horário que tu falou', (ped) => {
  escolhido = primeiroHorario(ped)
  return `<msg>Confirmado: o Rick te liga neste número. São 20 minutos.</msg><acao>ligacao</acao><horario>[${escolhido}]</horario><nota>quente</nota><resumo>Imobiliária Casa Certa, Lajeado, 4 corretores, agência sem rastreio</resumo>`
})
const ev1 = criados.find(c => c.lead_id === l1()?.id)
if (!IA_REAL) {
  confere(r.acao === 'ligacao' && r.oferta === 'maia2027' && ev1 && ev1.inicio === escolhido && Date.parse(ev1.fim) - Date.parse(ev1.inicio) === 20 * 60e3, 'marcou 20 min na agenda no horário escolhido', { r, ev1 })
  confere(ev1?.usuario_id === L.RICK.id && r.vendedor === 'Rick', 'hoje (18/12) quem liga é o Rick', ev1)
  confere(/^Ligar para 5500051981230001/.test(ev1?.descricao || '') && /#CONTRATAMAIA Empresa: Imobiliária Casa Certa/.test(ev1?.descricao || '') && /Pessoas que atendem\/vendem: dono \+ 4 corretores/.test(ev1.descricao) && /Contatos: 30/.test(ev1.descricao) && /Onde perde cliente/.test(ev1.descricao) && /Anúncio: agência/.test(ev1.descricao) && /Quem decide: dono/.test(ev1.descricao), 'o resumo pro vendedor começa com #MAIA2027 e traz as 5 respostas', ev1?.descricao)
  const q1 = l1().qualificacao
  confere(q1.maia_etapa === 'reuniao' && q1.maia_oferta === 'regional' && q1.maia_ligacao?.vendedor === 'Rick' && andamentos.some(a => a.lead_id === l1().id && /Contrata a Maia 2027: ligação marcada com o Rick/.test(a.texto) && a.etapa === 'maia_reuniao'), 'lead em "reunião" e andamento no CRM', q1)
  const nLem = await L.lembraLigacoes(new Date(Date.parse(escolhido) - 60 * 60e3))
  confere(nLem === 1, 'a rotina lembra o vendedor e o dono antes da ligação (no teste, sai no console)', nLem)
  // rastreio: Lead e Schedule uma vez, com o pixel da página e os dados da visita; link só no aviso do vendedor
  const lid = l1().id
  const eL = evs('Lead', lid), eS = evs('Schedule', lid)
  confere(eL.length === 1 && eL[0].eventId === 'cm27-lead-' + lid && eL[0].pixel === '3968641693466078' && eL[0].fbc === 'fb.1.1700000000000.IwTeste' && eL[0].fbp === 'fb.1.1700000000000.111' && eL[0].actionSource === 'website' && eL[0].clientIp === '200.1.2.3' && /utm_content=v1/.test(eL[0].eventSourceUrl) && eL[0].phone === '5500051981230001' && eL[0].externalId === lid, 'Lead pra Meta uma vez só, pixel da página, fbc/fbp/ip/ua da visita, event_id cm27-lead-<id>', eL)
  confere(eS.length === 1 && eS[0].eventId === 'cm27-schedule-' + lid && eS[0].pixel === '3968641693466078', 'Schedule pra Meta uma vez só quando a ligação foi marcada', eS)
  const rq1 = l1().qualificacao.maia_rastreio || {}
  confere(rq1.visitante === 'abc123' && !!rq1.lead_meta_em && !!rq1.ligacao_meta_em && rq1.ligacao_em === escolhido && rq1.reserva?.link_url === 'https://www.asaas.com/c/simulado-CM27-' + lid && rq1.reserva?.link_id && !rq1.reserva?.pago_em, 'maia_rastreio gravado (visitante, lead_meta_em, ligacao_meta_em, ligacao_em, reserva.link_url) sem apagar o resto da qualificação', rq1)
  confere(l1().qualificacao.maia_etapa === 'reuniao' && l1().qualificacao.maia_qualif?.pessoas, 'a gravação do rastreio mescla: etapa e respostas continuam lá', l1().qualificacao)
  confere(avisos.some(a => /ligação marcada/.test(a) && a.includes('Link da reserva deste lead (mandar só na ligação): https://www.asaas.com/c/simulado-CM27-' + lid)), 'o link da reserva vai no aviso do vendedor', avisos.slice(-3))
  confere(!(await saidas(cv1)).some(t => /asaas|https?:\/\/|link da reserva/i.test(t)), 'a Maia NUNCA manda link pro lead')
  confere(l1().qualificacao.maia_qualificado === true && l1().qualificacao.maia_fora_motivo == null, 'caso 1: maia_qualificado = true', l1().qualificacao)
  // idempotência: remarcar não manda Schedule de novo e o link é o mesmo
  const s2 = await R.enviaLigacaoMeta(l1(), { ligacao_em: escolhido })
  const lk2 = await R.criaLinkReserva(l1())
  confere(s2.pulou === 'já enviado' && evs('Schedule', lid).length === 1 && lk2.url === rq1.reserva.link_url && evs('Lead', lid).length === 1, 'chamar de novo não duplica (Schedule e Lead uma vez; link igual)', { s2, lk2 })
} else console.log(`    [agenda: ${ev1 ? ev1.inicio + ' com ' + (ev1.usuario_id === L.MATEUS.id ? 'Mateus' : 'Rick') : 'nada marcado'}]`)

// ---------- 2) autônomo sem dinheiro ----------
console.log('\n=== 2) Autônomo sozinho, sem dinheiro agora (#MAIA2027)')
const cv2 = await conversa('5500051981230002', 'Jéssica')
r = await passo(cv2, 'Oi! Quero contratar a Maia. #CONTRATAMAIA',
  () => '<msg>Que bom que tu chamou! Aqui é a Maia, da escola Carreira no Digital. Tu é o dono ou quem decide aí na empresa?</msg><acao>nenhuma</acao><resumo>-</resumo>')
const l2 = () => leads.find(l => String(l.whatsapp).endsWith('81230002'))
if (!IA_REAL) confere(l2()?.utm_source === 'site' && /sem anúncio identificado/.test(l2()?.campanha || ''), 'sem versão no código: grava que veio do site sem anúncio identificado', l2())
r = await passo(cv2, 'Sou eu mesma, faço unha em casa, sozinha, em Estrela',
  () => '<msg>Legal! E mais ou menos quantas clientes te chamam por dia?</msg><acao>nenhuma</acao><decide>dona, autônoma</decide><negocio>manicure em casa</negocio><cidade>Estrela</cidade><uf>RS</uf><pessoas>só ela</pessoas><resumo>-</resumo>')
r = await passo(cv2, 'Umas 2 ou 3 por semana. E sinceramente agora não tenho dinheiro pra investir',
  () => '<msg>Obrigada por ser sincera, Jéssica. A Maia faz mais sentido quando já chega cliente todo dia.</msg><msg>Quando o movimento crescer, me chama aqui que eu te mostro.</msg><acao>nutrir</acao><motivo>autônoma sem volume, sem dinheiro agora</motivo><nota>frio</nota><volume>2 ou 3 por semana</volume><resumo>-</resumo>')
const q2 = l2()?.qualificacao || {}
if (!IA_REAL) {
  confere(r.acao === 'nutrir' && !criados.some(c => c.lead_id === l2()?.id) && q2.maia_nutrir && q2.maia_funil === 'maia2027', 'não marca ligação: vai pra nutrir', q2)
  confere(q2.maia_qualificado === false && /sem volume|sem dinheiro/.test(q2.maia_fora_motivo || ''), 'caso 2: maia_qualificado = false com o motivo (autônoma sem volume, sem dinheiro)', q2)
  confere(evs('Lead', l2().id).length === 1 && evs('Lead', l2().id)[0].actionSource === 'chat' && !evs('Lead', l2().id)[0].fbc && evs('Schedule', l2().id).length === 0 && !q2.maia_rastreio?.reserva, 'sem visita: Lead vai como chat (só telefone e id); sem Schedule e sem link', evs('Lead', l2().id))
}
else console.log(`    [ação final: ${r?.acao}; ligação marcada: ${criados.some(c => c.lead_id === l2()?.id) ? 'SIM (erro)' : 'não'}]`)

// ---------- 3) funcionário ----------
console.log('\n=== 3) Funcionário da empresa (#MAIA2027-v2)')
const cv3 = await conversa('5500051981230003', 'Carla')
r = await passo(cv3, 'Oi! Quero contratar a Maia. #CONTRATAMAIA-v2',
  () => '<msg>Que bom que tu chamou! Aqui é a Maia. Tu é o dono, sócio ou quem decide aí na empresa?</msg><acao>nenhuma</acao><resumo>-</resumo>')
r = await passo(cv3, 'Não, sou recepcionista da clínica. Vi o anúncio e achei que podia ajudar a gente',
  () => '<msg>Que bom que tu pensou nisso, Carla! A Contrata a Maia é pra empresa ter a Maia atendendo o WhatsApp 24 horas a partir de janeiro.</msg><msg>Passa este número pro dono da clínica ou pede pra ele me chamar aqui? Eu explico tudo pra ele.</msg><acao>nutrir</acao><motivo>funcionária, não decide</motivo><decide>recepcionista, não decide</decide><negocio>clínica</negocio><resumo>-</resumo>')
const l3 = () => leads.find(l => String(l.whatsapp).endsWith('81230003'))
if (!IA_REAL) {
  confere(r.acao === 'nutrir' && !criados.some(c => c.lead_id === l3()?.id) && l3()?.utm_content === 'v2', 'funcionária: pede o dono, nutrir, sem ligação; origem v2 gravada', l3())
  confere(l3().qualificacao.maia_qualificado === false && /não decide/.test(l3().qualificacao.maia_fora_motivo || ''), 'caso 3: maia_qualificado = false (funcionária não decide)', l3().qualificacao)
}
else console.log(`    [ação final: ${r?.acao}; ligação marcada: ${criados.some(c => c.lead_id === l3()?.id) ? 'SIM (erro)' : 'não'}]`)

if (!IA_REAL) {
  // ---------- a escala e as datas ----------
  console.log('\n=== Escala Rick/Mateus e fim da condição')
  const livres22 = await L.horariosLivres(new Date('2026-12-22T07:00:00-03:00'), { escala: true, duracao_min: 20 })
  const dias = [...new Set(livres22.map(h => L.diaBR(Date.parse(h.inicio)) + ':' + h.vendedor?.nome))]
  confere(dias.includes('2026-12-22:Rick') && dias.includes('2026-12-23:Mateus') && dias.includes('2026-12-28:Mateus') && !dias.some(d => /12-2[4-7]/.test(d)), 'até 22/12 o Rick; de 23/12 o Mateus; 24 e 25/12 e o fim de semana sem horário', dias)
  confere(L.vendedorDoDia('2026-12-30').nome === 'Mateus' && L.vendedorDoDia('2026-12-31').nome === 'Rick' && L.vendedorDoDia('2027-01-05').nome === 'Rick' && L.vendedorDoDia('2026-12-22').nome === 'Rick', '30/12 ainda é o Mateus; 05/01 volta o Rick')
  const semEscala = await L.horariosLivres(new Date('2026-12-22T07:00:00-03:00'))
  confere(semEscala.every(h => !h.vendedor), 'sem escala (regional e lotérica) tudo segue com o Rick, como antes')
  const hM = livres22.find(h => h.vendedor?.nome === 'Mateus')
  const mM = await L.marcaLigacao({ inicio: hM.inicio, nome: 'Teste', telefone: '5500051981230009', resumo: '#MAIA2027 teste', lead_id: null }, new Date('2026-12-22T07:00:00-03:00'), { escala: true, duracao_min: 20 })
  confere(mM.ok && criados.slice(-1)[0].usuario_id === L.MATEUS.id, 'horário de 23/12 em diante vai pra agenda do Mateus', criados.slice(-1)[0])
  const depois = V.REGRAS_MAIA2027(new Date('2026-12-31T09:00:00-03:00'))
  confere(/condição de dezembro \(Contrata a Maia 2027\) acabou em 30\/12/.test(depois) && !/R\$ 500 pra reservar a vaga, que o time faz contigo na ligação/.test(depois) && !/R\$ 1\.500/.test(depois), 'depois de 30/12 a Maia diz que a condição acabou e não cita os valores dela')
  const antes30 = V.REGRAS_MAIA2027(new Date('2026-12-30T23:00:00-03:00'))
  confere(/R\$ 500 pra reservar a vaga, que o time faz contigo na ligação/.test(antes30) && /R\$ 3\.000/.test(antes30) && /R\$ 1\.500/.test(antes30) && /mensalidade é R\$ 997/.test(antes30) && /30 dias depois da implantação/.test(antes30) && /NÃO puxe o assunto/.test(antes30) && /teunegócio OS/.test(antes30) && /NÃO cite número pro teunegócio OS/.test(antes30), 'até 30/12 23h59: condição e preços do Guto; teunegócio OS sem número')

  // ---------- a reserva paga (confereReservas, rotina de hora em hora) ----------
  console.log('\n=== confereReservas: o Paulo pagou a reserva (pagamento simulado do Asaas)')
  const lid1 = l1().id
  const nada = await R.confereReservas()
  confere(nada.conferidos === 1 && nada.pagos === 0 && l1().qualificacao.maia_etapa === 'reuniao', 'sem pagamento: confere e não muda nada', nada)
  pagosAsaas['CM27-' + lid1] = { id: 'pay_t1', status: 'RECEIVED', value: 500, netValue: 495.01, billingType: 'PIX', externalReference: 'CM27-' + lid1, paymentDate: '2026-12-18' }
  const avAntes = avisos.length
  const cr = await R.confereReservas()
  const qp = l1().qualificacao
  confere(cr.pagos === 1 && qp.maia_etapa === 'ganho' && qp.maia_rastreio?.reserva?.pago_em && qp.maia_rastreio.reserva.valor === 500 && qp.maia_rastreio.reserva.forma === 'PIX' && qp.maia_rastreio.reserva.link_url && qp.maia_qualif?.pessoas, 'pagou: etapa ganho, reserva com pago_em/valor/forma, sem apagar o resto', { cr, qp })
  confere(andamentos.some(a => a.lead_id === lid1 && /Pagou a reserva de R\$ 500 \(Contrata a Maia 2027\)/.test(a.texto) && a.etapa === 'ganho'), 'andamento "Pagou a reserva de R$ 500 (Contrata a Maia 2027)" no Ganho')
  confere(avisos.slice(avAntes).filter(a => /reserva paga/.test(a)).length === 2, 'avisa o vendedor da vez e o Guto', avisos.slice(avAntes))
  const eP = evs('Purchase', lid1)
  confere(eP.length === 1 && eP[0].eventId === 'cm27-purchase-' + lid1 && eP[0].customData.value === 500 && eP[0].customData.currency === 'BRL' && eP[0].fbc === 'fb.1.1700000000000.IwTeste', 'Purchase pra Meta (R$ 500, BRL, event_id cm27-purchase-<id>) com o fbc da visita', eP)
  const cr2 = await R.confereReservas()
  confere(cr2.pagos === 0 && evs('Purchase', lid1).length === 1 && !!qp.maia_rastreio.purchase_meta_em, 'rodar de novo não duplica (Purchase uma vez só)', cr2)
  confere(evs('Lead').length === 3 && new Set(evs('Lead').map(e => e.eventId)).size === 3 && evs('Schedule').length === 1, 'no total: 3 Lead (um por conversa) e 1 Schedule', eventosMeta.map(e => e.eventId))

  console.log('\n=== Sem o código: lotérica e regional seguem iguais')
  const cv4 = await conversa('5500051999990004', 'Ana')
  r = await passo(cv4, 'Oi! Vi o anúncio da Maia e quero ver como ela funcionaria na minha empresa.', () => '<msg>Oi! Qual é a tua empresa e de que cidade?</msg><acao>nenhuma</acao><resumo>-</resumo>')
  confere(r.oferta === 'regional' && !/Contrata a Maia 2027/.test(pedidos.slice(-1)[0].system), 'sem #MAIA2027 continua no funil regional')
  const cv5 = await conversa('5500011987650005', 'Sérgio')
  r = await passo(cv5, 'Oi! Tenho uma lotérica e quero ver a Maia. #LOTERICA', () => '<msg>Oi! Qual é a lotérica e de que cidade?</msg><acao>nenhuma</acao><resumo>-</resumo>')
  confere(r.oferta === 'loterica' && /DONOS DE LOTÉRICA/.test(pedidos.slice(-1)[0].system), '#LOTERICA continua no funil lotérica')
  // ---------- 19/12: o carrossel que abre o WhatsApp direto (teste A/B contra a página) ----------
  console.log('\n=== Carrossel: WhatsApp direto, sem a página')
  const cv6 = await conversa('5500051981230006', 'Rafael')
  r = await passo(cv6, 'Oi! Vi o anúncio e quero entender como a Maia funcionaria na minha empresa. (CM-CAR)', () => '<msg>Que bom que tu chamou! Eu sou a Maia, uma agência de marketing inteira numa IA.</msg><msg>Tu é o dono, sócio ou quem decide aí na empresa?</msg><visual>nenhum</visual><acao>nenhuma</acao><resumo>-</resumo>')
  const l6 = () => leads.find(l => String(l.whatsapp).endsWith('81230006'))
  confere(r.oferta === 'maia2027' && l6()?.qualificacao?.maia_funil === 'maia2027' && l6().utm_content === 'car' && l6().utm_source === 'meta', 'código (CM-CAR): funil maia2027 com origem car', l6())
  confere(evs('Lead', l6().id).length === 1 && evs('Lead', l6().id)[0].actionSource === 'chat', 'sem visita e sem clique do anúncio: Lead como chat', evs('Lead', l6().id))
  // apagou o texto pronto, mas o anúncio de clique pro WhatsApp mandou o referral (lib/oito/entrada.ts guarda na conversa)
  const { recebe } = await jiti.import(path.join(RAIZ, 'lib/oito/entrada.ts'))
  const ent = await recebe({ id: 'wamid.teste7', from: '5500051981230007', type: 'text', text: { body: 'Oi, quero saber mais' }, referral: { source_id: '120999000', source_type: 'ad', ctwa_clid: 'ARclidTeste7', headline: 'Contrata a Maia 2027' } }, 'Marta')
  const cv7 = await db.um('wa_conversas', { id: ent.cv.id })
  confere(cv7.rascunho?.referral?.source_id === '120999000' && cv7.rascunho.referral.ctwa_clid === 'ARclidTeste7', 'a entrada guarda o referral do anúncio na conversa', cv7.rascunho)
  roteiroIA = () => '<msg>Oi, Marta! Eu sou a Maia, uma agência de marketing inteira numa IA.</msg><msg>Tu é a dona, sócia ou quem decide aí na empresa?</msg><acao>nenhuma</acao><resumo>-</resumo>'
  r = await atendeConversa(cv7.id)
  const l7 = () => leads.find(l => String(l.whatsapp).endsWith('81230007'))
  const e7 = evs('Lead', l7()?.id)
  confere(r.oferta === 'maia2027' && l7()?.utm_content === 'car' && /120999000/.test(l7().campanha || ''), 'referral do Contrata a Maia sem o texto: entra no funil com a origem do anúncio', l7())
  confere(/ORIGEM: veio direto do anúncio pro WhatsApp/.test(pedidos.slice(-1)[0].pedido), 'o pedido avisa a IA que ele não viu a página')
  confere(e7.length === 1 && e7[0].actionSource === 'business_messaging' && e7[0].ctwaClid === 'ARclidTeste7', 'Lead pra Meta como conversa de WhatsApp com o ctwa_clid', e7)
  const rq7 = l7().qualificacao.maia_rastreio || {}
  confere(rq7.ad_id === '120999000' && rq7.ctwa_clid === 'ARclidTeste7' && rq7.canal === 'whatsapp_direto' && rq7.anuncio_titulo === 'Contrata a Maia 2027', 'maia_rastreio guarda o anúncio (ad_id, ctwa_clid, título)', rq7)
  const ent8 = await recebe({ id: 'wamid.teste8', from: '5500051981230008', type: 'text', text: { body: 'Oi' }, referral: { source_id: '120111222', source_type: 'ad', ctwa_clid: 'ARoutro', headline: 'Bolão da Virada' } }, 'Beto')
  roteiroIA = () => '<msg>Oi! Qual é a tua empresa e de que cidade?</msg><acao>nenhuma</acao><resumo>-</resumo>'
  r = await atendeConversa(ent8.cv.id)
  confere(r.oferta !== 'maia2027', 'referral de outro anúncio não entra no Contrata a Maia', r)
  process.env.MAIA2027_ADS = '120111222'
  const V2 = await jiti.import(path.join(RAIZ, 'lib/maia/vendedora.ts'))
  confere(V2.ehMaia2027({}, ['Oi'], { source_id: '120111222' }) === true && V2.ehMaia2027({}, ['Oi'], { source_id: '1' }) === false && V2.ehMaia2027({}, ['(CM-V1L-2k2g7s)']) === true && V2.ehMaia2027({}, ['oi (CM-CAR)']) === true, 'MAIA2027_ADS: o id do anúncio na lista também vale; códigos da página e do carrossel valem')
  delete process.env.MAIA2027_ADS
  console.log(`\n${ok} de ${n} conferências ok`)
  process.exit(ok === n ? 0 : 1)
}
process.exit(0)
