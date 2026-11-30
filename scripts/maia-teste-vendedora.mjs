// Maia: o teste da VENDEDORA da Maia no número da Maia (lib/maia/vendedora.ts, 24/11, doc do Guto "Maia vende a Maia").
// Modo local: o banco do número da Maia em .oito-local (OITO_LOCAL=1), o CRM da escola FALSO (globalThis.__maiaEscolaFake),
// a IA e a Meta simuladas (telefones 55000 não saem pra Meta). Nada toca banco nem WhatsApp de verdade.
// Uso: node scripts/maia-teste-vendedora.mjs
import fs from 'node:fs'
import path from 'node:path'
import { createJiti } from 'jiti'

const RAIZ = path.resolve(import.meta.dirname, '..')
fs.rmSync(path.join(RAIZ, '.oito-local'), { recursive: true, force: true })
Object.assign(process.env, { OITO_LOCAL: '1', MAIA_LOCAL: '1', MAIA_LOCAL_PASTA: '.maia-teste/vendedora', MAIA_SEM_AVISO: '1', ANTHROPIC_API_KEY: 'teste', MAIA_VENDEDORA_LIGADA: '1' })
fs.rmSync(path.join(RAIZ, '.maia-teste/vendedora'), { recursive: true, force: true })
process.chdir(RAIZ)

// ---------- o CRM da escola falso ----------
const leads = [], andamentos = [], pushes = []
globalThis.__maiaEscolaFake = {
  async achaLead(suf) { return leads.filter(l => String(l.whatsapp).endsWith(suf)).slice(-1)[0] || null },
  async criaLead(l) { const n = { id: 'L' + (leads.length + 1), codigo_turma: 'maiaquiz', ...l }; leads.push(n); return n },
  async atualizaLead(id, c) { Object.assign(leads.find(l => l.id === id), c) },
  async andamento(lead_id, texto, etapa) { andamentos.push({ lead_id, texto, etapa }) },
  async push(t, x) { pushes.push(t) },
  async leadsQuiz(desde, ate) { return leads.filter(l => l.codigo_turma === 'maiaquiz' && l.criado_em && l.criado_em >= desde && l.criado_em <= ate) },
}
// ---------- 30/11: a agenda do Rick falsa (lib/maia/ligacao-rick.ts) ----------
const agendaRick = { ocupados: [], criados: [], lig: [] }
globalThis.__maiaAgendaFake = {
  async ocupado(de, ate) { return [...agendaRick.ocupados, ...agendaRick.criados.map(c => ({ ini: Date.parse(c.inicio), fim: Date.parse(c.fim) }))] },
  async cria(ev) { const n = { id: 'EV' + (agendaRick.criados.length + 1), ...ev }; agendaRick.criados.push(n); return n },
  async ligacoes(de, ate) { return agendaRick.lig.filter(l => l.inicio >= de && l.inicio <= ate) },
}
// ---------- a IA simulada: responde conforme a última mensagem do dono ----------
const pedidos = []
let roteiroIA = null
globalThis.fetch = async (url, opts = {}) => {
  const u = new URL(String(url))
  if (u.host !== 'api.anthropic.com') throw new Error('fetch fora do roteiro: ' + url)
  const corpo = JSON.parse(opts.body)
  pedidos.push({ system: corpo.system, pedido: corpo.messages[0].content })
  const ult = (corpo.messages[0].content.match(/DONO DO NEGÓCIO: (.*)\n?/g) || []).slice(-1)[0] || ''
  let txt = roteiroIA ? roteiroIA(ult) : '<msg>Oi! Aqui é a Maia.</msg><acao>nenhuma</acao><resumo>teste</resumo>'
  return new Response(JSON.stringify({ content: [{ type: 'text', text: txt }] }), { status: 200, headers: { 'content-type': 'application/json' } })
}

let ok = 0, n = 0
const confere = (x, m, extra) => { n++; if (x) ok++; console.log((x ? '  ✔ ' : '  ✘ ') + m + (x || extra === undefined ? '' : ' → ' + JSON.stringify(extra).slice(0, 300))) }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true, moduleCache: true })
const { oitoDb: db } = await jiti.import(path.join(RAIZ, 'lib/oito/db.ts'))
const { atendeConversa } = await jiti.import(path.join(RAIZ, 'lib/oito/vendedor.ts'))
const V = await jiti.import(path.join(RAIZ, 'lib/maia/vendedora.ts'))

async function conversa(tel, nome) { return db.insere('wa_conversas', { telefone: tel, nome, fase: 'maia', modo: 'ia', ia_respostas: 0, rascunho: {} }) }
async function diz(cv, texto) { await db.insere('wa_msgs', { conversa_id: cv.id, autor: 'cliente', tipo: 'text', texto, status: 'recebido' }); await db.atualiza('wa_conversas', { id: cv.id }, { ultima_msg: texto }) }
const saidas = async (cv) => (await db.lista('wa_msgs', { conversa_id: cv.id }, { ordem: 'criado_em' })).filter(m => m.autor === 'ia')
const conv = async (cv) => db.um('wa_conversas', { id: cv.id })

console.log('Maia · teste da vendedora (modo local, CRM da escola falso, IA simulada)')

// 1. quem fez o quiz: a IA recebe o diagnóstico e o treinamento; o lead do quiz é o mesmo (não cria outro)
console.log('\n=== Fez o quiz e chamou')
leads.push({ id: 'Q1', nome: 'Silva', whatsapp: '19991234567', codigo_turma: 'maiaquiz', qualificacao: { maia_quiz: 'abc', produto: 'Maia', nicho: 'oficina', negocio: 'Auto Center Silva', cidade: 'Campinas', uf: 'SP', principal: 'Cliente novo que chega pelo anúncio', oportunidade_mes: 9000, ganho_anuncio_mes: 6000, pontos: [{ ponto: 'Cliente novo pelo anúncio', valor_mes: 6000 }] } })
const c1 = await conversa('5500019991234567', 'Silva')
await diz(c1, 'Oi! Fiz o diagnóstico da Maia pra Auto Center Silva, de Campinas/SP. Quero começar.')
roteiroIA = () => '<msg>Oi! Aqui é a Maia. Vi o diagnóstico da Auto Center Silva: o maior ganho foi cliente novo chegando pelo anúncio, uns R$ 6 mil por mês.</msg><msg>Quer que eu te explique como eu faço isso na prática?</msg><acao>nenhuma</acao><resumo>oficina em Campinas, quer entender</resumo>'
let r = await atendeConversa(c1.id)
const p0 = pedidos[0]
confere(r?.ok && r.lead_id === 'Q1' && leads.length === 1, 'achou o lead do quiz pelo telefone (não criou outro)', r)
confere(/DIAGNÓSTICO DO QUIZ:\s*\nNegócio: Auto Center Silva \(oficina mecânica\), Campinas\/SP/.test(p0.pedido) && /R\$\s6\.000/.test(p0.pedido) && /Cliente novo que chega pelo anúncio/.test(p0.pedido), 'a IA recebe o diagnóstico (negócio, cidade, ponto principal e os números)', p0.pedido.slice(0, 400))
confere(/R\$ 497/.test(p0.system) && /R\$ 797/.test(p0.system) && /Rick/.test(p0.system) && /Sem emoji/.test(p0.system) && /NUNCA:/.test(p0.system), 'o treinamento da Parte 2 vai inteiro (oferta R$ 497 e R$ 797, Rick, sem emoji, o que nunca fazer)')
confere((await saidas(c1)).length === 2 && leads[0].qualificacao.maia_etapa === 'conversando' && andamentos.some(a => a.lead_id === 'Q1' && /começou a conversar/.test(a.texto) && a.etapa === 'maia_conversando'), 'mandou as 2 mensagens; o lead vira "conversando" com andamento (etapa maia_conversando do funil)')

// 2. quer começar: avisa a equipe, etapa proposta, a IA segue ligada
console.log('\n=== Quer começar')
await diz(c1, 'Quero começar sim, de manhã pode ser')
roteiroIA = () => '<msg>Perfeito! Vou pedir pra equipe te mandar o link do 1º mês (R$ 497, já com a implantação) e combinar o dia da implantação por vídeo.</msg><acao>comecar</acao><periodo>manhã</periodo><resumo>Auto Center Silva, Campinas: quer começar</resumo>'
r = await atendeConversa(c1.id)
confere(r.acao === 'comecar' && leads[0].qualificacao.maia_etapa === 'proposta' && andamentos.some(a => /Quer começar \(manhã\)/.test(a.texto) && a.etapa === 'maia_proposta') && pushes.some(t => /quer começar/.test(t)), 'quer começar: etapa "proposta", andamento com o período e aviso pro time', { r, pushes })
confere((await conv(c1)).modo === 'ia', 'depois de "quer começar" a IA segue ligada (responde dúvida até a equipe mandar o link)')

// 3. chamou direto (sem quiz): cria o lead na turma maiaquiz e oferece o quiz
console.log('\n=== Chamou direto')
const c2 = await conversa('5500051988887777', 'Ótica Luz')
await diz(c2, 'Oi, vi o anúncio da Maia, como funciona?')
roteiroIA = () => '<msg>Oi! Aqui é a Maia. Qual é o seu negócio e em que cidade?</msg><msg>Se quiser, faça o diagnóstico de 1 minuto: www.carreiranodigital.com/maia/quiz/otica</msg><acao>nenhuma</acao><resumo>chamou direto</resumo>'
r = await atendeConversa(c2.id)
const novo = leads.find(l => l.id === r.lead_id)
confere(novo && novo.codigo_turma === 'maiaquiz' && novo.origem === 'whatsapp' && novo.qualificacao.origem === 'whatsapp_maia' && /chamou direto/.test(novo.negocio), 'chamou sem o quiz: cria o lead na turma maiaquiz (cai no funil da Maia)', novo)
confere(/Rio Grande do Sul/.test(pedidos.slice(-1)[0].system) && /HORÁRIOS LIVRES DO RICK/.test(pedidos.slice(-1)[0].pedido) && (await conv(c2)).rascunho.maia.lead_id === novo.id, '30/11: chamou direto (sem quiz) = funil regional (treinamento do RS + horários do Rick); a conversa guarda o lead', pedidos.slice(-1)[0].system.slice(0, 80))
r = await atendeConversa(c2.id)
confere(leads.length === 2, 'na 2ª resposta não cria outro lead')

// 4. RS: passa pra equipe e a IA para
console.log('\n=== RS e pedido de pessoa')
leads.push({ id: 'Q3', nome: 'Rui', whatsapp: '51977776666', qualificacao: { maia_quiz: 'x', nicho: 'oficina', negocio: 'Oficina do Rui', cidade: 'Lajeado', uf: 'RS', principal: 'Retomada', oportunidade_mes: 3000 } })
const c3 = await conversa('5500051977776666', 'Rui')
await diz(c3, 'Oi, fiz o diagnóstico')
roteiroIA = () => '<msg>Oi! Que bom que tu chamou. Me conta: quantas mensagens a oficina recebe por semana?</msg><acao>nenhuma</acao><resumo>Oficina do Rui, Lajeado/RS</resumo>'
r = await atendeConversa(c3.id)
confere(r.oferta === 'regional' && /Rio Grande do Sul/.test(pedidos.slice(-1)[0].system) && /R\$ 997/.test(pedidos.slice(-1)[0].system) && (await conv(c3)).modo === 'ia', '30/11: lead do RS (mesmo do quiz) vai pro funil regional, R$ 997, e a IA segue atendendo', r)
// 5. perdido com motivo
const c4 = await conversa('5500011955554444', 'Ana')
await diz(c4, 'Não tenho interesse, obrigado')
roteiroIA = () => '<msg>Tudo bem, obrigada por ter olhado. Se mudar de ideia, é só me chamar aqui.</msg><acao>perdido</acao><motivo>sem interesse</motivo><resumo>não quis</resumo>'
r = await atendeConversa(c4.id)
const l4 = leads.find(l => l.id === r.lead_id)
confere(l4.qualificacao.maia_etapa === 'perdido' && l4.qualificacao.maia_motivo_perda === 'sem interesse' && andamentos.some(a => /Perdido: sem interesse/.test(a.texto) && a.etapa === 'perda'), 'perdido: etapa e motivo no lead')

// 6. IA falhou: passa pra equipe; chave desligada: volta pra demonstração antiga
console.log('\n=== Falhas e chave')
const c5 = await conversa('5500011933332222', 'Beto')
await diz(c5, 'Oi')
roteiroIA = () => 'sem formato'
r = await atendeConversa(c5.id)
confere(r.erro && (await conv(c5)).modo === 'humano' && pushes.some(t => /falhou/.test(t)), 'a IA respondeu fora do formato: nada sai, passa pra equipe', r)
// 8. a rotina: chamar quem fez o quiz e não chamou (24/11, pedido do Guto) e a retomada 20 h / 3 dias / 6 dias
console.log('\n=== Rotina: quiz sem conversa e retomada')
const R = await jiti.import(path.join(RAIZ, 'lib/maia/vendedora-rotina.ts'))
const T0 = new Date('2026-11-25T13:00:00Z')   // 10h de Brasília, quarta
const hAtras = (h) => new Date(T0.getTime() - h * 3600e3).toISOString()
leads.push({ id: 'QZ1', nome: 'Carlos Lima', whatsapp: '5500011944443333', codigo_turma: 'maiaquiz', criado_em: hAtras(2), qualificacao: { maia_quiz: 'q1', nicho: 'oficina', negocio: 'Auto Lima', cidade: 'Santos', uf: 'SP', principal: 'Cliente novo que chega pelo anúncio', ganho_anuncio_mes: 5000 } })
leads.push({ id: 'QZ2', nome: 'Recente', whatsapp: '5500011944442222', codigo_turma: 'maiaquiz', criado_em: hAtras(0.05), qualificacao: { maia_quiz: 'q2', nicho: 'otica', negocio: 'Ótica Nova', uf: 'SP' } })
leads.push({ id: 'QZ3', nome: 'Gaúcho', whatsapp: '5500051944441111', codigo_turma: 'maiaquiz', criado_em: hAtras(3), qualificacao: { maia_quiz: 'q3', nicho: 'oficina', negocio: 'Oficina Sul', uf: 'RS' } })
leads.push({ id: 'QZ4', nome: 'Já Chamou', whatsapp: '5500011944440000', codigo_turma: 'maiaquiz', criado_em: hAtras(4), qualificacao: { maia_quiz: 'q4', nicho: 'otica', negocio: 'Ótica Ok', uf: 'SP' } })
const cJa = await conversa('5500011944440000', 'Já Chamou'); await diz(cJa, 'Oi, fiz o diagnóstico')
let rc = await R.chamaQuemNaoChamou(T0)
const cvQ = (await db.lista('wa_conversas', {})).find(c => c.telefone.endsWith('44443333'))
const msQ = cvQ ? await db.lista('wa_msgs', { conversa_id: cvQ.id }) : []
const qz1 = leads.find(l => l.id === 'QZ1')
confere(rc.length === 1 && rc[0].lead === 'QZ1' && cvQ && cvQ.fase === 'maia' && cvQ.modo === 'ia' && cvQ.rascunho.maia.lead_id === 'QZ1' && msQ.some(m => /Aqui é a Maia, a IA de marketing/.test(m.texto) && /[Quero saber]/.test(m.texto) && /Auto Lima/.test(m.texto) && /5\.000/.test(m.texto)) && qz1.qualificacao.maia_chamado_em, 'fez o quiz há 2 h e não chamou: a Maia chama com o modelo do diagnóstico (nome, negócio, ganho) e a conversa já aponta pro lead', { rc, msQ })
confere(!leads.find(l => l.id === 'QZ2').qualificacao.maia_chamado_em && !leads.find(l => l.id === 'QZ3').qualificacao.maia_chamado_em && leads.find(l => l.id === 'QZ4').qualificacao.maia_chamado_em === 'já tinha conversa', 'não chama: quem fez há menos de 5 min, quem é do RS, nem quem já escreveu')
leads.push({ id: 'QZ7', nome: 'Agora', whatsapp: '5500011944447777', codigo_turma: 'maiaquiz', criado_em: T0.toISOString(), qualificacao: { maia_quiz: 'q7', nicho: 'otica', negocio: 'Ótica Agora', uf: 'SP' } })
let r7 = await R.chamaQuemNaoChamou(T0, { soLead: 'QZ7' })
confere(Array.isArray(r7) && r7.length === 1 && r7[0].lead === 'QZ7' && r7[0].chamado, 'acabou de fazer o quiz: a Maia chama na hora (sem espera)', r7)
// 24/11: quiz às 20h30 ainda chama (janela do quiz até 21h); às 21h30 não chama e avisa o time 1x
leads.push({ id: 'QZ5', nome: 'Noite', whatsapp: '5500011944445555', codigo_turma: 'maiaquiz', criado_em: new Date('2026-11-25T23:20:00Z').toISOString(), qualificacao: { maia_quiz: 'q5', nicho: 'otica', negocio: 'Ótica Noite', uf: 'SP' } })
let rn = await R.chamaQuemNaoChamou(new Date('2026-11-25T23:30:00Z'), { soLead: 'QZ5' })
confere(Array.isArray(rn) && rn.length === 1 && rn[0].lead === 'QZ5' && rn[0].chamado, 'quiz às 20h20: a Maia chama às 20h30 (janela do quiz até 21h)', rn)
leads.push({ id: 'QZ6', nome: 'Tarde da noite', whatsapp: '5500011944446666', codigo_turma: 'maiaquiz', criado_em: new Date('2026-11-26T00:30:00Z').toISOString(), qualificacao: { maia_quiz: 'q6', nicho: 'otica', negocio: 'Ótica Tarde', uf: 'SP' } })
rn = await R.chamaQuemNaoChamou(new Date('2026-11-26T00:35:00Z'), { soLead: 'QZ6' })
const q6 = leads.find(l => l.id === 'QZ6').qualificacao
confere(Array.isArray(rn) && rn[0]?.chamado && q6.maia_chamado_em, 'quiz às 21h30: a Maia chama na hora (a chamada do quiz é 24 h)', { rn, q6 })
confere((await R.chamaQuemNaoChamou(new Date('2026-11-26T05:00:00Z'))).pulou === 'fora do horário', 'a varredura de hora em hora de madrugada não chama (só a chamada do quiz é 24 h)')
rc = await R.chamaQuemNaoChamou(T0)
confere(rc.length === 0, 'rodar de novo não chama de novo')
confere((await R.chamaQuemNaoChamou(new Date('2026-11-25T02:00:00Z'))).pulou === 'fora do horário', 'de madrugada não chama (quiz: das 9h às 21h)')
// retomada: Carlos não respondeu a chamada do quiz
const cv1 = () => db.um('wa_conversas', { id: cvQ.id })
let rr = await R.retomaVenda(new Date(T0.getTime() + 24 * 3600e3))
confere(Array.isArray(rr) && !rr.some(x => x.conversa === cvQ.id), '1 dia depois da chamada do quiz: sem a janela de 24 h aberta, não manda texto livre (espera os 3 dias)')
rr = await R.retomaVenda(new Date(T0.getTime() + 3 * 86400e3 + 3600e3))
confere(rr.some(x => x.conversa === cvQ.id && x.qual === '3d') && (await db.lista('wa_msgs', { conversa_id: cvQ.id })).some(m => /Aqui é a Maia de novo/.test(m.texto)), '3 dias: modelo de retomada', rr)
rr = await R.retomaVenda(new Date(T0.getTime() + 3 * 86400e3 + 7200e3))
confere(!rr.some(x => x.conversa === cvQ.id), 'não repete a de 3 dias')
rr = await R.retomaVenda(new Date(T0.getTime() + 6 * 86400e3 + 3600e3))
confere(rr.some(x => x.conversa === cvQ.id && x.qual === '6d') && qz1.qualificacao.maia_etapa === 'perdido' && qz1.qualificacao.maia_motivo_perda === 'não respondeu a retomada' && andamentos.some(a => a.lead_id === 'QZ1' && a.etapa === 'perda'), '6 dias: despedida e o lead vai pra Perda (não respondeu)', rr)
// respondeu depois da chamada: 20 h sem resposta à Maia → texto livre (janela aberta), e as marcas recomeçam
const cR = await conversa('5500011922221111', 'Rita')
await db.atualiza('wa_conversas', { id: cR.id }, { rascunho: { maia: { lead_id: 'Q1', venda: true } } })
await db.insere('wa_msgs', { conversa_id: cR.id, autor: 'cliente', tipo: 'text', texto: 'Quanto custa?', status: 'recebido', criado_em: new Date(T0.getTime() - 21 * 3600e3).toISOString() })
await db.insere('wa_msgs', { conversa_id: cR.id, autor: 'ia', tipo: 'texto', texto: 'O 1º mês é R$ 497...', status: 'enviado', criado_em: new Date(T0.getTime() - 20.5 * 3600e3).toISOString() })
rr = await R.retomaVenda(T0)
confere(rr.some(x => x.conversa === cR.id && x.qual === '20h') && (await db.lista('wa_msgs', { conversa_id: cR.id })).some(m => /Ficou alguma dúvida/.test(m.texto || '')), '20 h sem responder (janela aberta): texto livre da retomada', rr)
const cT = await conversa('5500011922220000', 'Time na conversa')
await db.atualiza('wa_conversas', { id: cT.id }, { rascunho: { maia: { lead_id: 'Q1' } } })
await db.insere('wa_msgs', { conversa_id: cT.id, autor: 'dono', tipo: 'texto', texto: 'Oi, aqui é o Rick', status: 'enviado', criado_em: new Date(T0.getTime() - 4 * 86400e3).toISOString() })
rr = await R.retomaVenda(new Date(T0.getTime() + 3600e3))
confere(!rr.some(x => x.conversa === cT.id), 'o time falou por último: a Maia não retoma por cima')

// 7. número do time (recebe os avisos) não vira lead nem é atendido
process.env.MAIA_AVISO_EQUIPE_WHATS = '5500051999997713'
const c6 = await conversa('5500051999997713', 'Time')
await diz(c6, 'Ver agora')
const nLeads = leads.length, nPed = pedidos.length
r = await atendeConversa(c6.id)
confere(r?.pulou === 'número do time' && leads.length === nLeads && pedidos.length === nPed && (await conv(c6)).fase === 'equipe' && (await conv(c6)).modo === 'humano', 'número do time: não cria lead, não chama a IA, sai da venda (fase equipe)', r)
// 29/11: chamou por OUTRO número com a mensagem pronta do quiz (Óticas Dixx: quiz pelo celular, chamou pelo fixo)
console.log('\n=== Chamou por outro número com a mensagem pronta')
const lp = V.leMensagemPronta('Oi! Fiz o diagnóstico da Maia pra Otica Dixx, de BrasÍlia/DF. O ponto principal deu: cliente novo que chega pelo anúncio (cerca de R$ 4.110 por mês). Quero começar.')
confere(lp && lp.negocio === 'Otica Dixx' && lp.uf === 'DF', 'lê o negócio e a UF da mensagem pronta', lp)
const lp2 = V.leMensagemPronta('Oi! Fiz o diagnóstico da Maia pra a oficina Raimundo Regis Araujo Da Silva, de Pacajus/CE. O ponto principal deu: cliente novo que chega pelo anúncio (cerca de R$ 6.000 por mês). Quero começar.')
confere(lp2 && lp2.negocio === 'Raimundo Regis Araujo Da Silva' && lp2.uf === 'CE', 'tira o "a oficina" do começo', lp2)
leads.push({ id: 'Q9', nome: 'Orlando', whatsapp: '5561991387437', codigo_turma: 'maiaquiz', criado_em: new Date().toISOString(), negocio: 'Maia · ótica: Otica Dixx (BrasÍlia/DF)', qualificacao: { maia_quiz: 'x9', produto: 'Maia', nicho: 'otica', negocio: 'Otica Dixx', cidade: 'Brasília', uf: 'DF', principal: 'Cliente novo que chega pelo anúncio', oportunidade_mes: 4110, pontos: [] } })
const antes9 = leads.length
const c9 = await conversa('5500061333525217', 'Óticas Dixx')
await diz(c9, 'Oi! Fiz o diagnóstico da Maia pra Otica Dixx, de BrasÍlia/DF. O ponto principal deu: cliente novo que chega pelo anúncio (cerca de R$ 4.110 por mês). Quero começar.')
roteiroIA = () => '<msg>Oi!</msg><acao>nenhuma</acao><resumo>ótica em Brasília</resumo>'
pedidos.length = 0
const r9 = await V.atendeVenda(c9.id)
confere(r9?.lead_id === 'Q9' && leads.length === antes9, 'achou o lead do quiz pelo negócio (não criou lead novo)', r9)
confere(/Otica Dixx/.test(pedidos[0]?.pedido || '') && /Ponto principal/.test(pedidos[0]?.pedido || ''), 'a IA recebe o diagnóstico do quiz', (pedidos[0]?.pedido || '').slice(0, 200))
confere(/preço completo/.test(pedidos[0]?.system || '') && /R\$ 797/.test(pedidos[0]?.system || ''), 'o treinamento manda explicar o preço completo antes do link')

// ---------- 30/11: o funil regional e a agenda do Rick ----------
console.log('\n=== Funil regional: horários do Rick')
const L = await jiti.import(path.join(RAIZ, 'lib/maia/ligacao-rick.ts'))
// segunda 30/11 13h (BRT): hoje a partir das 15h, terça 01/12 e quarta 02/12; terça das 10h às 11h ocupada
agendaRick.ocupados = [{ ini: Date.parse('2026-12-01T10:00:00-03:00'), fim: Date.parse('2026-12-01T11:00:00-03:00') }]
let hs = await L.horariosLivres(new Date('2026-11-30T13:00:00-03:00'))
const tem = (iso) => hs.some(h => h.inicio === new Date(iso).toISOString())
confere(!tem('2026-11-30T14:00:00-03:00') && tem('2026-11-30T15:00:00-03:00'), 'só oferece horário com 2 h de antecedência (13h → a partir das 15h)', hs.slice(0, 3))
confere(tem('2026-12-01T09:00:00-03:00') && !tem('2026-12-01T10:00:00-03:00') && !tem('2026-12-01T11:00:00-03:00') && tem('2026-12-01T14:00:00-03:00'), 'não bate em compromisso do Rick (terça 10h–11h tira 10h e 11h)', hs.filter(h => h.inicio.startsWith('2026-12-01')).map(h => h.rotulo))
confere(tem('2026-12-02T17:00:00-03:00') && !hs.some(h => h.inicio >= '2026-12-03'), 'vai até o 2º dia útil (quarta) e não passa', hs.slice(-1))
confere(hs.find(h => h.inicio === new Date('2026-12-01T14:00:00-03:00').toISOString())?.rotulo === 'amanhã, terça (01/12), às 14h', 'o rótulo fala como gente ("amanhã, terça (01/12), às 14h")', hs.map(h => h.rotulo).slice(0, 5))
hs = await L.horariosLivres(new Date('2026-12-04T18:30:00-03:00'))
confere(hs[0]?.inicio === new Date('2026-12-07T09:00:00-03:00').toISOString() && !hs.some(h => /sábado|domingo/.test(h.rotulo)) && hs.every(h => h.inicio < '2026-12-09'), 'sexta à noite: pula o fim de semana (segunda e terça)', hs.slice(0, 2))
hs = await L.horariosLivres(new Date('2026-12-23T08:00:00-03:00'))
confere(!hs.some(h => /24\/12|25\/12/.test(h.rotulo)) && hs.some(h => /28\/12/.test(h.rotulo)), 'pula 24 e 25/12', hs.map(h => h.rotulo).slice(-2))
agendaRick.ocupados = []

console.log('\n=== Funil regional: marca a ligação')
const c10 = await conversa('5500051981112222', 'Marcelo')
await diz(c10, 'Oi! Vi o anúncio das férias do time. Como funciona?')
let horarioEscolhido = ''
roteiroIA = () => '<msg>Oi! Aqui é a Maia. Qual é a tua empresa e de que cidade?</msg><acao>nenhuma</acao><negocio>Loja de calçados Passo Firme</negocio><cidade>Lajeado</cidade><uf>RS</uf><resumo>loja de calçados em Lajeado</resumo>'
r = await atendeConversa(c10.id)
const l10 = leads.find(l => l.id === r.lead_id)
confere(r.oferta === 'regional' && l10.qualificacao.maia_oferta === 'regional' && l10.qualificacao.maia_qualif.negocio === 'Loja de calçados Passo Firme' && l10.qualificacao.cidade === 'Lajeado' && l10.qualificacao.uf === 'RS', 'guarda no card o que ele contou (empresa, cidade, UF)', l10.qualificacao)
await diz(c10, 'Amanhã 14h30 pode ser. Minha esposa pode participar?')
roteiroIA = (ult) => {
  const ped = pedidos.slice(-1)[0]?.pedido || ''
  horarioEscolhido = (ped.match(/\[(\d{4}-[^\]]+)\]/) || [])[1] || ''
  return `<msg>Claro, quanto mais quem decide junto, melhor. Confirmado, o Rick liga neste número.</msg><acao>ligacao</acao><horario>[${horarioEscolhido}]</horario><nota>quente</nota><instagram>@passofirme.calcados</instagram><msgs_semana>umas 80</msgs_semana><decide>ele e a esposa</decide><resumo>loja de calçados, time de férias 23/12</resumo>`
}
const pushes10 = pushes.length
r = await atendeConversa(c10.id)
const ev = agendaRick.criados.slice(-1)[0]
confere(r.acao === 'ligacao' && r.ligacao === horarioEscolhido && ev && ev.inicio === horarioEscolhido && Date.parse(ev.fim) - Date.parse(ev.inicio) === 15 * 60e3, 'marca 15 min na agenda do Rick no horário escolhido', { r, ev })
confere(/Ligação Maia · Marcelo/.test(ev.titulo) && /Passo Firme/.test(ev.titulo) && /Ligar para 5500051981112222/.test(ev.descricao) && /@passofirme\.calcados/.test(ev.descricao) && /Nota: quente/.test(ev.descricao) && ev.lead_id === l10.id, 'o compromisso tem quem, o fone, a nota, o @ e o lead', ev)
confere(l10.qualificacao.maia_etapa === 'reuniao' && l10.qualificacao.maia_ligacao?.evento_id === ev.id && l10.qualificacao.maia_nota === 'quente' && andamentos.some(a => a.lead_id === l10.id && /Ligação marcada com o Rick/.test(a.texto) && a.etapa === 'maia_reuniao'), 'o card vai pra "Reunião com o Rick", com a ligação e a nota', l10.qualificacao)
confere(pushes.slice(pushes10).some(t => /ligação marcada/.test(t)), 'avisa o Rick (e o time) na hora', pushes.slice(pushes10))
confere(/LIGAÇÃO JÁ MARCADA/.test((await (async () => { await diz(c10, 'Valeu!'); roteiroIA = () => '<msg>Até amanhã!</msg><acao>nenhuma</acao><resumo>-</resumo>'; await atendeConversa(c10.id); return pedidos.slice(-1)[0].pedido })())), 'na conversa seguinte a IA sabe que a ligação já está marcada (não marca outra)')

console.log('\n=== Funil regional: horário ocupado e fora do RS')
const c11 = await conversa('5500051983334444', 'Jair')
await diz(c11, 'pode ser amanhã 17 e 30')
roteiroIA = () => '<msg>Fechado: amanhã às 17h30, o Rick liga neste número.</msg><acao>ligacao</acao><horario>2026-01-01T20:30:00.000Z</horario><nota>morno</nota><resumo>oficina em Estrela</resumo>'
const antesEv = agendaRick.criados.length
r = await atendeConversa(c11.id)
const s11 = (await saidas(c11)).slice(-1)[0]?.texto || ''
confere(agendaRick.criados.length === antesEv && r.acao === 'nenhuma' && /acabou de ser ocupado/.test(s11) && !/Fechado/.test(s11), 'horário fora da lista: não marca, não confirma e oferece 2 horários livres de verdade', { r, s11 })
const c12 = await conversa('5500011977778888', 'Bia')
await diz(c12, 'Oi, tenho uma ótica em Campinas')
roteiroIA = () => '<msg>Pra empresas de fora do RS eu funciono online. Me conta: é oficina, ótica ou outro ramo?</msg><acao>fora_rs</acao><cidade>Campinas</cidade><uf>SP</uf><resumo>ótica em Campinas</resumo>'
r = await atendeConversa(c12.id)
const l12 = leads.find(l => l.id === r.lead_id)
await diz(c12, 'ótica')
roteiroIA = () => '<msg>Faça o diagnóstico de 1 minuto: www.carreiranodigital.com/maia/quiz/otica</msg><acao>nenhuma</acao><resumo>ótica em Campinas</resumo>'
await atendeConversa(c12.id)
confere(l12.qualificacao.maia_oferta === 'online' && l12.qualificacao.uf === 'SP' && /^Você é a Maia/.test(pedidos.slice(-1)[0].system), 'fora do RS: vira a oferta online e a próxima resposta já usa o treinamento de antes (R$ 497 + R$ 797)', l12.qualificacao)

console.log('\n=== Prazo, lembrete e o número do Rick')
confere(/até quinta, 17\/12/.test(V.REGRAS_REGIONAL(new Date('2026-12-10T12:00:00Z'))) && /libera os acessos/.test(V.REGRAS_REGIONAL(new Date('2026-12-10T12:00:00Z'))), 'até 17/12 o prazo real vai com "assina e libera os acessos"')
confere(!/até quinta, 17\/12/.test(V.REGRAS_REGIONAL(new Date('2026-12-18T12:00:00Z'))) && /3 dias úteis depois que ele libera/.test(V.REGRAS_REGIONAL(new Date('2026-12-18T12:00:00Z'))), 'depois de 17/12 o prazo troca sozinho (3 dias úteis depois dos acessos)')
agendaRick.lig = [{ id: 'LG1', inicio: new Date('2026-12-01T14:00:00-03:00').toISOString(), titulo: 'Ligação Maia · Marcelo · Passo Firme', descricao: 'Ligar para 5551...', lead_id: 'x' }]
const lem1 = await L.lembraLigacoes(new Date('2026-12-01T13:00:00-03:00'))
const lem2 = await L.lembraLigacoes(new Date('2026-12-01T13:30:00-03:00'))
const lem0 = await L.lembraLigacoes(new Date('2026-12-01T10:00:00-03:00'))
confere(lem1 === 1 && lem2 === 0 && lem0 === 0, 'lembra o Rick uma vez, na rodada da hora antes da ligação', { lem1, lem2, lem0 })
const c13 = await conversa('5551981260498', 'Rick')
await diz(c13, 'Ver agora')
const nL = leads.length
r = await atendeConversa(c13.id)
confere(r?.pulou === 'número do time' && leads.length === nL && (await conv(c13)).fase === 'equipe', 'o número do Rick é do time: não vira lead nem recebe a vendedora', r)

process.env.MAIA_VENDEDORA_LIGADA = ''
confere(V.vendedoraLigada() === false, 'sem MAIA_VENDEDORA_LIGADA=1 a vendedora fica desligada (segue a demonstração antiga)')

console.log(`\n${ok}/${n} ok`)
process.exit(ok === n ? 0 : 1)
