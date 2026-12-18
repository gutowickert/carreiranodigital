// Maia: o funil de vendas de cada negócio (03/11). Toda venda é medida aqui dentro:
// cada contato vira um lead, anda de etapa, e termina em GANHO (com valor) ou PERDIDO (com motivo).
// Quem mexe: a Maia (atendendo o cliente ou quando o dono conta "fechei com a Ana"), a equipe pelo painel, e o follow-up automático.
import { maiaDb as db } from './db'
import { fone } from '@/lib/oito/wa'
import { podeFalar } from './horario'

export const ETAPAS = ['novo', 'conversando', 'interessado', 'proposta', 'ganho', 'perdido'] as const
export type Etapa = typeof ETAPAS[number]
type Autor = 'maia' | 'dono' | 'equipe'

// follow-up: quem parou de responder recebe até 3 retomadas; sem resposta depois disso, vira perdido.
// 12/11 (estudo dos 4 CRMs): a 1ª retomada em até 24 h teve 83% de resposta na Wood (depois de 1 dia, de 19% a 26%) e,
// na escola, 48% entre 6 e 24 h. No máximo 3 (10+ retomadas: 0% de venda)
// 13/11 (Guto): 1ª com ~20 h, 2ª com 3 dias e 3ª com 6 dias (antes 18 h, 2 e 5 dias). A 1ª tem que sair DENTRO das 24 h da última
// mensagem do cliente: aí vai o texto escrito pela Maia (canal.ts, janela_ate); depois das 24 h o WhatsApp só aceita o modelo
// aprovado (maia_retomada), que é pago e genérico. A 3ª é a despedida (atendente.ts, textoRetomada)
export const FOLLOWUP_DIAS = [0.83, 3, 6]
const ABERTAS: Etapa[] = ['novo', 'conversando', 'interessado', 'proposta']
const dias = (n: number) => new Date(Date.now() + n * 86400e3).toISOString()

async function marca(lead: any, tipo: string, autor: Autor, extra: any = {}) {
  await db.insere('lead_eventos', { negocio_id: lead.negocio_id, lead_id: lead.id, tipo, autor, ...extra })
}

// acha pelo telefone, ou pelo nome (quando o dono conta "fechei com a Ana" sem telefone)
export async function achaLead(negocio_id: string, q: { telefone?: string | null; nome?: string | null; id?: string | null }) {
  if (q.id) return db.um('leads', { id: q.id, negocio_id })
  if (q.telefone) { const l = await db.um('leads', { negocio_id, telefone: fone(q.telefone) }); if (l) return l }
  if (q.nome) {
    const n = q.nome.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim()
    const todos = await db.lista('leads', { negocio_id }, { ordem: 'atualizado_em', desc: true })
    const sem = (s: string) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    return todos.find(l => sem(l.nome) === n) || todos.find(l => sem(l.nome).split(' ')[0] === n.split(' ')[0]) || null
  }
  return null
}

export async function novoLead(negocio_id: string, d: { telefone?: string | null; nome?: string | null; origem?: string; anuncio_ref?: string | null; produto?: string | null; resumo?: string | null }, autor: Autor = 'maia') {
  const tel = d.telefone ? fone(d.telefone) : null
  if (tel) { const ja = await db.um('leads', { negocio_id, telefone: tel }); if (ja) return ja }
  let lead: any
  const linha = { negocio_id, telefone: tel, nome: d.nome || null, origem: d.origem || 'anuncio', anuncio_ref: d.anuncio_ref || null, produto: d.produto || null, resumo: d.resumo || null, ultimo_contato_em: new Date().toISOString() }
  try {
    lead = await db.insere('leads', linha)
  } catch (e: any) {
    if (tel && /duplicate|23505/.test(e.message)) return db.um('leads', { negocio_id, telefone: tel })
    // 06/11: 'instagram'/'facebook' só valem no banco depois do db/maia-social.sql. Até lá ele recusa (23514): entra 'organico' e a origem certa fica no evento
    // 14/11 (recado.ts): 'base' (respondeu o recado pra base) só vale depois do db/maia-recado-base.sql; até lá entra 'outro'
    const reserva = linha.origem === 'base' ? 'outro' : 'organico'
    if (/23514|check/i.test(e.message) && linha.origem !== reserva) lead = await db.insere('leads', { ...linha, origem: reserva })
    else throw e
  }
  await marca(lead, 'criado', autor, { para: 'novo', detalhe: { origem: linha.origem } })
  return lead
}

export async function mudaEtapa(lead: any, etapa: Etapa, autor: Autor, extra: { resumo?: string; produto?: string; valor?: number } = {}) {
  if (!ETAPAS.includes(etapa)) throw new Error('etapa inválida: ' + etapa)
  // 08/12: o lead.valor de quem já é ganho é o TOTAL das compras: "ganho" de novo sem valor não é venda nova (não soma o total de novo)
  if (etapa === 'ganho' && lead.etapa === 'ganho' && extra.valor == null) return lead
  if (etapa === 'ganho') return ganhou(lead, extra.valor ?? lead.valor, extra.produto, autor)
  if (etapa === 'perdido') return perdeu(lead, extra.resumo || 'sem motivo', autor)
  const campos: any = { etapa, ...(extra.resumo ? { resumo: extra.resumo } : {}), ...(extra.produto ? { produto: extra.produto } : {}), ...(extra.valor != null ? { valor: extra.valor } : {}) }
  // 08/11 (teste completo, #12): reabrir um perdido (equipe, dono ou a correção na mesma resposta) limpa a marca de perda e o
  // motivo: ele sai dos "perdidos" dos números e do painel na hora
  const reabriu = lead.etapa === 'perdido'
  if (reabriu) { campos.perdido_em = null; campos.motivo_perda = null }
  const [l] = await db.atualiza('leads', { id: lead.id }, campos)
  if (lead.etapa !== etapa) await marca(lead, reabriu ? 'reaberto' : 'etapa', autor, { de: lead.etapa, para: etapa, ...(reabriu ? { detalhe: { motivo_antes: lead.motivo_perda || null } } : {}) })
  return l
}

// 08/12 (Zart, Douglas): um cliente compra várias vezes. Cada venda é um evento 'ganho' com o valor DELA; maia_leads.valor passa a
// ser o TOTAL das compras do cliente (antes guardava só o último valor e o painel mostrou R$ 26,99 de um cliente de R$ 102,99).
// Quando a venda é marcada (por quem for), o comprovante que esperava o "caiu?" do dono fecha junto: a resposta atrasada
// ("pode marcar venda" 2 h depois) não vira outra venda. Sem valor e com comprovante esperando, vale o valor do comprovante
export async function ganhou(lead: any, valor: number | null | undefined, produto: string | null | undefined, autor: Autor, extra: { detalhe?: Record<string, any> } = {}) {
  const evs = await db.lista('lead_eventos', { lead_id: lead.id }, { ordem: 'criado_em' }).catch(() => [] as any[])
  const antes = vendasDoLead(lead, evs)
  const pend = comprovantesAbertos(evs)
  const vComp = pend.length ? numOuNull(pend[pend.length - 1].detalhe?.valor_comprovante) : null
  let v = numOuNull(valor) ?? vComp
  // 18/12 (Fachini): venda marcada sem valor usa a venda média do negócio (meta.venda_media), pra entrar nos números; o dono corrige se souber
  let estimado = false
  if (v == null) { const n = await db.um('negocios', { id: lead.negocio_id }).catch(() => null); const m = numOuNull(n?.meta?.venda_media); if (m) { v = m; estimado = true } }
  const total = antes.length ? r2(antes.reduce((s, x) => s + x.valor, 0) + (v || 0)) : v
  const prod = produto && antes.length && lead.produto && !semAcento(lead.produto).includes(semAcento(produto)) ? `${lead.produto} + ${produto}`.slice(0, 300) : produto
  const [l] = await db.atualiza('leads', { id: lead.id }, { etapa: 'ganho', valor: total ?? null, ...(prod ? { produto: prod } : {}), ganho_em: new Date().toISOString(), proximo_followup_em: null })
  await marca(lead, 'ganho', autor, { de: lead.etapa, para: 'ganho', valor: v ?? null, detalhe: { produto: produto || lead.produto || null, ...(pend.length ? { comprovante: true, valor_comprovante: vComp } : {}), ...(antes.length ? { compra: antes.length + 1 } : {}), ...(estimado ? { valor_estimado: true } : {}), ...(extra.detalhe || {}) } })
  if (pend.length) await db.insere('lead_eventos', { negocio_id: lead.negocio_id, lead_id: lead.id, tipo: 'pergunta_respondida', autor, detalhe: { como: 'venda_marcada', perguntas: pend.map(e => e.id) } }).catch(() => null)
  // 06/11: se o lead veio de um clique no anúncio de WhatsApp, a venda volta pra Meta (Purchase). Nunca derruba a venda.
  // 08/12: vai o valor DESTA venda (não o total do cliente)
  try { const { vendaNaMeta } = await import('./conversoes'); await vendaNaMeta(l || lead, v) } catch { /* melhor esforço */ }
  // 10/12 (capi-site.ts): o lead veio do anúncio pelo site (negócio com meta.capi_site ligado): a venda vai pro pixel (Purchase)
  try { const { vendaNoPixel } = await import('./capi-site'); await vendaNoPixel(l || lead, v) } catch { /* melhor esforço */ }
  // 14/11 (recado.ts): o contato veio de um recado pra base ("Quero participar" ou respondeu): a venda soma no recado
  try { const { vendaDoRecado } = await import('./recado'); await vendaDoRecado(l || lead, v ?? null) } catch { /* sem a tabela, segue */ }
  return estimado && l ? { ...l, valor_estimado: v } : l
}

// 08/12: o dono disse o valor certo da venda que já estava marcada ("não é compra nova, foi 48"): corrige a última, sem venda nova
export async function corrigeUltimaVenda(lead: any, valor: number, autor: Autor) {
  const evs = await db.lista('lead_eventos', { lead_id: lead.id }, { ordem: 'criado_em' })
  const ult = evs.filter(e => e.tipo === 'ganho').slice(-1)[0]
  if (!ult) return null
  await db.atualiza('lead_eventos', { id: ult.id }, { valor })
  const novos = evs.map(e => (e.id === ult.id ? { ...e, valor } : e))
  const total = r2(vendasDoLead(lead, novos).reduce((s, x) => s + x.valor, 0))
  const [l] = await db.atualiza('leads', { id: lead.id }, { valor: total })
  await marca(lead, 'venda_corrigida', autor, { valor, detalhe: { evento_id: ult.id, antes: ult.valor ?? null } })
  return l
}

// ---- 08/12: as vendas de verdade (eventos 'ganho') e os comprovantes esperando o "caiu?" do dono ----
const r2 = (n: number) => Math.round(n * 100) / 100
const semAcento = (s: any) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
const numOuNull = (x: any) => (x == null || x === '' || !Number.isFinite(Number(x)) ? null : Number(x))
const HORA = 3600e3
export type Venda = { lead_id: string; lead: any; valor: number; em: string; autor: string | null; evento_id: any; comprovante: boolean }

// as vendas de um lead, pelos eventos 'ganho' (evs pode ter outros tipos e outros leads). Compatível com o que veio antes de 08/12:
//   - evento sem valor e é a única venda do lead: vale o lead.valor (antes, 1 lead = 1 venda com o último valor)
//   - evento sem valor e logo depois (até 24 h) outro com valor: é a mesma venda (o valor chegou depois)
//   - evento sem valor até 12 h depois de outra venda: é a mesma venda marcada de novo
//   - lead com ganho_em e nenhum evento 'ganho': uma venda no ganho_em com o lead.valor
//   - venda desfeita (o lead virou perdido depois dela): não conta
export function vendasDoLead(lead: any, evs: any[]): Venda[] {
  const meus = evs.filter(e => e.lead_id === lead.id).sort((a, b) => (a.criado_em < b.criado_em ? -1 : 1))
  const gs = meus.filter(e => e.tipo === 'ganho')
  const desfeita = (em: string) => lead.etapa === 'perdido' && !!lead.perdido_em && lead.perdido_em > em
  if (!gs.length) return lead.ganho_em && !desfeita(lead.ganho_em) ? [{ lead_id: lead.id, lead, valor: Number(lead.valor) || 0, em: lead.ganho_em, autor: null, evento_id: null, comprovante: meus.some(e => e.tipo === 'comprovante' && e.criado_em <= lead.ganho_em) }] : []
  const out: Venda[] = []
  gs.forEach((e, i) => {
    const t = Date.parse(e.criado_em)
    if (e.valor == null) {
      const prox = gs[i + 1], ant = gs[i - 1]
      if (prox && prox.valor != null && Date.parse(prox.criado_em) - t <= 24 * HORA) return
      if (ant && t - Date.parse(ant.criado_em) <= 12 * HORA) return
    }
    if (desfeita(e.criado_em)) return
    const valor = e.valor != null ? Number(e.valor) || 0 : gs.length === 1 ? Number(lead.valor) || 0 : 0
    // com comprovante: o evento diz, ou chegou um comprovante do cliente depois da venda anterior (no máximo 48 h antes)
    const desde = Math.max(i ? Date.parse(gs[i - 1].criado_em) : 0, t - 48 * HORA)
    const comp = e.detalhe?.comprovante === true || meus.some(x => x.tipo === 'comprovante' && Date.parse(x.criado_em) > desde && Date.parse(x.criado_em) <= t)
    out.push({ lead_id: lead.id, lead, valor, em: e.criado_em, autor: e.autor || null, evento_id: e.id, comprovante: comp })
  })
  return out
}
export function vendasDe(leads: any[], evs: any[]): Venda[] {
  const porLead = new Map<string, any[]>()
  for (const e of evs) if (e.lead_id) (porLead.get(e.lead_id) || porLead.set(e.lead_id, []).get(e.lead_id)!).push(e)
  return leads.flatMap(l => vendasDoLead(l, porLead.get(l.id) || [])).sort((a, b) => (a.em < b.em ? -1 : 1))
}
// os eventos que a conta das vendas precisa (ganho e comprovante), de um negócio ou de todos
export async function eventosDeVenda(negocio_id?: string | null) {
  const f = (tipo: string) => db.lista('lead_eventos', negocio_id ? { negocio_id, tipo } : { tipo }).catch(() => [] as any[])
  const [g, c] = await Promise.all([f('ganho'), f('comprovante')])
  return [...g, ...c]
}
export async function vendasDoNegocio(negocio_id: string, leads?: any[]) {
  const [ls, evs] = await Promise.all([leads ? Promise.resolve(leads) : db.lista('leads', { negocio_id }), eventosDeVenda(negocio_id)])
  return vendasDe(ls, evs)
}

// os comprovantes de um lead esperando o "caiu?" do dono: a pergunta do comprovante (atendente.ts) sem resposta nem venda depois
// (de até 3 dias). evs: os eventos do lead, em qualquer ordem
export function comprovantesAbertos(evs: any[], agora = Date.now()) {
  return evs.filter(e => e.tipo === 'pergunta_cliente' && e.detalhe?.comprovante && agora - Date.parse(e.criado_em) < 3 * 86400e3
    && !evs.some(x => (x.tipo === 'pergunta_respondida' || x.tipo === 'ganho') && x.lead_id === e.lead_id && x.criado_em > e.criado_em))
    .sort((a, b) => (a.criado_em < b.criado_em ? -1 : 1))
}
// os de um negócio inteiro, com o lead (o mais antigo primeiro). Não olha a etapa: quem já comprou e manda outro comprovante conta
export async function comprovantesPendentes(negocio_id: string) {
  const evs = await db.lista('lead_eventos', { negocio_id }, { ordem: 'criado_em' })
  const out: { evento: any; lead: any; valor: number | null; pagador: string | null }[] = []
  for (const e of comprovantesAbertos(evs)) {
    if (out.some(x => x.lead.id === e.lead_id && x.evento.criado_em > e.criado_em)) continue
    const l = await db.um('leads', { id: e.lead_id })
    if (!l || l.etapa === 'perdido') continue
    const i = out.findIndex(x => x.lead.id === l.id)
    const item = { evento: e, lead: l, valor: numOuNull(e.detalhe?.valor_comprovante), pagador: e.detalhe?.pagador || null }
    if (i >= 0) out[i] = item; else out.push(item)   // do mesmo lead, vale o mais novo
  }
  return out
}
// a última venda do lead nas últimas `horas` (ou null)
export async function vendaRecente(lead: any, horas = 12) {
  const evs = await db.lista('lead_eventos', { lead_id: lead.id }, { ordem: 'criado_em' })
  const v = vendasDoLead(lead, evs).filter(x => Date.now() - Date.parse(x.em) < horas * HORA).slice(-1)[0]
  return v || null
}

// 08/12 (Zart: "A Caroline comprou dois" virou um contato novo, duplicando a "carline"): nome parecido, pra não duplicar cliente.
// Sem acento, minúsculas, sem emoji; parecido se um contém o outro, ou se o primeiro nome difere em até 2 letras
export function nomeLimpo(s: any) { return semAcento(s).replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim() }
export function distancia(a: string, b: string) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)])
  for (let j = 1; j <= b.length; j++) d[0][j] = j
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
  return d[a.length][b.length]
}
export function nomesParecidos(x: any, y: any) {
  const a = nomeLimpo(x), b = nomeLimpo(y)
  if (!a || !b) return false
  if (a === b) return true
  if (Math.min(a.length, b.length) >= 3 && (a.includes(b) || b.includes(a))) return true
  const pa = a.split(' ')[0], pb = b.split(' ')[0]
  return Math.min(pa.length, pb.length) >= 4 && distancia(pa, pb) <= 2
}
// os contatos que podem ser o mesmo cliente que o dono citou: mexidos nos últimos 3 dias com nome parecido, ou com venda do mesmo
// valor/produto nas últimas 12 h. O mais recente primeiro
export async function leadsParecidos(negocio_id: string, q: { nome?: string | null; valor?: number | null; produto?: string | null }) {
  const desde = Date.now() - 3 * 86400e3
  const leads = (await db.lista('leads', { negocio_id }, { ordem: 'atualizado_em', desc: true }))
    .filter(l => Date.parse(l.atualizado_em || l.ultimo_contato_em || l.criado_em) >= desde || Date.parse(l.criado_em) >= desde)
  const porNome = q.nome ? leads.filter(l => nomesParecidos(l.nome, q.nome)) : []
  if (porNome.length) return porNome
  const v = numOuNull(q.valor), p = q.produto ? nomeLimpo(q.produto) : ''
  if (v == null && !p) return []
  const evs = await db.lista('lead_eventos', { negocio_id, tipo: 'ganho' }).catch(() => [] as any[])
  return leads.filter(l => evs.some(e => e.lead_id === l.id && Date.now() - Date.parse(e.criado_em) < 12 * HORA
    && ((v != null && e.valor != null && Number(e.valor) === v) || (!!p && nomeLimpo(e.detalhe?.produto).includes(p)))))
}

export async function perdeu(lead: any, motivo: string, autor: Autor) {
  const [l] = await db.atualiza('leads', { id: lead.id }, { etapa: 'perdido', motivo_perda: motivo, perdido_em: new Date().toISOString(), proximo_followup_em: null })
  await marca(lead, 'perdido', autor, { de: lead.etapa, para: 'perdido', detalhe: { motivo } })
  return l
}

// o cliente respondeu: zera a retomada e marca o contato
export async function clienteRespondeu(lead: any) {
  const campos: any = { ultimo_contato_em: new Date().toISOString(), proximo_followup_em: null, followups: 0 }
  if (lead.etapa === 'novo') campos.etapa = 'conversando'
  const [l] = await db.atualiza('leads', { id: lead.id }, campos)
  if (lead.etapa === 'novo') await marca(lead, 'etapa', 'maia', { de: 'novo', para: 'conversando' })
  return l
}

// 13/11: quando sai a 1ª retomada. O alvo é ~20 h depois da resposta, mas a rotina só fala das 9h às 20h (horario.ts) e roda de
// hora em hora: se as 20 h caem de noite, a retomada ficaria pra manhã seguinte, já fora das 24 h (e aí só com o modelo pago).
// Então: o horário dentro da janela mais perto das 20 h, entre 8 h e 22 h depois (com a hora da rotina, sai antes das 23 h)
export function quandoPrimeira(neg: any, agora = new Date()) {
  const H = 3600e3, q = 15 * 60e3, alvo = agora.getTime() + FOLLOWUP_DIAS[0] * 86400e3
  let melhor: number | null = null
  for (let t = Math.ceil((agora.getTime() + 8 * H) / q) * q; t <= agora.getTime() + 22 * H; t += q) {
    if (!podeFalar(neg, new Date(t)) || !podeFalar(neg, new Date(t + H - 60e3))) continue
    if (melhor == null || Math.abs(t - alvo) < Math.abs(melhor - alvo)) melhor = t
  }
  return new Date(melhor ?? alvo).toISOString()
}

// a Maia respondeu e a bola ficou com o cliente: agenda a próxima retomada
export async function agendaFollowup(lead: any, quando?: string | null, motivo?: string) {
  if (!ABERTAS.includes(lead.etapa)) return lead
  const n = lead.followups || 0
  let em = quando || dias(FOLLOWUP_DIAS[Math.min(n, FOLLOWUP_DIAS.length - 1)])
  // 13/11: a 1ª (sem data pedida pelo cliente) cai dentro das 24 h e da janela de horário
  if (!quando && n === 0) em = quandoPrimeira(await db.um('negocios', { id: lead.negocio_id }).catch(() => null))
  const [l] = await db.atualiza('leads', { id: lead.id }, { proximo_followup_em: em })
  if (motivo) await marca(lead, 'nota', 'maia', { detalhe: { followup_em: em, motivo } })
  return l
}

// os leads com retomada vencida (o cron chama). Depois da última, vira perdido por falta de resposta.
export async function followupsVencidos(agora = new Date()) {
  const todos = await db.lista('leads')
  return todos.filter(l => ABERTAS.includes(l.etapa) && l.proximo_followup_em && l.proximo_followup_em <= agora.toISOString())
}
// 13/11: `extra` vai junto no evento: tipo ('retomada', ou 'despedida' na 3ª escrita pela Maia) e como saiu ('texto', 'modelo'
// ou 'lembrete_dono'). Com isso dá pra medir a taxa de resposta da despedida (lead_eventos 'followup' + a resposta do cliente depois)
export async function registraFollowup(lead: any, extra: Record<string, any> = {}) {
  const n = (lead.followups || 0) + 1
  const ultimo = n >= FOLLOWUP_DIAS.length
  const [l] = await db.atualiza('leads', { id: lead.id }, { followups: n, proximo_followup_em: ultimo ? dias(4) : dias(FOLLOWUP_DIAS[n] - FOLLOWUP_DIAS[n - 1]) })
  await marca(lead, 'followup', 'maia', { detalhe: { numero: n, ...extra } })
  return { lead: l, ultimo }
}
export async function encerraSemResposta(lead: any) { return perdeu(lead, 'parou de responder depois das retomadas', 'maia') }

// 06/12 (Zart, Mauro): "Até o dia 20 qd recebo volto a confirmar a cota" é adiamento COM DATA, não perda: fica na etapa e a
// retomada vai pra essa data. Devolve a data (10h de Brasília do dia) ou null. Só com o dia escrito ("dia 20", "20/12")
// e uma palavra de voltar/confirmar/receber/pagar
const MESES = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
export function adiaComData(texto: string, agora = new Date()): string | null {
  const s = String(texto || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  if (/\?/.test(s)) return null   // pergunta ("o sorteio é dia 31, quando recebo?") não é adiamento
  if (!/\b(volto|voltarei|retorno|confirmo|te (chamo|falo|aviso|procuro|confirmo|retorno|respondo)|falo contigo|falo com voce|recebo|receber|receb\w+|pago|pagarei|compro|fecho|passo (ai|la)|decido|aviso|chamo|entro em contato)\b/.test(s)) return null
  const m = s.match(/\bdia (\d{1,2})(?:\s*(?:\/\s*(\d{1,2})|de (janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)))?\b/) || s.match(/\b(\d{1,2})\/(\d{1,2})\b()/)
  if (!m) return null
  const d = +m[1]
  const mesDito = m[2] ? +m[2] : m[3] ? MESES.indexOf(m[3]) + 1 : null
  if (d < 1 || d > 31 || (mesDito != null && (mesDito < 1 || mesDito > 12))) return null
  const br = new Date(agora.getTime() - 3 * 3600e3)
  let ano = br.getUTCFullYear(), mes = mesDito ?? br.getUTCMonth() + 1
  if (mesDito == null && d < br.getUTCDate()) mes += 1
  if (mesDito != null && (mesDito < br.getUTCMonth() + 1 || (mesDito === br.getUTCMonth() + 1 && d < br.getUTCDate()))) ano += 1
  if (mes > 12) { mes -= 12; ano += 1 }
  const alvo = Date.UTC(ano, mes - 1, d, 13, 0)
  if (alvo <= agora.getTime() || alvo - agora.getTime() > 120 * 86400e3) return null
  return new Date(alvo).toISOString()
}
// 06/12: a data que o cliente combinou pra voltar (a nota mais nova com a data, se ainda está pela frente, a mais de 1 dia)
export async function dataCombinada(lead: any): Promise<string | null> {
  if (!lead?.id) return null
  const ev = (await db.lista('lead_eventos', { lead_id: lead.id, tipo: 'nota' }, { ordem: 'criado_em', desc: true, limite: 1 }).catch(() => [] as any[]))[0]
  const em = ev?.detalhe?.followup_em
  return em && Date.parse(em) > Date.now() + 26 * 3600e3 ? String(em) : null
}
// a retomada de sempre, mas respeitando a data que o cliente combinou (um "obrigado" depois de "volto dia 20" não muda a data)
export async function agendaRetomada(lead: any) {
  return agendaFollowup(lead, (await dataCombinada(lead)) || undefined)
}

// os números do negócio num período (o dono pergunta, o relatório usa, o painel mostra)
// 08/12: vendas = os eventos 'ganho' do período (o mesmo cliente comprando 3 vezes são 3 vendas, cada uma com o valor dela);
// antes era 1 lead = 1 venda com o último valor. A conversão continua sendo de PESSOAS (clientes que compraram ÷ contatos novos)
export async function numeros(negocio_id: string, de: string, ate: string) {
  const [leads, evsVenda] = await Promise.all([db.lista('leads', { negocio_id }), eventosDeVenda(negocio_id)])
  const met = (await db.lista('metricas_dia', { negocio_id })).filter(m => m.dia >= de.slice(0, 10) && m.dia <= ate.slice(0, 10))
  const no = (iso: string | null | undefined) => !!iso && iso >= de && iso <= ate
  const novos = leads.filter(l => no(l.criado_em))
  const vendas = vendasDe(leads, evsVenda).filter(v => no(v.em))
  const clientes = new Set(vendas.map(v => v.lead_id)).size
  const perdidos = leads.filter(l => no(l.perdido_em))
  const receita = vendas.reduce((s, v) => s + v.valor, 0)
  const gasto = met.reduce((s, m) => s + (Number(m.gasto) || 0), 0)
  const conversasMeta = met.reduce((s, m) => s + (Number(m.conversas_iniciadas) || 0), 0)
  const porOrigem: Record<string, { leads: number; ganhos: number; receita: number }> = {}
  for (const l of novos) { const k = l.anuncio_ref || l.origem; (porOrigem[k] ||= { leads: 0, ganhos: 0, receita: 0 }).leads++ }
  for (const v of vendas) { const k = v.lead.anuncio_ref || v.lead.origem; const o = (porOrigem[k] ||= { leads: 0, ganhos: 0, receita: 0 }); o.ganhos++; o.receita += v.valor }
  const motivos: Record<string, number> = {}
  for (const l of perdidos) motivos[l.motivo_perda || 'sem motivo'] = (motivos[l.motivo_perda || 'sem motivo'] || 0) + 1
  const abertos = leads.filter(l => ABERTAS.includes(l.etapa))
  const ganhos = vendas
  return {
    periodo: { de: de.slice(0, 10), ate: ate.slice(0, 10) },
    gasto: r2(gasto), conversas_meta: conversasMeta,
    leads_novos: novos.length, ganhos: ganhos.length, clientes_que_compraram: clientes, perdidos: perdidos.length, em_aberto: abertos.length,
    receita: r2(receita), ticket_medio: ganhos.length ? r2(receita / ganhos.length) : null,
    conversao: novos.length ? r2((clientes / novos.length) * 100) : null,
    custo_por_lead: novos.length && gasto ? r2(gasto / novos.length) : null,
    custo_por_venda: ganhos.length && gasto ? r2(gasto / ganhos.length) : null,
    retorno: gasto ? r2(receita / gasto) : null,
    por_origem: porOrigem, motivos_perda: motivos,
    retomadas_pendentes: abertos.filter(l => l.proximo_followup_em).length,
  }
}
