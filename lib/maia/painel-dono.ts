// Maia: o PAINEL DO DONO (07/11). O dono gere tudo pelo WhatsApp, mas tem um painel só dele pra acompanhar
// resultados, funil, retomadas (follow-up), atendimento, anúncios e avisos. Página: /maia/painel · API: /api/maia/painel.
//
// ACESSO (sem senha nova): link mágico assinado por negócio. O token leva o negócio, a versão e a validade, e a assinatura
// usa uma chave DERIVADA só pra isso (o link de conectar o WhatsApp não abre o painel e o do painel não abre a conexão).
//   token = <negocio_id>.<versao>.<exp>.<assinatura>
// Revogar: a equipe troca a versão (meta.painel_versao do negócio) e todo link antigo para de abrir na hora.
// O negocio_id vem SÓ daqui (do token conferido no servidor), nunca do pedido.
import { createHmac, timingSafeEqual } from 'node:crypto'
import { maiaDb as db, maiaLocal } from './db'
import { numeros, vendasDe, type Venda } from './funil'
import { anuncioDoLead } from './funil-anuncio'
import type { AnuncioNum } from './relatorios-conta'

export const VALIDADE_DIAS = 30
export const COOKIE = 'maia_dono'

// MAIA_PAINEL_DONO_SEGREDO (opcional) ou o mesmo segredo do link de conexão; a chave é derivada com o propósito "painel-dono"
const raiz = () => process.env.MAIA_PAINEL_DONO_SEGREDO || process.env.MAIA_CONECTAR_SEGREDO || process.env.MAIA_PAINEL_SENHA || ''
const chave = () => createHmac('sha256', raiz()).update('maia:painel-dono:v1').digest()
const assina = (negocio_id: string, versao: number, exp: number) =>
  createHmac('sha256', chave()).update(`painel-dono.${negocio_id}.${versao}.${exp}`).digest('base64url').slice(0, 43)

export const versaoDe = (neg: any) => Math.max(0, Math.floor(Number(neg?.meta?.painel_versao) || 0))

export function tokenPainel(neg: any, ate = Date.now() + VALIDADE_DIAS * 86400e3) {
  if (!raiz()) throw new Error('falta o segredo do link (MAIA_CONECTAR_SEGREDO) no servidor')
  const exp = Math.floor(ate / 1000), v = versaoDe(neg)
  return `${neg.id}.${v}.${exp}.${assina(neg.id, v, exp)}`
}

// confere a assinatura e a validade (a versão é conferida contra o negócio em negocioDoToken)
export function leToken(t: string | null | undefined): { negocio_id: string; versao: number; exp: number } | null {
  const p = String(t || '').split('.')
  if (p.length !== 4 || !raiz()) return null
  const [negocio_id, vs, es, sig] = p
  if (!/^[0-9a-f-]{36}$/i.test(negocio_id) || !/^\d{1,6}$/.test(vs) || !/^\d{9,11}$/.test(es) || !/^[\w-]{43}$/.test(sig)) return null
  const versao = Number(vs), exp = Number(es)
  if (exp * 1000 < Date.now()) return null
  const a = Buffer.from(sig), b = Buffer.from(assina(negocio_id, versao, exp))
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null
  return { negocio_id, versao, exp }
}

// o negócio do token, ou null (assinatura errada, vencido, revogado, negócio cancelado ou inexistente)
export async function negocioDoToken(t: string | null | undefined) {
  const l = leToken(t)
  if (!l) return null
  const neg = await db.um('negocios', { id: l.negocio_id })
  if (!neg || neg.status === 'cancelado' || versaoDe(neg) !== l.versao) return null
  return { neg, exp: l.exp }
}

export const basePublica = () => process.env.MAIA_URL_PUBLICA || (maiaLocal() ? `http://localhost:${process.env.PORT || 3000}` : 'https://www.carreiranodigital.com')
// o link com o token (vale 30 dias). A demonstração e o link fixo usam esse por dentro
export function linkToken(neg: any, base = basePublica()) { return `${base}/maia/painel?t=${tokenPainel(neg)}` }
// 10/12: o LINK FIXO do painel (carreiranodigital.com/painel/<nome>-<código>). Não vence; abre e gera um link de 30 dias por dentro.
//   Fica em meta.painel_fixo {codigo, apelido, versao}. "Trocar link" (revogaLinks) muda a versão do negócio e o fixo antigo para de abrir.
export const apelidoDe = (nome: string) => String(nome || 'painel').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/^(loterica|loja|clinica)\s+(d[aeo]s?\s+)?/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24).replace(/-+$/, '') || 'painel'
const fixoValido = (neg: any) => { const f = neg?.meta?.painel_fixo; return f && /^[a-z0-9]{8}$/.test(f.codigo || '') && Number(f.versao) === versaoDe(neg) ? f : null }
export function linkPainel(neg: any, base = basePublica()) {
  const f = fixoValido(neg)
  return f ? `${base}/painel/${f.apelido}-${f.codigo}` : linkToken(neg, base)
}
export const linkEhFixo = (neg: any) => !!fixoValido(neg)
// cria o link fixo se ainda não tem (ou se o antigo foi trocado) e devolve o negócio atualizado
export async function garanteLinkFixo(neg: any) {
  if (fixoValido(neg)) return neg
  const { randomBytes } = await import('node:crypto')
  const abc = 'abcdefghjkmnpqrstuvwxyz23456789', b = randomBytes(8)
  const codigo = Array.from(b, x => abc[x % abc.length]).join('')
  const meta = { ...(neg.meta || {}), painel_fixo: { codigo, apelido: apelidoDe(neg.nome), versao: versaoDe(neg), criado_em: new Date().toISOString() } }
  await db.atualiza('negocios', { id: neg.id }, { meta })
  await db.evento('painel_link_fixo', neg.id, { apelido: meta.painel_fixo.apelido })
  return { ...neg, meta }
}
// acha o negócio pelo código do link fixo (a última parte depois do "-")
export async function negocioDoFixo(chave: string) {
  const codigo = String(chave || '').toLowerCase().split('-').pop() || ''
  if (!/^[a-z0-9]{8}$/.test(codigo)) return null
  const negs = await db.lista('negocios', {}, { campos: 'id,nome,status,meta' })
  const n = negs.find(x => x?.meta?.painel_fixo?.codigo === codigo)
  if (!n || n.status === 'cancelado' || !fixoValido(n)) return null
  return n
}

// revoga todos os links do painel desse negócio (a equipe usa quando o dono perdeu o celular, trocou de sócio etc.)
export async function revogaLinks(negocio_id: string, por = 'equipe') {
  const n = await db.um('negocios', { id: negocio_id })
  if (!n) throw new Error('negócio não existe')
  const v = versaoDe(n) + 1
  await db.atualiza('negocios', { id: n.id }, { meta: { ...(n.meta || {}), painel_versao: v } })
  await db.evento('painel_dono_revogado', n.id, { por, versao: v })
  return { ...n, meta: { ...(n.meta || {}), painel_versao: v } }
}

// o número da Maia (o do Oito), pro botão "Fale com a Maia no WhatsApp"
export const numeroMaia = () => String(process.env.MAIA_WA_NUMERO || '5551993767137').replace(/\D/g, '')

// ---------- os dados ----------
// hoje no Brasil (o servidor é UTC)
export const hojeBR = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10)
export function periodo(p: string): [string, string] {
  const h = hojeBR(), d = (n: number) => new Date(Date.parse(h) - n * 86400e3).toISOString().slice(0, 10)
  if (p === 'hoje') return [h + 'T03:00:00.000Z', new Date().toISOString()]
  if (p === 'ontem') return [d(1) + 'T03:00:00.000Z', h + 'T03:00:00.000Z']
  if (p === 'mes') return [h.slice(0, 8) + '01T03:00:00.000Z', new Date().toISOString()]
  if (p === '30dias') return [d(30) + 'T03:00:00.000Z', new Date().toISOString()]
  // 08/12: "7 dias" = hoje e os 6 dias antes (antes eram 8 dias; o funil do site já contava 7)
  return [d(6) + 'T03:00:00.000Z', new Date().toISOString()]
}

// 08/11: o período ANTERIOR do mesmo tamanho, pra mostrar a tendência (↑/↓ %) no painel do dono
//   hoje → ontem até esta hora · semana → os 7 dias antes · mês → o mês passado, do dia 1 até o mesmo ponto
export function periodoAnterior(p: string, de: string, ate: string): [string, string] {
  const L = Date.parse(ate) - Date.parse(de)
  if (p === 'mes') {
    const h = hojeBR(), y = Number(h.slice(0, 4)), m = Number(h.slice(5, 7))
    const ini = Date.UTC(m === 1 ? y - 1 : y, m === 1 ? 11 : m - 2, 1, 3)
    return [new Date(ini).toISOString(), new Date(Math.min(ini + L, Date.parse(de))).toISOString()]   // nunca passa do dia 1 deste mês
  }
  const passo = p === 'hoje' ? 86400e3 : Math.max(L, 86400e3)
  return [new Date(Date.parse(de) - passo).toISOString(), new Date(Date.parse(de) - passo + L).toISOString()]
}

// 08/11: o RETORNO (ROI) do período: "a cada R$ 1 investido em anúncio, voltaram R$ X".
//   por_real (= ROAS) = receita das vendas do período ÷ investimento em anúncio do período.
//   O investimento é o TOTAL de anúncio do negócio no período (maia_metricas_dia, igual ao /api/maia/operacao?acao=numeros);
//   as vendas são todas as marcadas no período (vendido_anuncio separa as de contatos que vieram de anúncio).
//   Sem investimento: por_real = null (o painel mostra só as vendas e explica por quê).
export function retornoDe(n: { gasto?: number | null; receita?: number | null; ganhos?: number | null }, doAnuncio: { n: number; receita: number }) {
  const r2 = (x: number) => Math.round(x * 100) / 100
  const investido = r2(Number(n.gasto) || 0), vendido = r2(Number(n.receita) || 0)
  const tem = investido > 0
  return {
    investido, vendido, vendas: Number(n.ganhos) || 0,
    vendido_anuncio: r2(doAnuncio.receita), vendas_anuncio: doAnuncio.n,
    por_real: tem ? r2(vendido / investido) : null,   // R$ que voltaram pra cada R$ 1 investido (= ROAS)
    saldo: tem ? r2(vendido - investido) : null,      // vendeu − investiu
    tem_investimento: tem,
    base: 'negocio' as const,                         // investimento = total de anúncio do negócio no período
  }
}

// ---------- 08/12: a FONTE ÚNICA dos números do painel (Guto: "em cima mostra um número e embaixo outro") ----------
// Todo bloco do painel (o topo, o retorno, os anúncios e a aba Vendas) sai daqui, no MESMO período:
//   - vendas e receita = os eventos 'ganho' (vendasDe, funil.ts): cada compra conta, com o valor dela
//   - de qual anúncio veio o contato = anuncioDoLead (funil-anuncio.ts): referral da Meta ou o id do anúncio vindo do site
//   - por anúncio (gasto, conversas, vendas, receita) = avaliaAnuncios (relatorios.ts), a mesma conta da análise de 2 dias
//   - investimento = o total de anúncio do negócio no período (maia_metricas_dia), o mesmo do numeros()
// E fecha a conta: total = anúncios no ar + campanhas já encerradas + "do anúncio, sem saber qual" + sem anúncio.
// O retorno do anúncio = vendas que vieram de anúncio ÷ tudo que foi investido em anúncio no período (as sem anúncio não entram).
export type Bloco = { gasto: number | null; conversas: number; vendas: number; receita: number }
export type LinhaAnuncio = Bloco & { id: string; nome: string; custo_venda: number | null; arquivo: string | null; ids: string[]; rodando?: boolean }
const r2 = (x: number) => Math.round(x * 100) / 100
const blocoVazio = (): Bloco => ({ gasto: null, conversas: 0, vendas: 0, receita: 0 })
const soma = (b: Bloco, x: { gasto?: number | null; conversas?: number; vendas?: number; receita?: number }) => {
  if (x.gasto != null) b.gasto = r2((b.gasto || 0) + x.gasto)
  b.conversas += x.conversas || 0; b.vendas += x.vendas || 0; b.receita = r2(b.receita + (x.receita || 0))
}
// o nome que o dono entende: o gancho da peça, sem número de conjunto, sem id e sem o "(2)" que a análise põe nos repetidos
export function nomeCurto(nome: string, max = 70) {
  const s = String(nome || '').replace(/\s*\(\d+\)\s*$/, '').replace(/\s+/g, ' ').trim()
  if (!s || /^an[uú]ncio\s+[\w:-]+$/i.test(s)) return ''
  if (s.length <= max) return s
  const corte = s.slice(0, max - 1)
  return (corte.lastIndexOf(' ') > max * 0.6 ? corte.slice(0, corte.lastIndexOf(' ')) : corte).replace(/[\s,.:;-]+$/, '') + '…'
}

// de onde vieram as conversas e as vendas do período. Puro (o teste scripts/maia-teste-painel-fonte.mjs monta com dados simulados).
//   leads e evs: os do negócio (evs = lead_eventos, todos os tipos) · vendas: vendasDe(leads, evs) · anuncios: avaliaAnuncios(de, ate)
//   (null = não deu pra ler: fica só a divisão anúncio / sem anúncio) · camps: maia_campanhas · gasto: o total do período
export function origemDoPeriodo(o: { leads: any[]; evs: any[]; vendas: Venda[]; anuncios: AnuncioNum[] | null; camps: any[]; gasto: number; de: string; ate: string }) {
  const { leads, evs, vendas, camps, de, ate } = o
  const no = (iso: any) => !!iso && iso >= de && iso <= ate
  const porLead = new Map<string, any[]>()
  for (const e of evs) if (e.lead_id) (porLead.get(e.lead_id) || porLead.set(e.lead_id, []).get(e.lead_id)!).push(e)
  const adDo = new Map<string, string | null>()
  for (const l of leads) adDo.set(l.id, anuncioDoLead(l, porLead.get(l.id) || [])?.id || null)
  const deAnuncio = (l: any) => !!adDo.get(l.id) || l.origem === 'anuncio' || !!l.anuncio_ref

  // a campanha de cada anúncio (pelo id na Meta, ou o código do prêmio da vez 'premio-da-vez:<chave>')
  const campDoAd = new Map<string, any>()
  for (const c of camps) {
    for (const id of c.meta_ad_ids || []) campDoAd.set(String(id), c)
    const ch = c.publico?.premio_da_vez?.chave
    if (ch) campDoAd.set('premio-da-vez:' + ch, c)
  }
  const campDe = (a: AnuncioNum) => campDoAd.get(String(a.id)) || camps.find(c => c.id && c.id === a.campanha_id) || null

  const ativos = new Map<string, LinhaAnuncio>()
  const encerradas = blocoVazio(), semQual = blocoVazio(), semAnuncio = blocoVazio()
  const comGastoPorAd = !!o.anuncios?.some(a => a.gasto != null)
  for (const a of o.anuncios || []) {
    const c = campDe(a)
    // conversas de cada anúncio = os contatos que chegaram dele (avaliaAnuncios), a mesma régua do resto do painel
    const x = { gasto: a.gasto, conversas: a.contatos || 0, vendas: a.vendas || 0, receita: a.receita || 0 }
    if (!c || c.status !== 'ativa') { soma(encerradas, { ...x, gasto: null }); continue }
    // o prêmio da vez vira UMA linha (a campanha inteira: os anúncios dela + os contatos do código do prêmio)
    const premio = c.publico?.premio_da_vez
    const chave = premio ? 'camp:' + c.id : String(a.id)
    const nome = premio ? nomeCurto(`Prêmio da vez: ${premio.jogo || ''} ${premio.concurso || ''}`) : nomeCurto(a.nome) || nomeCurto(String(c.nome || '').split(' · ').slice(-1)[0]) || 'Anúncio'
    const l = ativos.get(chave) || { id: chave, nome, ...blocoVazio(), custo_venda: null, arquivo: null, ids: [] }
    soma(l, x); l.ids.push(String(a.id))
    if (!l.arquivo && a.arquivo) l.arquivo = a.arquivo
    ativos.set(chave, l)
  }
  // o que não veio de anúncio identificado: os contatos novos do período e as vendas do período
  for (const l of leads) if (no(l.criado_em) && !adDo.get(l.id)) soma(deAnuncio(l) ? semQual : semAnuncio, { conversas: 1 })
  const doPeriodo = vendas.filter(v => no(v.em))
  for (const v of doPeriodo) if (!adDo.get(v.lead_id)) soma(deAnuncio(v.lead) ? semQual : semAnuncio, { vendas: 1, receita: v.valor })
  // sem a lista por anúncio (a leitura falhou: anuncios = null), quem veio de anúncio identificado fica no "do anúncio, sem saber qual"
  if (!o.anuncios) {
    for (const l of leads) if (no(l.criado_em) && adDo.get(l.id)) soma(semQual, { conversas: 1 })
    for (const v of doPeriodo) if (adDo.get(v.lead_id)) soma(semQual, { vendas: 1, receita: v.valor })
  }

  const gasto = r2(Number(o.gasto) || 0)
  const lista = [...ativos.values()].map(l => ({ ...l, custo_venda: l.gasto != null && l.vendas ? r2(l.gasto / l.vendas) : null }))
    .sort((a, b) => (b.vendas - a.vendas) || (b.conversas - a.conversas) || (b.receita - a.receita) || ((b.gasto || 0) - (a.gasto || 0)))
  // nomes repetidos entre os que estão no ar: (2), (3)
  const vez: Record<string, number> = {}, conta: Record<string, number> = {}
  lista.forEach(l => { conta[l.nome] = (conta[l.nome] || 0) + 1 })
  lista.forEach(l => { if (conta[l.nome] > 1) { vez[l.nome] = (vez[l.nome] || 0) + 1; if (vez[l.nome] > 1) l.nome = `${l.nome} (${vez[l.nome]})` } })
  // o gasto das encerradas = o total do período menos o dos anúncios no ar (só quando a Meta deu o gasto por anúncio)
  const gastoAtivos = r2(lista.reduce((s, l) => s + (l.gasto || 0), 0))
  encerradas.gasto = comGastoPorAd ? r2(Math.max(0, gasto - gastoAtivos)) : null
  const anuncio: Bloco = { gasto, conversas: 0, vendas: 0, receita: 0 }
  for (const b of [...lista, encerradas, semQual]) soma(anuncio, { conversas: b.conversas, vendas: b.vendas, receita: b.receita })
  const total: Bloco = { gasto, conversas: anuncio.conversas + semAnuncio.conversas, vendas: anuncio.vendas + semAnuncio.vendas, receita: r2(anuncio.receita + semAnuncio.receita) }
  const receitaPeriodo = r2(doPeriodo.reduce((s, v) => s + v.valor, 0))
  const clientes = new Set(doPeriodo.map(v => v.lead_id)).size
  return {
    total, sem_anuncio: semAnuncio,
    // conversão = clientes que compraram no período ÷ conversas novas do período (pessoas, não compras)
    clientes, conversao: total.conversas ? r2((clientes / total.conversas) * 100) : null,
    anuncio: { ...anuncio, retorno: gasto > 0 ? r2(anuncio.receita / gasto) : null, saldo: gasto > 0 ? r2(anuncio.receita - gasto) : null, custo_venda: gasto > 0 && anuncio.vendas ? r2(gasto / anuncio.vendas) : null },
    ativos: lista, encerradas, sem_qual: semQual, gasto_por_anuncio: comGastoPorAd,
    // conferência: a soma por origem tem que dar o total de vendas do período (se não der, o painel avisa a equipe pelo log)
    bate: total.vendas === doPeriodo.length && Math.abs(total.receita - receitaPeriodo) < 0.01,
  }
}

const ABERTAS = ['novo', 'conversando', 'interessado', 'proposta']
const r1 = (n: number) => Math.round(n * 10) / 10
// tabelas da Gestora (db/maia-gestora.sql) podem ainda não existir no banco: sem elas, lista vazia
const talvez = async (tab: string, f: any, o: any = {}) => { try { return await db.lista(tab, f, o) } catch { return [] } }

// o que sai de um lead pro painel (sem nada interno)
const leadPub = (l: any) => ({
  id: l.id, nome: l.nome, telefone: l.telefone, etapa: l.etapa, origem: l.origem, produto: l.produto, valor: l.valor,
  motivo_perda: l.motivo_perda, resumo: l.resumo, followups: l.followups || 0, proximo_followup_em: l.proximo_followup_em,
  ultimo_contato_em: l.ultimo_contato_em, criado_em: l.criado_em, ganho_em: l.ganho_em, perdido_em: l.perdido_em,
})

// conversas atendidas pela Maia e o tempo médio da primeira resposta (minutos), num período
function atendimento(convs: any[], msgs: any[], de: string, ate: string) {
  const porCv = new Map<string, any[]>()
  for (const m of msgs) (porCv.get(m.conversa_id) || porCv.set(m.conversa_id, []).get(m.conversa_id)!).push(m)
  let atendidas = 0
  const tempos: number[] = []
  for (const cv of convs) {
    const ms = (porCv.get(cv.id) || []).sort((a, b) => (a.criado_em < b.criado_em ? -1 : 1))
    if (ms.some(m => m.autor === 'maia' && m.criado_em >= de && m.criado_em <= ate)) atendidas++
    const primeira = ms.find(m => m.autor === 'cliente')
    if (primeira && primeira.criado_em >= de && primeira.criado_em <= ate) {
      const resp = ms.find(m => m.criado_em >= primeira.criado_em && (m.autor === 'maia' || m.autor === 'dono'))
      if (resp) tempos.push((Date.parse(resp.criado_em) - Date.parse(primeira.criado_em)) / 60e3)
    }
  }
  return { conversas_atendidas: atendidas, primeira_resposta_min: tempos.length ? r1(tempos.reduce((s, x) => s + x, 0) / tempos.length) : null }
}

export async function dadosDoPainel(neg: any) {
  const id = neg.id
  const vitrine = !!neg?.contexto?.demo?.vitrine   // 03/12 (vitrine.ts): o negócio de demonstração do vendedor
  const [leads0, convsTodas0, evs, pecas, camps, avisosTodos] = await Promise.all([
    db.lista('leads', { negocio_id: id }, { ordem: 'atualizado_em', desc: true }),
    db.lista('conversas', { negocio_id: id }, { ordem: 'ultima_msg_em', desc: true }),
    db.lista('lead_eventos', { negocio_id: id }, { ordem: 'criado_em' }),
    db.lista('pecas', { negocio_id: id }, { ordem: 'criado_em', desc: true }),
    db.lista('campanhas', { negocio_id: id }, { ordem: 'criado_em', desc: true }),
    talvez('avisos', { negocio_id: id }, { ordem: 'criado_em', desc: true, limite: 60 }),
  ])
  // 02/12 (bateria de testes): negócio com cliente de verdade não mostra pro dono as conversas e contatos simulados (55000...).
  // Negócio só de demonstração (tudo simulado) continua mostrando tudo.
  const deTeste = (t: any) => /^55000/.test(String(t || ''))
  const temReal = convsTodas0.some(c => c.canal === 'cliente' && !c.simulada && !deTeste(c.telefone))
  // 04/12 (Zart): número do dono ou da equipe nunca aparece como atendimento (a conversa da Amanda com o Rodrigo pelo celular da loja)
  const { ehDaEquipe } = await import('./atendente')
  const daEquipe = (t: any) => ehDaEquipe(neg, String(t || ''))
  const leads = (temReal ? leads0.filter(l => !deTeste(l.telefone)) : leads0).filter(l => !daEquipe(l.telefone))
  const convsTodas = (temReal ? convsTodas0.filter(c => c.canal !== 'cliente' || !(c.simulada || deTeste(c.telefone))) : convsTodas0).filter(c => c.canal !== 'cliente' || !daEquipe(c.telefone))
  const convs = convsTodas.filter(c => c.canal === 'cliente')
  const msgsCli = (await Promise.all(convs.map(c => db.lista('msgs', { conversa_id: c.id }, { ordem: 'criado_em' })))).flat()
  const agora = new Date().toISOString()
  const leadDe = new Map(leads.map(l => [l.id, l]))

  // 1) os números de hoje, da semana e do mês (os mesmos do /api/maia/operacao?acao=numeros e da ferramenta "numeros" do WhatsApp)
  //    + o período anterior do mesmo tamanho (tendência) e o retorno do anúncio (ROI), 08/11
  const deAnuncio = (l: any) => l.origem === 'anuncio' || !!l.anuncio_ref
  // 08/12: as vendas são os eventos 'ganho' (o mesmo cliente comprando 3 vezes = 3 vendas, cada uma com o valor dela)
  const todasVendas = vendasDe(leads, evs)
  const vendasAnuncio = (de: string, ate: string) => {
    const g = todasVendas.filter(v => v.em >= de && v.em <= ate && deAnuncio(v.lead))
    return { n: g.length, receita: g.reduce((s, v) => s + v.valor, 0) }
  }
  // 08/12 (Guto: "em cima mostra um número e embaixo outro"): cada período leva a ORIGEM (origemDoPeriodo), a fonte única que o
  // topo, o retorno, a aba Anúncios e a aba Vendas usam. Os campos de numeros() continuam (a equipe confere com eles)
  const { avaliaAnuncios } = await import('./relatorios')
  // 17/12 (Guto: "a Maia da Nati precisa de uma métrica diferente: quantos a IA qualificou pra ela"): no ramo em que a venda
  // não é marcada pela Maia (advocacia), o número que importa é quantos CASOS PRONTOS ela passou pra Dra. (o evento modo_humano
  // com tipo 'fechar', uma vez por conversa) e quantos ela encerrou por não serem caso (perdido com motivo "não é caso: ...").
  const { perfilDo } = await import('./ramo')
  const mostraQualif = perfilDo(neg).ramo === 'advocacia'
  const doCliente = new Set(convs.map(c => c.id))
  // 20/12 (Guto: "apareceu 4 no relatório, não tá marcando certo"): só o tipo 'fechar' deixava de fora os casos que a Maia passou
  // com "precisa de ti" (Cacau, Jailda, Rose). Agora conta toda passagem da Maia/sistema pra Dra., MENOS a que é pedido de ajuda
  // (conversa confusa, cliente que não responde, só manda link) ou freio do sistema (teto de IA, enxurrada). Olha só o começo do
  // motivo: no meio de um caso bom aparece "situação confusa, a confirmar" (Cacau, 19/12) e ele tem que contar
  const naoEhCaso = (m: string) => /confus|nao respond|so envi|repet|links?\b|ia_do_dia|enxurrada|comprovante/.test(String(m || '').slice(0, 60).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase())
  const passados = mostraQualif ? (await talvez('eventos', { negocio_id: id, tipo: 'modo_humano' })).filter((e: any) => doCliente.has(e.detalhe?.conversa_id)
    && (e.detalhe?.tipo === 'fechar' || (['maia', 'sistema'].includes(e.detalhe?.por) && !naoEhCaso(e.detalhe?.motivo)))) : []
  const qualif = (de: string, ate: string, gasto: number) => {
    const conv = new Set(passados.filter((e: any) => e.criado_em >= de && e.criado_em <= ate).map((e: any) => e.detalhe.conversa_id))
    const naoCaso = leads.filter(l => l.perdido_em && l.perdido_em >= de && l.perdido_em <= ate && /^não é caso/i.test(String(l.motivo_perda || ''))).length
    return { qualificados: conv.size, nao_caso: naoCaso, custo_qualificado: conv.size && gasto ? Math.round((gasto / conv.size) * 100) / 100 : null }
  }
  const periodos: any = {}
  await Promise.all(['hoje', 'semana', 'mes'].map(async p => {
    const [de, ate] = periodo(p), [dA, aA] = periodoAnterior(p, de, ate)
    const [n, nA, ads] = await Promise.all([numeros(id, de, ate), numeros(id, dA, aA), avaliaAnuncios(neg, de, ate).catch((e: any) => { console.error('[painel do dono] anúncios', e?.message); return null })])
    const atual = { ...n, ...atendimento(convs, msgsCli, de, ate) }
    const ant = { ...nA, ...atendimento(convs, msgsCli, dA, aA) }
    const origem = origemDoPeriodo({ leads, evs, vendas: todasVendas, anuncios: ads, camps, gasto: atual.gasto, de, ate })
    if (!origem.bate) console.error('[painel do dono] a soma por origem não bate com o total', id, p)
    const oA = origemDoPeriodo({ leads, evs, vendas: todasVendas, anuncios: null, camps, gasto: ant.gasto, de: dA, ate: aA })
    origem.ativos = await Promise.all(origem.ativos.map(async l => ({ ...l, arquivo: l.arquivo ? await db.link(l.arquivo, 60 * 60 * 24).catch(() => null) : null })))
    periodos[p] = {
      de, ate, ...atual,
      ...(mostraQualif ? { qualificacao: { ...qualif(de, ate, atual.gasto), anterior: qualif(dA, aA, ant.gasto).qualificados } } : {}),
      roi: retornoDe(atual, vendasAnuncio(de, ate)),
      origem,
      anterior: { de: dA, ate: aA, leads_novos: ant.leads_novos, ganhos: ant.ganhos, receita: ant.receita, gasto: ant.gasto, conversao: ant.conversao,
        conversas_atendidas: ant.conversas_atendidas, primeira_resposta_min: ant.primeira_resposta_min, retorno: ant.retorno, custo_por_venda: ant.custo_por_venda,
        // os mesmos números da origem, no período anterior (pra tendência comparar igual com igual)
        total: oA.total, conversao_origem: oA.conversao, anuncio: { vendas: oA.anuncio.vendas, receita: oA.anuncio.receita, retorno: oA.anuncio.retorno, custo_venda: oA.anuncio.custo_venda } },
    }
  }))

  //    + os últimos 30 dias, dia a dia (no Brasil), pros mini-gráficos
  const met = await talvez('metricas_dia', { negocio_id: id })
  const diaBR = (iso: string) => new Date(Date.parse(iso) - 3 * 3600e3).toISOString().slice(0, 10)
  const dias: string[] = []
  for (let i = 29; i >= 0; i--) dias.push(new Date(Date.parse(hojeBR()) - i * 86400e3).toISOString().slice(0, 10))
  const pos = new Map(dias.map((d, i) => [d, i]))
  const zero = () => dias.map(() => 0)
  const serie = { dias, contatos: zero(), vendas: zero(), receita: zero(), receita_anuncio: zero(), gasto: zero(), conversas: zero() }
  for (const l of leads) {
    const a = l.criado_em ? pos.get(diaBR(l.criado_em)) : undefined
    if (a !== undefined) serie.contatos[a]++
  }
  // 08/12: a receita do anúncio por dia (o gráfico do retorno compara com o investimento): a mesma régua da origem
  const evsDe = new Map<string, any[]>()
  for (const e of evs) if (e.lead_id) (evsDe.get(e.lead_id) || evsDe.set(e.lead_id, []).get(e.lead_id)!).push(e)
  const veioDeAnuncio = (l: any) => deAnuncio(l) || !!anuncioDoLead(l, evsDe.get(l.id) || [])
  for (const v of todasVendas) {
    const b = pos.get(diaBR(v.em))
    if (b !== undefined) { serie.vendas[b]++; serie.receita[b] += v.valor; if (veioDeAnuncio(v.lead)) serie.receita_anuncio[b] += v.valor }
  }
  for (const m of met) { const i = pos.get(String(m.dia).slice(0, 10)); if (i !== undefined) serie.gasto[i] += Number(m.gasto) || 0 }
  const jaContou = new Set<string>()   // conversas que a Maia atendeu em cada dia
  for (const m of msgsCli) {
    if (m.autor !== 'maia') continue
    const d = diaBR(m.criado_em), i = pos.get(d)
    if (i !== undefined && !jaContou.has(m.conversa_id + d)) { jaContou.add(m.conversa_id + d); serie.conversas[i]++ }
  }

  // 2) o que a Maia está esperando do dono
  const recente = (iso: string, dias: number) => Date.now() - Date.parse(iso) < dias * 86400e3
  const esperando: any[] = []
  for (const e of evs.filter(e => e.tipo === 'pergunta_dono' && recente(e.criado_em, 7))) {
    const l = leadDe.get(e.lead_id)
    if (l && l.etapa === 'proposta' && !esperando.some(x => x.lead_id === l.id && x.tipo === 'fechou')) esperando.push({ tipo: 'fechou', lead_id: l.id, nome: l.nome || 'Cliente', texto: `A Maia perguntou se ${l.nome || 'esse contato'} fechou${l.produto ? ' (' + l.produto + (l.valor ? ', R$ ' + l.valor : '') + ')' : ''}.`, em: e.criado_em })
  }
  for (const e of evs.filter(e => e.tipo === 'pergunta_cliente')) {
    const respondida = evs.some(x => x.tipo === 'pergunta_respondida' && x.lead_id === e.lead_id && x.criado_em > e.criado_em)
    const l = leadDe.get(e.lead_id)
    if (!respondida && l && ABERTAS.includes(l.etapa)) esperando.push({ tipo: 'pergunta', lead_id: l.id, nome: l.nome || 'Cliente', texto: `${l.nome || 'Um cliente'} perguntou: ${e.detalhe?.pergunta || '?'}. A Maia espera a tua resposta no WhatsApp pra repassar.`, em: e.criado_em })
  }
  for (const c of convs.filter(c => c.modo === 'humano')) {
    const l = leadDe.get(c.lead_id)
    if (!l || ABERTAS.includes(l.etapa)) esperando.push({ tipo: 'conversa', lead_id: c.lead_id, conversa_id: c.id, nome: c.nome || l?.nome || 'Cliente', texto: `A Maia passou a conversa com ${c.nome || l?.nome || 'esse cliente'} pra ti: ela não responde mais ali. Resolveu? Abre a conversa e toca em "Resolvido, devolver pra Maia".`, em: c.ultima_msg_em })
  }
  const pecasDono = pecas.filter(p => p.status === 'com_dono')
  // 14/11 (recado.ts): recado pra base esperando a aprovação do dono
  for (const r of await talvez('recados', { negocio_id: id, status: 'aprovar_dono' })) esperando.unshift({ tipo: 'recado', recado_id: r.id, texto: `O recado pra base "${r.titulo}" espera a tua aprovação.`, em: r.aprovado_equipe_em || r.criado_em })
  // 22/11 (estrategia.ts): a estratégia da quinzena esperando o dono (só com MAIA_ESTRATEGIA_LIGADA=1)
  if (process.env.MAIA_ESTRATEGIA_LIGADA === '1') for (const e of (await talvez('estrategias', { negocio_id: id, status: 'aprovar_dono' })).filter((e: any) => !(e.proposta?.espera_relatorio && !e.proposta?.enviada_em))) esperando.unshift({ tipo: 'estrategia', estrategia_id: e.id, texto: 'A estratégia da quinzena espera a tua aprovação.', em: e.aprovado_equipe_em || e.criado_em })
  if (pecasDono.length) esperando.unshift({ tipo: 'joinha', texto: `${pecasDono.length === 1 ? '1 anúncio espera' : pecasDono.length + ' anúncios esperam'} o teu 👍.`, em: pecasDono[0].enviado_dono_em })

  // 3) as retomadas (follow-up): agendadas, atrasadas, feitas e respondidas
  const motivoDe = (l: any) => {
    const nota = evs.filter(e => e.lead_id === l.id && e.tipo === 'nota' && e.detalhe?.motivo).slice(-1)[0]
    return nota?.detalhe?.motivo || (l.followups ? `retomada ${Math.min((l.followups || 0) + 1, 3)} de 3 (parou de responder)` : 'parou de responder')
  }
  const comGenteR = new Set(convs.filter(c => c.modo === 'humano').map(c => c.lead_id))
  const agendadas = leads.filter(l => ABERTAS.includes(l.etapa) && l.proximo_followup_em && !comGenteR.has(l.id))
    .sort((a, b) => (a.proximo_followup_em < b.proximo_followup_em ? -1 : 1))
    .map(l => ({ lead_id: l.id, nome: l.nome || 'Cliente', etapa: l.etapa, produto: l.produto, quando: l.proximo_followup_em, atrasada: l.proximo_followup_em <= agora, motivo: motivoDe(l), numero: (l.followups || 0) + 1 }))
  const feitas = evs.filter(e => e.tipo === 'followup' && recente(e.criado_em, 30)).reverse().map(e => {
    const l = leadDe.get(e.lead_id)
    const respondeu = !!l && msgsCli.some(m => m.autor === 'cliente' && m.criado_em > e.criado_em && convs.find(c => c.id === m.conversa_id)?.lead_id === l.id)
    // 13/11: despedida = a 3ª retomada escrita pela Maia (rotina.ts), pra ver a taxa de resposta dela
    return { lead_id: e.lead_id, nome: l?.nome || 'Cliente', numero: e.detalhe?.numero || null, em: e.criado_em, respondeu, etapa: l?.etapa || null, despedida: e.detalhe?.tipo === 'despedida' }
  })

  // 4) o funil em colunas (as abertas que já levaram retomada vão pra "retomada")
  const coluna = (l: any) => l.etapa === 'ganho' ? 'ganho' : l.etapa === 'perdido' ? 'perdido' : (l.followups || 0) > 0 ? 'retomada' : l.etapa === 'novo' ? 'novo' : l.etapa === 'proposta' ? 'proposta' : 'conversa'
  const comGente = new Set(convs.filter(c => c.modo === 'humano').map(c => c.lead_id || leads.find(x => x.telefone === c.telefone)?.id).filter(Boolean))
  const proxima = (l: any) => {
    if (l.etapa === 'ganho') return `vendeu${l.valor ? ' R$ ' + l.valor : ''}`
    if (l.etapa === 'perdido') return l.motivo_perda || 'perdido'
    // 08/11 (teste completo, #14): conversa com gente vem antes de tudo: é "contigo", nunca "a Maia retoma amanhã"
    if (comGente.has(l.id)) return 'contigo: a Maia passou a conversa'
    const esp = esperando.find(x => x.lead_id === l.id)
    if (esp?.tipo === 'fechou') return 'a Maia perguntou se fechou: responde no WhatsApp'
    if (esp?.tipo === 'pergunta') return 'a Maia espera a tua resposta'
    if (esp?.tipo === 'conversa') return 'contigo: a Maia passou a conversa'
    if (l.proximo_followup_em) return (l.proximo_followup_em <= agora ? 'retomada atrasada' : 'a Maia retoma') + ' em ' + l.proximo_followup_em.slice(0, 10)
    if (l.etapa === 'proposta') return 'esperando o cliente decidir'
    return 'a Maia está conversando'
  }
  const funil = leads.map(l => ({ ...leadPub(l), coluna: coluna(l), proxima_acao: proxima(l), conversa_id: convs.find(c => c.lead_id === l.id || c.telefone === l.telefone)?.id || null }))

  // 5) o atendimento: as conversas com os clientes
  const conversas = convs.map(c => {
    const l = leadDe.get(c.lead_id) || leads.find(x => x.telefone === c.telefone)
    const status = c.modo === 'humano' ? 'dono' : l && !ABERTAS.includes(l.etapa) ? 'encerrada' : 'maia'
    return { id: c.id, nome: c.nome || l?.nome || null, telefone: c.telefone || l?.telefone || null, status, ultima_msg: c.ultima_msg, ultima_msg_em: c.ultima_msg_em, etapa: l?.etapa || null, valor: l?.valor ?? null, lead_id: l?.id || null, simulada: !!c.simulada }
  })

  // 6) anúncios e campanhas (só o que o dono vê: nada que ainda está com a equipe, sem as notas internas)
  // 08/12: "no ar" = peça de uma campanha que está no ar AGORA (a peça fica 'no_ar' mesmo depois que a campanha dela foi pausada)
  // 15/12 (Guto: "no painel do Zart tem que ficar mais claro o que tá rodando e o que tá parado"): a situação de CADA anúncio, lida
  // ao vivo na Meta (numerosDaCampanha, com o cache dela). Antes, todo anúncio de campanha ativa aparecia "no ar", mesmo pausado.
  // rodando = anúncio, conjunto e campanha ACTIVE. Sem leitura (falhou ou simulada): vale a campanha (ativa = rodando)
  const adRodando = new Map<string, boolean>()
  const { numerosDaCampanha } = await import('./campanha-numeros')
  await Promise.all(camps.filter(c => c.status === 'ativa').map(async c => {
    try {
      const r: any = await numerosDaCampanha(c.id, 'hoje')
      if (r.simulado) return
      const ok = (x: any) => !x?.codigo || x.codigo === 'ACTIVE'
      for (const a of r.anuncios || []) adRodando.set(String(a.id), a.situacao?.codigo === 'ACTIVE' && ok(r.situacao?.campanha) && ok(r.situacao?.conjunto))
    } catch { /* sem leitura: fica pela campanha */ }
  }))
  const rodandoAd = (adId: string, camp: any) => adRodando.has(adId) ? adRodando.get(adId)! : camp?.status === 'ativa'
  const pecaRodando = new Map<string, boolean>()
  for (const c of camps) (c.peca_ids || []).forEach((pid: any, i: number) => { const ad = String(c.meta_ad_ids?.[i] || ''); const r = ad ? rodandoAd(ad, c) : c.status === 'ativa'; pecaRodando.set(String(pid), (pecaRodando.get(String(pid)) || false) || r) })
  const visiveis = pecas.filter(p => (['com_dono', 'aprovada', 'no_ar'].includes(p.status)) && p.tipo !== 'relatorio' && p.tipo !== 'texto')
  const anuncios = await Promise.all(visiveis.map(async p => ({ id: p.id, tipo: p.tipo, status: p.status, rodando: p.status === 'no_ar' ? !!pecaRodando.get(String(p.id)) : null, nome: String(p.titulo || '').replace(/ · teste$/, '') || null, gancho: p.gancho, texto: p.texto, cta: p.cta, criado_em: p.criado_em, aprovado_dono_em: p.aprovado_dono_em, campanha_id: p.campanha_id, arquivo_url: await db.link(p.arquivo_path, 60 * 60 * 24) })))
  // o mesmo vídeo em duas campanhas (a cópia ' · teste') vira UM card: rodando se rodar em qualquer uma
  const vistosAd = new Map<string, any>()
  for (let i = anuncios.length - 1; i >= 0; i--) {
    const x: any = anuncios[i]; if (x.status !== 'no_ar' || !x.nome) continue
    const ja = vistosAd.get(x.nome)
    if (ja) { ja.rodando = ja.rodando || x.rodando; anuncios.splice(i, 1) } else vistosAd.set(x.nome, x)
  }
  // a linha de cada anúncio nos números do período também diz se está rodando agora
  const campDoAd = new Map<string, any>(); for (const c of camps) for (const ad of c.meta_ad_ids || []) campDoAd.set(String(ad), c)
  for (const per of Object.values(periodos) as any[]) for (const l of per?.origem?.ativos || []) l.rodando = (l.ids || []).some((ad: string) => rodandoAd(ad, campDoAd.get(ad)))
  const em_preparo = pecas.filter(p => ['gerando', 'revisao_equipe', 'ajuste_equipe', 'ajuste_dono'].includes(p.status) && p.tipo !== 'relatorio').length
  // 08/12: a lista de campanhas (nome técnico, pausadas, contava só o referral da Meta e dava 0 venda) saiu: os anúncios no ar,
  // com gasto, conversas e vendas de cada um, estão em periodos[p].origem.ativos

  // 7) vendas e perdas e os avisos da Maia que já foram pro dono. 08/12: a lista é de VENDAS (cada compra, com o valor dela e de
  // onde veio), desde o começo do período mais longo; a página mostra as do período escolhido (bate com o topo)
  const desdeListas = Object.values(periodos).map((p: any) => p.de as string).sort()[0]
  const nomeDoAd = new Map<string, string>()
  for (const p of Object.values(periodos) as any[]) for (const l of p.origem.ativos) for (const i of l.ids) nomeDoAd.set(i, l.nome)
  const vendas = todasVendas.filter(v => v.em >= desdeListas).reverse().map(v => {
    const ad = anuncioDoLead(v.lead, evsDe.get(v.lead_id) || [])
    return { id: v.lead_id, nome: v.lead.nome || null, produto: v.lead.produto || null, valor: v.valor, ganho_em: v.em, origem: v.lead.origem || null,
      do_anuncio: veioDeAnuncio(v.lead), anuncio: ad ? nomeDoAd.get(ad.id) || 'campanha já encerrada' : null }
  })
  const perdas = leads.filter(l => l.perdido_em && l.perdido_em >= desdeListas).sort((a, b) => (a.perdido_em < b.perdido_em ? 1 : -1)).map(leadPub)
  const avisos = avisosTodos.filter(a => a.status === 'enviado' || a.status === 'resolvido').map(a => ({ id: a.id, dia: a.dia, nivel: a.nivel, titulo: a.titulo, texto: a.texto, acao: a.acao, status: a.status }))

  return {
    negocio: { nome: neg.nome, dono: String(neg.dono_nome || '').split(' ')[0] || null, nicho: neg.nicho, cidade: neg.cidade, plano: neg.plano, status: vitrine ? 'ativo' : neg.status, verba_dia: neg.verba_dia ?? null,
      whatsapp_conectado: vitrine || !!neg.wa_phone_id, maia_atende: vitrine || neg?.meta?.wa?.atende === true },
    periodos, serie, esperando, retomadas: { agendadas, atrasadas: agendadas.filter(x => x.atrasada).length, feitas, respondidas: feitas.filter(x => x.respondeu).length },
    funil, conversas, anuncios, em_preparo, vendas, perdas, avisos,
    // 13/11: os resumos da semana que já foram pro WhatsApp do dono (resumo-semana.ts)
    resumos: await (await import('./resumo-semana')).resumosEnviados(id).catch(() => []),
    // 13/11: a verba por dia e o pedido de mudança que espera a equipe (pendencias.ts)
    verba: await (async () => { const p = (await (await import('./pendencias')).pedidosDeVerba(id).catch(() => []))[0]; return { dia: neg.verba_dia ?? null, pedido: p ? { valor: p.detalhe.valor, em: p.criado_em } : null } })(),
    // 13/11 (material.ts): o material que a Maia pediu e ainda espera, e quantas fotos e vídeos o banco tem
    material: await (async () => { const m = await import('./material'); const p = await m.pautaAberta(id).catch(() => null); const ms = await db.lista('midias', { negocio_id: id }).catch(() => [] as any[]); return { pauta: p ? { texto: p.detalhe?.texto || null, data_lote: p.detalhe?.data_lote || null, recebidas: (p.detalhe?.recebidas || []).length } : null, fotos: ms.filter(x => x.tipo === 'foto' && m.serve(x)).length, videos: ms.filter(x => x.tipo === 'video' && m.serve(x)).length } })(),
    // 13/11 (relatorios.ts): a análise dos anúncios (de 2 em 2 dias) e os relatórios do mês que já foram pro dono
    analises: await (await import('./relatorios')).analisesEnviadas(id).catch(() => []),
    relatorios_mes: await (await import('./relatorios')).relatoriosEnviados(id).catch(() => []),
    // 14/11 (recado.ts): a base de contatos e os recados pra base (sem a tabela: { disponivel: false })
    recado: await (await import('./recado')).painelDoDono(neg).catch(() => ({ disponivel: false })),
    // 22/11 (estrategia.ts): a estratégia da quinzena (a que espera o dono e o histórico) e as datas do calendário
    estrategia: await (await import('./estrategia')).painelDoDono(neg).catch(() => ({ ligada: false })),
    whatsapp_maia: numeroMaia(), gerado_em: agora,
  }
}

// a conversa completa de um cliente (só se a conversa é do negócio do token)
export async function conversaDoPainel(neg: any, conversa_id: string) {
  const cv = await db.um('conversas', { id: conversa_id, negocio_id: neg.id })
  if (!cv || cv.canal !== 'cliente') return null
  const msgs = await db.lista('msgs', { conversa_id: cv.id, negocio_id: neg.id }, { ordem: 'criado_em' })
  return {
    conversa: { id: cv.id, nome: cv.nome, modo: cv.modo },
    msgs: msgs.map(m => ({ autor: m.autor === 'equipe' || m.autor === 'sistema' ? 'maia' : m.autor, tipo: m.tipo, texto: m.texto, criado_em: m.criado_em, status: m.status })),
  }
}
