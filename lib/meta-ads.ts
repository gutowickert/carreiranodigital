const TOKEN = process.env.FB_ADS_TOKEN || ''
const ACCOUNT = process.env.FB_AD_ACCOUNT_ID || ''
const GRAPH = 'https://graph.facebook.com/v25.0'

export type AdRow = {
  campaign: string
  adset: string
  ad: string
  spend: number
  impressions: number
  clicks: number
}

export type SpendResult = {
  ok: boolean
  total: number
  campaigns: { name: string; spend: number }[]
  ads: AdRow[]
  error?: string
}

// Puxa o gasto real do Meta no período, NÍVEL ANÚNCIO (campanha/conjunto/anúncio).
// Deriva também o agregado por campanha (compatível com quem só usa .campaigns).
export async function getSpend(since: string, until: string): Promise<SpendResult> {
  if (!TOKEN || !ACCOUNT) {
    return { ok: false, total: 0, campaigns: [], ads: [], error: 'Faltam FB_ADS_TOKEN/FB_AD_ACCOUNT_ID' }
  }
  const acct = ACCOUNT.startsWith('act_') ? ACCOUNT : 'act_' + ACCOUNT
  const timeRange = encodeURIComponent(JSON.stringify({ since, until }))
  const fields = 'campaign_name,adset_name,ad_name,spend,impressions,clicks'
  const url = `${GRAPH}/${acct}/insights?level=ad&fields=${fields}&time_range=${timeRange}&limit=1000&access_token=${encodeURIComponent(TOKEN)}`

  try {
    const res = await fetch(url)
    const json = await res.json()
    if (!res.ok) {
      return { ok: false, total: 0, campaigns: [], ads: [], error: JSON.stringify((json && json.error) || json) }
    }
    const rows = (json && json.data) || []
    const ads: AdRow[] = rows.map((r: any) => ({
      campaign: r.campaign_name || '(sem campanha)',
      adset: r.adset_name || '(sem conjunto)',
      ad: r.ad_name || '(sem anúncio)',
      spend: parseFloat(r.spend || '0'),
      impressions: parseInt(r.impressions || '0', 10),
      clicks: parseInt(r.clicks || '0', 10),
    }))

    // Agrega por campanha (mantém compatibilidade com a página Desempenho).
    const campMap: Record<string, number> = {}
    ads.forEach(a => { campMap[a.campaign] = (campMap[a.campaign] || 0) + a.spend })
    const campaigns = Object.entries(campMap).map(([name, spend]) => ({ name, spend }))

    const total = ads.reduce((s, a) => s + (a.spend || 0), 0)
    return { ok: true, total, campaigns, ads }
  } catch (e: any) {
    return { ok: false, total: 0, campaigns: [], ads: [], error: (e && e.message) || 'fetch falhou' }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Conta de anúncio de CLIENTE (projetos em entrega). Mesmo token da escola: a
// conta precisa estar no BM da escola E atribuída ao usuário do sistema dono do
// token — só estar no BM não basta.
// Traz o que importa pra campanha de WhatsApp: conversas iniciadas e o custo delas.

export type InsightsConta = {
  ok: boolean
  error?: string
  conta?: { nome: string; moeda: string; status: number }
  total: { gasto: number; impressoes: number; cliques: number; conversas: number; leads: number; custoConversa: number | null
           gastoSemImposto?: number; impostoPct?: number }
  porDia: { data: string; gasto: number; conversas: number }[]
}

// A Meta cobra PIS/COFINS + ISS por cima do que o gerenciador mostra como "valor
// gasto" (no pré-pago, sai do saldo na hora da recarga). O investido de verdade é
// o gasto + esse %. Fica em Configurações (financeiro) pra ajustar sem código.
export const IMPOSTO_META_CHAVE = 'financeiro.imposto_meta_ads'
export const IMPOSTO_META_PADRAO = 12.15

/** Soma o imposto ao gasto (total e dia a dia) e recalcula o custo por conversa. */
export function comImposto(r: InsightsConta, pct: number): InsightsConta {
  if (!r.ok || !pct) return { ...r, total: { ...r.total, gastoSemImposto: r.total.gasto, impostoPct: pct || 0 } }
  const f = 1 + pct / 100
  const gasto = r.total.gasto * f
  return {
    ...r,
    total: { ...r.total, gasto, gastoSemImposto: r.total.gasto, impostoPct: pct, custoConversa: r.total.conversas ? gasto / r.total.conversas : null },
    porDia: r.porDia.map(d => ({ ...d, gasto: d.gasto * f })),
  }
}

const CONVERSA = ['onsite_conversion.messaging_conversation_started_7d', 'onsite_conversion.total_messaging_connection']

function somaAcao(actions: any[] | undefined, tipos: string[]) {
  if (!Array.isArray(actions)) return 0
  // pega o primeiro tipo presente (os dois de conversa medem a mesma coisa em versões diferentes)
  for (const t of tipos) {
    const a = actions.find((x: any) => x.action_type === t)
    if (a) return parseFloat(a.value || '0')
  }
  return 0
}

export async function getInsightsConta(conta: string, since: string, until: string): Promise<InsightsConta> {
  const vazio = { gasto: 0, impressoes: 0, cliques: 0, conversas: 0, leads: 0, custoConversa: null }
  if (!TOKEN) return { ok: false, error: 'Falta FB_ADS_TOKEN', total: vazio, porDia: [] }
  const acct = 'act_' + String(conta || '').replace(/\D/g, '')
  if (acct === 'act_') return { ok: false, error: 'projeto sem conta de anúncio', total: vazio, porDia: [] }

  const tr = encodeURIComponent(JSON.stringify({ since, until }))
  const tk = encodeURIComponent(TOKEN)
  try {
    const [info, dias] = await Promise.all([
      fetch(`${GRAPH}/${acct}?fields=name,currency,account_status&access_token=${tk}`).then(r => r.json()),
      fetch(`${GRAPH}/${acct}/insights?fields=spend,impressions,clicks,actions&time_range=${tr}&time_increment=1&limit=500&access_token=${tk}`).then(r => r.json()),
    ])
    if (info?.error) return { ok: false, error: traduzErroMeta(info.error), total: vazio, porDia: [] }
    if (dias?.error) return { ok: false, error: traduzErroMeta(dias.error), total: vazio, porDia: [] }

    const porDia = (dias.data || []).map((d: any) => ({
      data: d.date_start,
      gasto: parseFloat(d.spend || '0'),
      conversas: somaAcao(d.actions, CONVERSA),
    }))
    const t = (dias.data || []).reduce((acc: any, d: any) => {
      acc.gasto += parseFloat(d.spend || '0')
      acc.impressoes += parseInt(d.impressions || '0', 10)
      acc.cliques += parseInt(d.clicks || '0', 10)
      acc.conversas += somaAcao(d.actions, CONVERSA)
      acc.leads += somaAcao(d.actions, ['lead', 'onsite_conversion.lead_grouped'])
      return acc
    }, { gasto: 0, impressoes: 0, cliques: 0, conversas: 0, leads: 0 })

    return {
      ok: true,
      conta: { nome: info.name, moeda: info.currency, status: info.account_status },
      total: { ...t, custoConversa: t.conversas ? t.gasto / t.conversas : null },
      porDia,
    }
  } catch (e: any) {
    return { ok: false, error: e?.message || 'falha ao ler a Meta', total: vazio, porDia: [] }
  }
}

// o erro da Meta em português, dizendo o que fazer
function traduzErroMeta(err: any): string {
  const code = err?.code
  if (code === 100 || code === 200 || code === 10 || /permission|permiss/i.test(err?.message || '')) {
    return 'O token da escola não tem acesso a essa conta. No Business Manager: Configurações do negócio → Usuários do sistema → escolher o usuário do token → Adicionar ativos → Contas de anúncio → marcar a do cliente com "Ver desempenho".'
  }
  if (code === 190) return 'O token da Meta expirou ou foi revogado — precisa gerar outro.'
  return err?.message || 'erro da Meta'
}

// ─────────────────────────────────────────────────────────────────────────────
// POR ANÚNCIO, POR DIA. É o que a rotina diária grava em trafego_anuncios_dia pra
// área do cliente responder "qual anúncio está funcionando?". Traz também o que a
// campanha considera resultado (conversa, lead ou compra), porque o painel fala
// na língua do dono e o número que importa muda com o objetivo.

export type AnuncioDia = {
  data: string
  campaign_id: string; campaign_name: string
  adset_id: string; adset_name: string
  ad_id: string; ad_name: string
  objective: string
  gasto: number; impressoes: number; alcance: number; cliques: number
  cliques_link: number   // 29/11 (Recado): só os cliques no link (link_click), não todo clique no anúncio
  conversas: number; leads: number; compras: number
  // infoproduto: quem chegou na página, quem abriu o checkout e quanto as compras somaram (action_values)
  visitas: number; checkouts: number; valor_compras: number
}

const LEAD = ['lead', 'onsite_conversion.lead_grouped', 'leadgen_grouped', 'leadgen.other', 'offsite_conversion.fb_pixel_lead']
const COMPRA = ['purchase', 'offsite_conversion.fb_pixel_purchase', 'omni_purchase']
const CHECKOUT = ['initiate_checkout', 'offsite_conversion.fb_pixel_initiate_checkout', 'omni_initiated_checkout']
const VISITA = ['landing_page_view', 'omni_landing_page_view']
const LINK = ['link_click']

// 16/10 (Oito Posts, painel zerado no meio do dia): um dia só, somando a partir de uma hora (no fuso da conta de anúncios).
// A Meta entrega por hora com o breakdown hourly_stats_aggregated_by_advertiser_time_zone; o alcance não vem por hora (fica 0).
export async function getAnunciosDiaDesdeHora(conta: string, dia: string, hora: number): Promise<{ ok: boolean; error?: string; linhas: AnuncioDia[] }> {
  if (!TOKEN) return { ok: false, error: 'Falta FB_ADS_TOKEN', linhas: [] }
  const acct = 'act_' + String(conta || '').replace(/\D/g, '')
  if (acct === 'act_') return { ok: false, error: 'projeto sem conta de anúncio', linhas: [] }
  const tr = encodeURIComponent(JSON.stringify({ since: dia, until: dia }))
  const fields = 'campaign_id,campaign_name,adset_id,adset_name,ad_id,ad_name,objective,spend,impressions,clicks,actions,action_values'
  let url: string | null = `${GRAPH}/${acct}/insights?level=ad&fields=${fields}&time_range=${tr}&breakdowns=hourly_stats_aggregated_by_advertiser_time_zone&limit=500&access_token=${encodeURIComponent(TOKEN)}`
  const porAnuncio = new Map<string, AnuncioDia>()
  try {
    for (let pagina = 0; url && pagina < 20; pagina++) {
      const json: any = await fetch(url).then(r => r.json())
      if (json?.error) return { ok: false, error: traduzErroMeta(json.error), linhas: [] }
      for (const r of (json.data || [])) {
        const h = parseInt(String(r.hourly_stats_aggregated_by_advertiser_time_zone || '').slice(0, 2), 10)
        if (!r.ad_id || !(h >= hora)) continue
        const a = porAnuncio.get(r.ad_id) || { data: dia, campaign_id: r.campaign_id || '', campaign_name: r.campaign_name || '(sem campanha)', adset_id: r.adset_id || '', adset_name: r.adset_name || '(sem conjunto)',
          ad_id: r.ad_id, ad_name: r.ad_name || '(sem anúncio)', objective: r.objective || '', gasto: 0, impressoes: 0, alcance: 0, cliques: 0, cliques_link: 0, conversas: 0, leads: 0, compras: 0, visitas: 0, checkouts: 0, valor_compras: 0 }
        a.gasto += parseFloat(r.spend || '0'); a.impressoes += parseInt(r.impressions || '0', 10); a.cliques += parseInt(r.clicks || '0', 10); a.cliques_link += somaAcao(r.actions, LINK)
        a.conversas += somaAcao(r.actions, CONVERSA); a.leads += somaAcao(r.actions, LEAD); a.compras += somaAcao(r.actions, COMPRA)
        a.visitas += somaAcao(r.actions, VISITA); a.checkouts += somaAcao(r.actions, CHECKOUT); a.valor_compras += somaAcao(r.action_values, COMPRA)
        porAnuncio.set(r.ad_id, a)
      }
      url = json?.paging?.next || null
    }
    return { ok: true, linhas: [...porAnuncio.values()] }
  } catch (e: any) {
    return { ok: false, error: e?.message || 'falha ao ler a Meta', linhas: [] }
  }
}

export async function getAnunciosDia(conta: string, since: string, until: string): Promise<{ ok: boolean; error?: string; linhas: AnuncioDia[] }> {
  if (!TOKEN) return { ok: false, error: 'Falta FB_ADS_TOKEN', linhas: [] }
  const acct = 'act_' + String(conta || '').replace(/\D/g, '')
  if (acct === 'act_') return { ok: false, error: 'projeto sem conta de anúncio', linhas: [] }
  const tr = encodeURIComponent(JSON.stringify({ since, until }))
  const fields = 'campaign_id,campaign_name,adset_id,adset_name,ad_id,ad_name,objective,spend,impressions,reach,clicks,actions,action_values'
  let url: string | null = `${GRAPH}/${acct}/insights?level=ad&fields=${fields}&time_range=${tr}&time_increment=1&limit=500&access_token=${encodeURIComponent(TOKEN)}`
  const linhas: AnuncioDia[] = []
  try {
    // a Meta pagina: segue o `paging.next` até acabar (30 dias × 20 anúncios passa de 500 linhas)
    for (let pagina = 0; url && pagina < 20; pagina++) {
      const json: any = await fetch(url).then(r => r.json())
      if (json?.error) return { ok: false, error: traduzErroMeta(json.error), linhas }
      for (const r of (json.data || [])) {
        linhas.push({
          data: r.date_start,
          campaign_id: r.campaign_id || '', campaign_name: r.campaign_name || '(sem campanha)',
          adset_id: r.adset_id || '', adset_name: r.adset_name || '(sem conjunto)',
          ad_id: r.ad_id || '', ad_name: r.ad_name || '(sem anúncio)',
          objective: r.objective || '',
          gasto: parseFloat(r.spend || '0'),
          impressoes: parseInt(r.impressions || '0', 10),
          alcance: parseInt(r.reach || '0', 10),
          cliques: parseInt(r.clicks || '0', 10),
          cliques_link: somaAcao(r.actions, LINK),
          conversas: somaAcao(r.actions, CONVERSA),
          leads: somaAcao(r.actions, LEAD),
          compras: somaAcao(r.actions, COMPRA),
          visitas: somaAcao(r.actions, VISITA),
          checkouts: somaAcao(r.actions, CHECKOUT),
          valor_compras: somaAcao(r.action_values, COMPRA),
        })
      }
      url = json?.paging?.next || null
    }
    return { ok: true, linhas: linhas.filter(l => l.ad_id) }
  } catch (e: any) {
    return { ok: false, error: e?.message || 'falha ao ler a Meta', linhas }
  }
}

// O anúncio em si: estado e a imagem do criativo. É a imagem que faz o dono reconhecer
// "ah, aquele anúncio". Em lotes de 50, que é o que a Meta aceita por chamada.
export type DetalheAnuncio = { ad_id: string; status: string; imagem_url: string | null }

export async function getDetalhesAnuncios(adIds: string[]): Promise<Record<string, DetalheAnuncio>> {
  const out: Record<string, DetalheAnuncio> = {}
  if (!TOKEN) return out
  const ids = [...new Set(adIds.filter(Boolean))]
  for (let i = 0; i < ids.length; i += 50) {
    const lote = ids.slice(i, i + 50)
    try {
      const json: any = await fetch(`${GRAPH}/?ids=${lote.join(',')}&fields=effective_status,creative{thumbnail_url,image_url}&access_token=${encodeURIComponent(TOKEN)}`).then(r => r.json())
      if (json?.error) continue
      for (const id of lote) {
        const a = json[id]
        if (!a) continue
        out[id] = { ad_id: id, status: a.effective_status || '', imagem_url: a.creative?.image_url || a.creative?.thumbnail_url || null }
      }
    } catch {}
  }
  return out
}

// Alcance acumulado desde o início do contrato (pessoas únicas). Não dá pra somar o
// alcance dos dias: a mesma pessoa vê em vários dias. Uma chamada, sem time_increment.
export async function getAlcanceTotal(conta: string, since: string, until: string): Promise<number | null> {
  if (!TOKEN) return null
  const acct = 'act_' + String(conta || '').replace(/\D/g, '')
  const tr = encodeURIComponent(JSON.stringify({ since, until }))
  try {
    const json: any = await fetch(`${GRAPH}/${acct}/insights?fields=reach&time_range=${tr}&access_token=${encodeURIComponent(TOKEN)}`).then(r => r.json())
    const v = json?.data?.[0]?.reach
    return v != null ? parseInt(v, 10) : null
  } catch { return null }
}

// ─────────────────────────────────────────────────────────────────────────────
// O ESTADO DA CONTA: ativa ou não, e quanto tem de saldo (pré-pago). É o primeiro
// alerta do monitor das entregas: "conta sem verba" é o que mais para uma campanha
// sem ninguém perceber. Uma chamada leve por cliente.

export type StatusConta = { ok: boolean; error?: string; nome?: string; moeda?: string; status?: number; ativa?: boolean; prepago?: boolean; saldo?: number | null; saldo_texto?: string | null }

export async function getStatusConta(conta: string): Promise<StatusConta> {
  if (!TOKEN) return { ok: false, error: 'Falta FB_ADS_TOKEN' }
  const acct = 'act_' + String(conta || '').replace(/\D/g, '')
  try {
    const j: any = await fetch(`${GRAPH}/${acct}?fields=name,currency,account_status,balance,is_prepay_account,funding_source_details&access_token=${encodeURIComponent(TOKEN)}`).then(r => r.json())
    if (j?.error) return { ok: false, error: traduzErroMeta(j.error) }
    // `balance` vem em centavos. No pré-pago é o que sobra pra gastar; no pós-pago é o que está devendo.
    const saldo = j.balance != null ? Number(j.balance) / 100 : null
    return { ok: true, nome: j.name, moeda: j.currency, status: j.account_status, ativa: j.account_status === 1, prepago: !!j.is_prepay_account, saldo, saldo_texto: j.funding_source_details?.display_string || null }
  } catch (e: any) { return { ok: false, error: e?.message || 'falha ao ler a Meta' } }
}

// 15/10 (Oito, painel zerado): quando cada campanha foi criada, pra deixar de fora as campanhas antigas
export async function campanhasCriadasEm(ids: string[]): Promise<Map<string, string>> {
  const r = new Map<string, string>(), so = [...new Set(ids.filter(Boolean))]
  for (let i = 0; i < so.length && TOKEN; i += 40) {
    const j: any = await fetch(`${GRAPH}/?ids=${so.slice(i, i + 40).join(',')}&fields=created_time&access_token=${encodeURIComponent(TOKEN)}`, { cache: 'no-store' }).then(x => x.json()).catch(() => ({}))
    for (const [id, v] of Object.entries(j || {})) if ((v as any)?.created_time) r.set(id, new Date((v as any).created_time).toISOString())
  }
  return r
}
