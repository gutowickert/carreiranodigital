// Maia: os números do Facebook de UMA campanha, ao vivo da Graph API (01/12, pedido do Guto: "na parte de campanha do cliente
// da Maia, tem que ter as métricas completas do Facebook"). SÓ LEITURA: nenhum post na Meta, nada gravado no banco.
//   - insights da campanha (level campaign) e de cada anúncio (level ad) no período: hoje | ontem | 7d | 30d | total
//   - a situação de veiculação da campanha, do conjunto e de cada anúncio (reprovado, com problema, em análise), com o motivo
//   - o "resultado" conforme o objetivo: conversas iniciadas (WhatsApp) ou visualizações da página de destino (site)
//   - cache em memória de 5 min por campanha+período, pra não gastar chamada a cada clique no painel
// Sem MAIA_META_REAL=1 (ou campanha simulada) devolve tudo zerado, marcado simulado, sem chamar a Meta.
import { maiaDb as db } from './db'
import { metaReal, leMeta } from './meta'

export type Periodo = 'hoje' | 'ontem' | '7d' | '30d' | 'total'
export const PERIODOS: Record<Periodo, { preset: string; rotulo: string }> = {
  hoje: { preset: 'today', rotulo: 'hoje' },
  ontem: { preset: 'yesterday', rotulo: 'ontem' },
  '7d': { preset: 'last_7d', rotulo: 'últimos 7 dias (sem hoje)' },
  '30d': { preset: 'last_30d', rotulo: 'últimos 30 dias (sem hoje)' },
  total: { preset: 'maximum', rotulo: 'desde o começo' },
}
export const periodoValido = (p: any): Periodo => (p in PERIODOS ? p : '7d') as Periodo

const CAMPOS = ['spend', 'impressions', 'reach', 'frequency', 'clicks', 'inline_link_clicks', 'ctr', 'inline_link_click_ctr', 'cpc',
  'cost_per_inline_link_click', 'cpm', 'actions', 'cost_per_action_type', 'video_thruplay_watched_actions', 'video_p25_watched_actions',
  'video_p50_watched_actions', 'video_p75_watched_actions', 'video_p100_watched_actions', 'date_start', 'date_stop']

// os tipos de ação que interessam (o primeiro que vier de cada lista vale)
const ACOES: Record<string, string[]> = {
  conversas: ['onsite_conversion.messaging_conversation_started_7d'],
  pagina: ['landing_page_view', 'omni_landing_page_view'],
  cliques_link: ['link_click'],
  leads: ['lead', 'onsite_conversion.lead_grouped', 'offsite_conversion.fb_pixel_lead'],
  contatos: ['contact_total', 'offsite_conversion.fb_pixel_contact', 'contact'],
  // 07/12: o clique no WhatsApp do site dispara Contact E InitiateCheckout; campanha de Vendas otimiza (e a Meta atribui) o
  // InitiateCheckout, então "chegaram no WhatsApp" vale o maior dos dois (o Zart mostrava 0 com 42 cliques no pixel)
  checkout: ['initiate_checkout', 'omni_initiated_checkout', 'offsite_conversion.fb_pixel_initiate_checkout'],
  cadastros: ['complete_registration', 'offsite_conversion.fb_pixel_complete_registration'],
  compras: ['purchase', 'omni_purchase', 'offsite_conversion.fb_pixel_purchase'],
  engajamento: ['post_engagement'],
  video_3s: ['video_view'],
}
const ROTULO_RESULTADO: Record<string, string> = {
  conversas: 'Conversas iniciadas no WhatsApp', pagina: 'Visualizações da página de destino', cliques_link: 'Cliques no link',
  leads: 'Leads (cadastros)', compras: 'Compras', engajamento: 'Engajamentos com o post', thruplay: 'Vídeos assistidos (ThruPlay)',
  alcance: 'Pessoas alcançadas', impressoes: 'Impressões', contatos: 'Chegaram no WhatsApp (clique no botão do site)',
}

const n = (v: any) => (v == null || v === '' || isNaN(Number(v)) ? 0 : Number(v))
const acao = (lista: any[] | undefined, tipos: string[]) => {
  for (const t of tipos) { const a = (lista || []).find((x: any) => x?.action_type === t); if (a) return n(a.value) }
  return 0
}
const somaVideo = (campo: any) => n((campo || []).find((x: any) => x?.action_type === 'video_view')?.value ?? (campo || [])[0]?.value)

// o objetivo vira qual ação é o "resultado" da campanha
export function qualResultado(optimization_goal: string | null | undefined, publico: any): string {
  // 01/12 (Guto): campanha que leva pro SITE e de lá pro WhatsApp: o resultado principal é quantos chegaram no WhatsApp
  // (o clique no botão do WhatsApp do site dispara o pixel Contact), não a visualização da página
  if (publico?.site) return 'contatos'
  const g = String(optimization_goal || '').toUpperCase()
  if (g === 'CONVERSATIONS') return 'conversas'
  if (g === 'LANDING_PAGE_VIEWS') return 'pagina'
  if (g === 'LINK_CLICKS') return 'cliques_link'
  if (g === 'LEAD_GENERATION' || g === 'QUALITY_LEAD') return 'leads'
  if (g === 'OFFSITE_CONVERSIONS' || g === 'VALUE') return 'compras'
  if (g === 'THRUPLAY') return 'thruplay'
  if (g === 'POST_ENGAGEMENT') return 'engajamento'
  if (g === 'REACH') return 'alcance'
  if (g === 'IMPRESSIONS') return 'impressoes'
  return publico?.site ? 'pagina' : 'conversas'
}

// uma linha de insights da Meta vira números com nome em português
function numeros(d: any, resultado: string) {
  const a = d?.actions
  const m: any = {
    investido: n(d?.spend), impressoes: n(d?.impressions), alcance: n(d?.reach), frequencia: n(d?.frequency),
    cliques: n(d?.clicks), cliques_link: n(d?.inline_link_clicks) || acao(a, ACOES.cliques_link),
    ctr: n(d?.ctr), ctr_link: n(d?.inline_link_click_ctr), cpc: n(d?.cpc), cpc_link: n(d?.cost_per_inline_link_click), cpm: n(d?.cpm),
    conversas: acao(a, ACOES.conversas), pagina: acao(a, ACOES.pagina), leads: acao(a, ACOES.leads), contatos: Math.max(acao(a, ACOES.contatos), acao(a, ACOES.checkout)),
    cadastros: acao(a, ACOES.cadastros), compras: acao(a, ACOES.compras), engajamento: acao(a, ACOES.engajamento),
    video_3s: acao(a, ACOES.video_3s), thruplay: somaVideo(d?.video_thruplay_watched_actions),
    video_25: somaVideo(d?.video_p25_watched_actions), video_50: somaVideo(d?.video_p50_watched_actions),
    video_75: somaVideo(d?.video_p75_watched_actions), video_100: somaVideo(d?.video_p100_watched_actions),
  }
  // o CTR/CPC do link a Meta só manda quando teve clique; sem impressão fica 0
  if (!m.ctr_link && m.impressoes) m.ctr_link = (m.cliques_link / m.impressoes) * 100
  if (!m.cpc_link && m.cliques_link) m.cpc_link = m.investido / m.cliques_link
  m.resultado = resultado === 'alcance' ? m.alcance : resultado === 'impressoes' ? m.impressoes : n(m[resultado])
  m.custo_resultado = m.resultado ? m.investido / m.resultado : null
  return m
}

// ---- situação de veiculação em português simples ----
const SITUACAO: Record<string, [string, string]> = {
  ACTIVE: ['no ar', 'bom'], PAUSED: ['pausado', ''], CAMPAIGN_PAUSED: ['campanha pausada', ''], ADSET_PAUSED: ['conjunto pausado', ''],
  DISAPPROVED: ['reprovado', 'ruim'], WITH_ISSUES: ['com problema', 'ruim'], PENDING_REVIEW: ['em análise', 'aten'], IN_PROCESS: ['processando', 'aten'],
  PREAPPROVED: ['pré-aprovado', 'aten'], PENDING_BILLING_INFO: ['falta pagamento', 'ruim'], DELETED: ['apagado', ''], ARCHIVED: ['arquivado', ''],
}
export const situacao = (s: string | null | undefined) => { const k = String(s || ''); const x = SITUACAO[k] || [k ? k.toLowerCase() : '—', '']; return { codigo: k || null, texto: x[0], tom: x[1] } }

// os motivos de reprovação que mais aparecem (a chave que a Meta devolve em ad_review_feedback); o resto vai com o texto da Meta
const MOTIVO: Array<[RegExp, string]> = [
  [/personal.?attribute|atributo/i, 'o texto fala de característica pessoal de quem vê ("você está acima do peso?", "você tem dívida?")'],
  [/gambling|jogo|lottery|loteria/i, 'jogo de azar ou loteria (precisa de autorização da Meta pra anunciar)'],
  [/landing|destination|destino|non.?functional|broken/i, 'o link de destino não abre ou não confere com o anúncio'],
  [/sensational|sensacional|shock/i, 'conteúdo sensacionalista ou chocante'],
  [/misleading|enganos|false|unrealistic/i, 'promessa enganosa ou exagerada'],
  [/adult|nudity|sexual/i, 'conteúdo adulto ou sugestivo'],
  [/health|saúde|weight|before.?after/i, 'regras de saúde (antes e depois, corpo, peso)'],
  [/financial|financeir|credit|loan|crypto/i, 'produto financeiro (precisa de regras e às vezes autorização)'],
  [/circumvent|evas|cloak/i, 'a Meta achou que o anúncio tenta driblar a análise'],
  [/intellectual|copyright|trademark/i, 'uso de marca ou conteúdo de terceiros'],
  [/grammar|profanity|palavr/i, 'gramática, palavrão ou pontuação fora do padrão'],
  [/payment|billing|pagamento|card/i, 'problema na forma de pagamento da conta'],
  [/text.?overlay|image.?text|texto na imagem/i, 'texto demais na imagem'],
]
const motivoPt = (chave: string, texto: string) => {
  const alvo = `${chave} ${texto}`
  const m = MOTIVO.find(([re]) => re.test(alvo))
  const t = String(texto || '').trim()
  return m ? (t ? `${m[1]} (Meta: ${t})` : m[1]) : t || chave
}
export function motivosDoAnuncio(ad: any): string[] {
  const out: string[] = []
  const fb = ad?.ad_review_feedback
  if (fb?.global) for (const [k, v] of Object.entries(fb.global)) out.push(motivoPt(k, String(v || '')))
  if (fb?.placement_specific) for (const [lugar, obj] of Object.entries<any>(fb.placement_specific)) for (const [k, v] of Object.entries(obj || {})) out.push(`${lugar}: ${motivoPt(k, String(v || ''))}`)
  for (const i of ad?.issues_info || []) out.push(motivoPt(String(i.error_type || ''), String(i.error_summary || i.error_message || '')))
  return [...new Set(out)]
}
const problemas = (o: any) => (o?.issues_info || []).map((i: any) => motivoPt(String(i.error_type || ''), String(i.error_summary || i.error_message || ''))) as string[]

// erro da Meta vira frase que a equipe entende
function explicaErro(e: any) {
  const m = String(e?.message || e)
  if (/expired|session|access token|OAuthException|#190/i.test(m)) return 'a chave de acesso da Meta venceu ou não vale pra esta conta: renovar o token do usuário do sistema (Meta: ' + m + ')'
  if (/permission|#200|#10\b|not authorized|does not exist|cannot be loaded/i.test(m)) return 'o usuário do sistema não tem acesso a esta campanha ou conta (conferir no BM da escola) (Meta: ' + m + ')'
  if (/limit|#17|#4\b|#80004|too many/i.test(m)) return 'a Meta pediu pra esperar um pouco (muitas consultas seguidas). Tenta de novo em alguns minutos'
  return 'a Meta não respondeu os números: ' + m
}

// ---- cache curto ----
const CACHE = new Map<string, { em: number; dados: any }>()
const VALIDADE = 5 * 60e3

export async function numerosDaCampanha(campanha_id: string, periodoPedido: any, opc: { forcar?: boolean } = {}) {
  const periodo = periodoValido(periodoPedido)
  const c = await db.um('campanhas', { id: campanha_id })
  if (!c) throw new Error('campanha não existe')
  const base = { campanha_id: c.id, periodo, periodo_rotulo: PERIODOS[periodo].rotulo, buscado_em: new Date().toISOString() }

  const simulada = !metaReal() || c.simulada || !c.meta_campaign_id || String(c.meta_campaign_id).startsWith('sim_')
  if (simulada) {
    const resultado = qualResultado(null, c.publico)
    const pecas = await Promise.all((c.peca_ids || []).map((id: string) => db.um('pecas', { id }).catch(() => null)))
    return {
      ...base, simulado: true, aviso: 'modo simulado: a Maia não está ligada na Meta de verdade (MAIA_META_REAL) ou a campanha é de teste. Os números ficam zerados.',
      resultado: { tipo: resultado, rotulo: ROTULO_RESULTADO[resultado] }, objetivo: null, otimizacao: null,
      situacao: { campanha: situacao(null), conjunto: situacao(null) }, problemas: [], totais: numeros({}, resultado),
      anuncios: (c.meta_ad_ids || []).map((id: string, i: number) => ({ id, nome: (pecas[i] as any)?.titulo || (pecas[i] as any)?.gancho || `Anúncio ${i + 1}`, situacao: situacao(null), motivos: [], numeros: numeros({}, resultado) })),
    }
  }

  const chave = `${c.id}|${periodo}`
  const guardado = CACHE.get(chave)
  if (!opc.forcar && guardado && Date.now() - guardado.em < VALIDADE) return { ...guardado.dados, do_cache: true }

  try {
    const preset = PERIODOS[periodo].preset
    const [camp, conj, ads, insC, insA] = await Promise.all([
      leMeta(c.meta_campaign_id, { fields: 'name,objective,effective_status,configured_status,issues_info' }),
      c.meta_adset_id ? leMeta(c.meta_adset_id, { fields: 'name,effective_status,optimization_goal,destination_type,issues_info' }) : Promise.resolve(null),
      leMeta(`${c.meta_campaign_id}/ads`, { fields: 'id,name,effective_status,configured_status,ad_review_feedback,issues_info', limit: '100', locale: 'pt_BR' }),
      leMeta(`${c.meta_campaign_id}/insights`, { level: 'campaign', date_preset: preset, fields: CAMPOS.join(',') }),
      leMeta(`${c.meta_campaign_id}/insights`, { level: 'ad', date_preset: preset, fields: ['ad_id', 'ad_name', ...CAMPOS].join(','), limit: '200' }),
    ])
    const resultado = qualResultado(conj?.optimization_goal, c.publico)
    const porAd = new Map<string, any>((insA?.data || []).map((d: any) => [String(d.ad_id), d]))
    const listaAds: any[] = ads?.data || []
    // anúncio que saiu da lista (apagado) mas teve número no período aparece também
    for (const [id, d] of porAd) if (!listaAds.some(a => String(a.id) === id)) listaAds.push({ id, name: d.ad_name, effective_status: 'DELETED' })
    const dados = {
      ...base, simulado: false,
      nome_meta: camp?.name || null, objetivo: camp?.objective || null, otimizacao: conj?.optimization_goal || null, destino: conj?.destination_type || null,
      resultado: { tipo: resultado, rotulo: ROTULO_RESULTADO[resultado] || resultado },
      situacao: { campanha: situacao(camp?.effective_status), conjunto: situacao(conj?.effective_status) },
      problemas: [...problemas(camp), ...problemas(conj)],
      totais: numeros((insC?.data || [])[0] || {}, resultado),
      anuncios: listaAds.map(a => ({ id: String(a.id), nome: a.name || porAd.get(String(a.id))?.ad_name || String(a.id), status: a.configured_status || null, situacao: situacao(a.effective_status), motivos: motivosDoAnuncio(a), numeros: numeros(porAd.get(String(a.id)) || {}, resultado) }))
        .sort((x, y) => y.numeros.investido - x.numeros.investido),
    }
    CACHE.set(chave, { em: Date.now(), dados })
    if (CACHE.size > 300) for (const [k, v] of CACHE) if (Date.now() - v.em > VALIDADE) CACHE.delete(k)
    return dados
  } catch (e: any) { throw new Error(explicaErro(e)) }
}
