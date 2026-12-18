// Maia: o teste do RESULTADO DA LIGAÇÃO (18/12, lib/maia/ligacao-rick.ts): a pergunta pro vendedor depois da ligação e as
// respostas dele (1 fechou · 2 pensar · 3 não atendeu · 4 não quer) no WhatsApp da Maia.
// Tudo em memória ou na pasta própria .maia-teste/resultado-ligacao (o banco local do Oito fica em
// .maia-teste/resultado-ligacao/.oito-local; NÃO mexe na .oito-local da raiz). CRM da escola, agenda e o envio pro vendedor
// são falsos; os leads têm telefone 55000 (nada sai pra Meta).
// Uso: node scripts/maia-teste-resultado-ligacao.mjs
import fs from 'node:fs'
import path from 'node:path'
import { createJiti } from 'jiti'

const RAIZ = path.resolve(import.meta.dirname, '..')
const PASTA = path.join(RAIZ, '.maia-teste', 'resultado-ligacao')
fs.rmSync(PASTA, { recursive: true, force: true })   // só a pasta deste teste
fs.mkdirSync(PASTA, { recursive: true })
delete process.env.MAIA_MATEUS_WHATS
Object.assign(process.env, { OITO_LOCAL: '1', MAIA_LOCAL: '1', MAIA_LOCAL_PASTA: '.', MAIA_SEM_AVISO: '1', MAIA_VENDEDORA_LIGADA: '1', MAIA_GUTO_WHATS: '5551999990000', ANTHROPIC_API_KEY: 'teste' })
process.chdir(PASTA)   // o banco local do Oito (lib/oito/db.ts) usa process.cwd()/.oito-local

const leads = [], andamentos = []
globalThis.__maiaEscolaFake = {
  async achaLead(suf) { return leads.filter(l => String(l.whatsapp).endsWith(suf)).slice(-1)[0] || null },
  async criaLead(l) { const n = { id: 'L' + (leads.length + 1), ...l }; leads.push(n); return n },
  async atualizaLead(id, c) { Object.assign(leads.find(l => l.id === id), JSON.parse(JSON.stringify(c))) },
  async andamento(lead_id, texto, etapa) { andamentos.push({ lead_id, texto, etapa }) },
  async push() {},
  async leadsQuiz() { return [] },
}
const eventos = []
globalThis.__maiaAgendaFake = {
  async ocupado(de, ate, uid) { return eventos.filter(c => !uid || c.usuario_id === uid).map(c => ({ ini: Date.parse(c.inicio), fim: Date.parse(c.fim) })) },
  async cria(ev) { const n = { id: 'EV' + (eventos.length + 1), ...ev }; eventos.push(n); return n },
  async ligacoes(de, ate) { return eventos.filter(l => l.inicio >= de && l.inicio <= ate) },
}
const enviados = []   // o que foi pro vendedor (ou pro Guto)
let nWamid = 0
globalThis.__maiaAvisoVendedorFake = async (v, titulo, texto) => { const wamid = 'wamid.V' + (++nWamid); enviados.push({ para: v.nome, whatsapp: v.whatsapp, titulo, texto, wamid }); return { ok: true, wamid } }
globalThis.fetch = async (url) => { throw new Error('fetch fora do teste: ' + url) }

let ok = 0, n = 0
const confere = (x, m, extra) => { n++; if (x) ok++; console.log((x ? '  ✔ ' : '  ✘ ') + m + (x || extra === undefined ? '' : ' → ' + JSON.stringify(extra).slice(0, 500))) }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true, moduleCache: true })
const { oitoDb: db } = await jiti.import(path.join(RAIZ, 'lib/oito/db.ts'))
const L = await jiti.import(path.join(RAIZ, 'lib/maia/ligacao-rick.ts'))

const RICK_W = '5551981260498', MATEUS_W = '5551995054548', GUTO_W = '5551999990000'
const br = (s) => new Date(s + ':00-03:00')
let seq = 0
function ligacao(quando, quem, nome, empresa, opc = {}) {
  seq++
  const fone = '55000519812300' + String(seq).padStart(2, '0')
  const lead = { id: 'L' + seq, nome, whatsapp: fone, qualificacao: { maia_funil: 'maia2027', maia_etapa: 'reuniao', maia_rastreio: { lead_meta_em: '2026-12-20T10:00:00.000Z', ligacao_em: br(quando).toISOString() } } }
  leads.push(lead)
  const ini = br(quando).toISOString(), fim = new Date(Date.parse(ini) + 20 * 60e3).toISOString()
  const ev = { id: 'EV' + seq, inicio: ini, fim, usuario_id: quem === 'mateus' ? L.MATEUS.id : L.RICK.id, lead_id: lead.id,
    titulo: `Ligação Maia · ${nome} · Contrata a Maia 2027 · ${empresa} (Lajeado)`, descricao: `Ligar para ${fone} (20 min). Marcada pela Maia no WhatsApp.\n#CONTRATAMAIA Empresa: ${empresa}` }
  eventos.push(ev)
  return { ev, lead, fone }
}
const doLead = (l) => leads.find(x => x.id === l.id)
const ultimaPara = (quem) => enviados.filter(e => e.para === quem).slice(-1)[0]
const pergunta = (ev) => enviados.find(e => /^Como foi a ligação/.test(e.texto) && e.texto.includes(L.textoPerguntaResultado(ev).slice(20, 45)))

console.log('Maia · teste do resultado da ligação (modo local, nada sai pra Meta)')

// ---------- 1) a pergunta: hora certa, uma vez só, vendedor certo ----------
console.log('\n=== 1) A pergunta depois da ligação')
const a = ligacao('2026-12-22T10:00', 'rick', 'Paulo', 'Imobiliária Casa Certa')
let q = await L.perguntaResultadoLigacoes(br('2026-12-22T10:30'))
confere(q === 0 && enviados.length === 0, 'terminou há 10 min (10h20): ainda não pergunta', { q, enviados })
q = await L.perguntaResultadoLigacoes(br('2026-12-22T10:40'))
const pA = enviados[0]
confere(q === 1 && pA?.para === 'Rick', 'terminou há 20 min: pergunta pro Rick (antes de 23/12 quem liga é o Rick)', enviados)
confere(pA?.texto === 'Como foi a ligação com Paulo (Imobiliária Casa Certa (Lajeado), 10h)? Responde com o número: 1 fechou a reserva · 2 vai pensar · 3 não atendeu · 4 não quer', 'o texto da pergunta', pA?.texto)
q = await L.perguntaResultadoLigacoes(br('2026-12-22T11:40'))
confere(q === 0 && enviados.length === 1, 'na próxima rodada não pergunta de novo', enviados.length)

const velha = ligacao('2026-12-21T09:00', 'rick', 'Sérgio', 'Oficina Velha')
q = await L.perguntaResultadoLigacoes(br('2026-12-22T12:40'))
confere(q === 0 && !enviados.some(e => e.texto.includes('Sérgio')), 'ligação de mais de 24 h (21/12 9h): não pergunta', enviados.slice(1))

const m = ligacao('2026-12-28T15:00', 'mateus', 'Carla', 'Clínica Sorriso')
q = await L.perguntaResultadoLigacoes(br('2026-12-28T15:50'))
const pM = enviados.slice(-1)[0]
confere(q === 1 && pM?.para === 'Mateus' && pM?.whatsapp === MATEUS_W, 'ligação de 28/12 (férias do Rick): pergunta pro Mateus, no WhatsApp da escola', pM)

// ---------- 2) as respostas ----------
console.log('\n=== 2) As respostas do vendedor')
const b1 = ligacao('2026-12-22T14:00', 'rick', 'Ana', 'Loja da Ana')        // 1 fechou
const b2 = ligacao('2026-12-22T14:30', 'rick', 'Bruno', 'Mercado Bruno')    // 2 pensar
const b3 = ligacao('2026-12-22T15:00', 'rick', 'Cris', 'Pet Cris')          // 3 não atendeu (janela aberta)
const b4 = ligacao('2026-12-22T15:30', 'rick', 'Davi', 'Auto Davi')         // 4 não quer
const b5 = ligacao('2026-12-22T16:00', 'rick', 'Eva', 'Ótica Eva')          // 3 não atendeu (janela fechada)
const agora = br('2026-12-22T17:00')
q = await L.perguntaResultadoLigacoes(agora)
confere(q === 5, 'as 5 ligações da tarde: 5 perguntas pro Rick', q)
const wam = (x) => pergunta(x.ev)?.wamid
const responde = (from, texto, ctx, quando = agora) => L.respostaResultadoVendedor({ from, ...(ctx ? { context: { id: ctx } } : {}) }, texto, { agora: quando })

// número de fora
confere(await responde('5551912345678', '1', wam(b1)) === false, 'número que não é do time: não é pra cá')
// inválida
let r = await responde(RICK_W, 'talvez', wam(b1))
confere(r === true && /Responde com 1, 2, 3 ou 4/.test(ultimaPara('Rick').texto) && /Ana/.test(ultimaPara('Rick').texto), 'resposta inválida: pede 1, 2, 3 ou 4 de novo', ultimaPara('Rick'))
confere(!doLead(b1.lead).qualificacao.maia_rastreio.ligacao_resultado, 'inválida não grava nada')

// 1 fechou
r = await responde(RICK_W, '1', wam(b1))
let ql = doLead(b1.lead).qualificacao
confere(r && ql.maia_etapa === 'proposta' && ql.maia_rastreio.ligacao_resultado?.resultado === 'fechou' && ql.maia_rastreio.ligacao_resultado.por === 'Rick' && ql.maia_rastreio.ligacao_resultado.em === agora.toISOString(), '1: fechou → etapa proposta e ligacao_resultado { fechou, Rick, em }', ql)
confere(ql.maia_rastreio.lead_meta_em === '2026-12-20T10:00:00.000Z' && !!ql.maia_rastreio.ligacao_em && ql.maia_funil === 'maia2027', 'mescla: lead_meta_em, ligacao_em e o resto da qualificação ficaram', ql)
confere(ultimaPara('Rick').texto === 'Anotado. Quando o Pix cair eu marco como ganho.' && andamentos.some(x => x.lead_id === b1.lead.id && /fechou a reserva/.test(x.texto) && x.etapa === 'maia_proposta'), '1: responde "Anotado. Quando o Pix cair..." e grava o andamento (etapa maia_proposta)', { u: ultimaPara('Rick'), andamentos: andamentos.filter(x => x.lead_id === b1.lead.id) })
confere(await responde(RICK_W, '2', wam(b1)) === false, 'depois de gravada, a mesma pergunta não é mais pendente')

// 2 pensar + data
r = await responde(RICK_W, '2 vai pensar', wam(b2))
ql = doLead(b2.lead).qualificacao
confere(r && ql.maia_rastreio.ligacao_resultado?.resultado === 'pensar' && ql.maia_etapa === 'reuniao' && /Quando retomo com ele\? \(ex\.: amanhã, sexta, 05\/01\)/.test(ultimaPara('Rick').texto), '2: grava pensar (etapa fica) e pergunta quando retomar', { ql, u: ultimaPara('Rick') })
r = await responde(RICK_W, 'ele disse que ia conversar com o sócio dele e me retornava depois disso, beleza então', null)
confere(r === false, 'mensagem comprida sem data e sem citar: não é pra cá (a pergunta da data continua esperando)')
r = await responde(RICK_W, 'xyz', null)
confere(r === true && /Não entendi a data/.test(ultimaPara('Rick').texto), 'data que não entendeu: pede de novo', ultimaPara('Rick'))
r = await responde(RICK_W, 'sexta', null)
ql = doLead(b2.lead).qualificacao
confere(r && ql.maia_rastreio.ligacao_resultado?.retomar_em === new Date('2026-12-25T09:00:00-03:00').toISOString() && ql.maia_rastreio.ligacao_resultado.resultado === 'pensar' && /sexta, 25\/12/.test(ultimaPara('Rick').texto), '"sexta" → retomar_em 25/12 9h e confirma pro Rick', { r: ql.maia_rastreio.ligacao_resultado, u: ultimaPara('Rick') })
const antesRet = enviados.length
confere(await L.lembraRetomadas(br('2026-12-25T08:00')) === 0, 'antes das 9h do dia não lembra')
const nRet = await L.lembraRetomadas(br('2026-12-25T10:00'))
const ret = enviados.slice(antesRet)
confere(nRet === 1 && ret.length === 1 && ret[0].para === 'Mateus' && /Hoje é dia de retomar com Bruno/.test(ret[0].texto), 'no dia 25/12 (escala: Mateus) lembra o vendedor da vez de retomar', ret)
confere(await L.lembraRetomadas(br('2026-12-25T11:00')) === 0, 'lembra uma vez só')

// 3 não atendeu, janela aberta
await db.insere('wa_conversas', { telefone: b3.fone, nome: 'Cris', fase: 'maia', modo: 'ia', janela_ate: '2099-01-01T00:00:00.000Z', rascunho: {} })
r = await responde(RICK_W, 'não atendeu', wam(b3))
ql = doLead(b3.lead).qualificacao
const cv3 = await db.um('wa_conversas', { telefone: b3.fone })
const msg3 = (await db.lista('wa_msgs', { conversa_id: cv3.id })).filter(x => x.autor === 'ia').map(x => x.texto)
confere(r && ql.maia_rastreio.ligacao_resultado?.resultado === 'nao_atendeu' && ql.maia_etapa === 'reuniao', '3: grava não atendeu (etapa fica)', ql)
confere(msg3.length === 1 && /^Oi, Cris! O Rick tentou te ligar e não conseguiu falar contigo\. Vamos remarcar\? Tenho .+ ou .+\. Qual fica melhor pra ti\?$/.test(msg3[0]), '3: a Maia chama o lead pra remarcar com 2 horários livres', msg3)
confere(/com o Mateus/.test(msg3[0] || ''), '3: os horários de 23/12 em diante dizem que quem liga é o Mateus', msg3)
confere(ultimaPara('Rick').texto === 'Anotado, chamei ele pra remarcar.', '3: responde "Anotado, chamei ele pra remarcar."', ultimaPara('Rick'))

// 3 não atendeu, janela fechada
await db.insere('wa_conversas', { telefone: b5.fone, nome: 'Eva', fase: 'maia', modo: 'ia', janela_ate: '2020-01-01T00:00:00.000Z', rascunho: {} })
r = await responde(RICK_W, '3', wam(b5))
const cv5 = await db.um('wa_conversas', { telefone: b5.fone })
confere(r && doLead(b5.lead).qualificacao.maia_rastreio.ligacao_resultado?.resultado === 'nao_atendeu' && !(await db.lista('wa_msgs', { conversa_id: cv5.id })).length && /janela de 24 h/.test(ultimaPara('Rick').texto), '3 com a janela de 24 h fechada: não manda nada pro lead e avisa o vendedor', ultimaPara('Rick'))

// 4 não quer
r = await responde(RICK_W, '4', wam(b4))
ql = doLead(b4.lead).qualificacao
confere(r && ql.maia_etapa === 'perdido' && ql.maia_motivo_perda === 'não quis na ligação' && ql.maia_rastreio.ligacao_resultado?.resultado === 'nao_quer' && ultimaPara('Rick').texto === 'Anotado.' && andamentos.some(x => x.lead_id === b4.lead.id && x.etapa === 'perda'), '4: perdido, motivo "não quis na ligação", andamento (perda) e "Anotado."', ql)

// sem citar: a última pendente do vendedor; Guto só citando
console.log('\n=== 3) Sem citar a pergunta, e o Guto')
confere(await responde(GUTO_W, '1', null) === false, 'Guto sem citar: não é pra cá (o "1" dele segue pro prêmio/pauta)')
r = await responde(RICK_W, '1', null)
ql = doLead(a.lead).qualificacao
confere(r && ql.maia_rastreio.ligacao_resultado?.resultado === 'fechou', 'Rick sem citar: vale pra última pergunta pendente dele (a do Paulo, a única que sobrou)', ql)
const pMw = pM.wamid
r = await responde(GUTO_W, '4', pMw, br('2026-12-28T16:00'))
ql = doLead(m.lead).qualificacao
confere(r && ql.maia_rastreio.ligacao_resultado?.resultado === 'nao_quer' && ql.maia_rastreio.ligacao_resultado.por === 'Guto', 'Guto citando a pergunta do Mateus: grava, por Guto', ql)
confere(await responde(MATEUS_W, '1', null, br('2026-12-28T16:05')) === false, 'Mateus sem pendente: não é pra cá')

// esperando a data de uma e chega um "1" sem citar com outra pergunta aberta: o "1" vale pra outra; a data, pra primeira
const d1 = ligacao('2026-12-22T09:00', 'rick', 'Gil', 'Padaria Gil'), d2 = ligacao('2026-12-22T09:30', 'rick', 'Hugo', 'Farmácia Hugo')
const ag2 = br('2026-12-22T10:30')
await L.perguntaResultadoLigacoes(ag2)
await responde(RICK_W, '2', pergunta(d1.ev)?.wamid, ag2)
r = await responde(RICK_W, '1', null, ag2)
confere(r && doLead(d2.lead).qualificacao.maia_rastreio.ligacao_resultado?.resultado === 'fechou' && !doLead(d1.lead).qualificacao.maia_rastreio.ligacao_resultado?.retomar_em, '"1" sem citar com a data pendente: vai pra outra pergunta aberta', doLead(d2.lead).qualificacao)
r = await responde(RICK_W, 'amanhã', null, ag2)
confere(r && doLead(d1.lead).qualificacao.maia_rastreio.ligacao_resultado?.retomar_em === new Date('2026-12-23T09:00:00-03:00').toISOString(), '"amanhã" → retomar_em 23/12 9h na primeira', doLead(d1.lead).qualificacao.maia_rastreio)

// a pergunta não sai se o resultado já foi gravado pelo painel
const c = ligacao('2026-12-23T10:00', 'mateus', 'Fábio', 'Bar do Fábio')
await L.registraResultadoLigacao(c.ev, 'fechou', 'Nando', { agora: br('2026-12-23T10:25'), via: 'painel' })
const antesP = enviados.length
q = await L.perguntaResultadoLigacoes(br('2026-12-23T11:00'))
confere(q === 0 && enviados.length === antesP && doLead(c.lead).qualificacao.maia_rastreio.ligacao_resultado.por === 'Nando', 'gravado pelo painel antes da rotina: não pergunta', { q })

console.log(`\n${ok}/${n} conferências passaram`)
process.exit(ok === n ? 0 : 1)
