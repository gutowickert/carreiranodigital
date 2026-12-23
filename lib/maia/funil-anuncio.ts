// Maia: o FUNIL DO ANÚNCIO que leva pro SITE (01/12, pedido do Guto pro painel do Rodrigo, da Lotérica do Zart).
//   CLIQUES → CHEGOU NA PÁGINA → WHATSAPP → CONVERSOU → COMPROU, com o período (hoje, 7 dias, 30 dias, desde que ligou)
//   e quanto passa de uma etapa pra outra. Uma fonte por etapa, a mais confiável, dita no rótulo:
//   - CLIQUES (pela Meta): cliques no link das campanhas de site do negócio (inline_link_clicks), ao vivo, cache de 5 min.
//     A Meta é a única que vê o clique; o site só vê quem chegou.
//   - CHEGOU NA PÁGINA (pelo site): pessoas diferentes (visitor_id) com page_view vindo do anúncio, no rastro.js do site
//     (site_eventos do banco da escola). "Do anúncio" = a visita tem os utm do link do anúncio (meta.anuncio.site).
//     Mais confiável que a landing_page_view da Meta, que depende do pixel e da atribuição dela.
//   - WHATSAPP (pelo site): dessas pessoas, as que tocaram no botão do WhatsApp (clique_whatsapp). O evento Contact do pixel
//     é o mesmo toque, mas a Meta só conta o que ela atribui ao anúncio.
//   - CONVERSOU (pela Maia): quem mandou mensagem no WhatsApp da loja com o código do site (#Z…). O botão do site põe o
//     código no fim da mensagem; a Maia lê o código (origemDoSite, no atendente) e marca o lead (evento 'site').
//   - COMPROU (pela Maia): desses contatos, os que viraram venda (lead ganho), com o valor.
// SÓ LEITURA na Meta e no banco da escola. Nada daqui grava, menos marcaSite (o evento do lead, no atendimento).
import { maiaDb as db, maiaLocal } from './db'
import { metaReal, leMeta, contaAct, siteDoAnuncio } from './meta'
import { vendasDe, eventosDeVenda } from './funil'

export type PerFunil = 'hoje' | '7d' | '30d' | 'desde'
export const PER_FUNIL: Record<PerFunil, string> = { hoje: 'hoje', '7d': 'últimos 7 dias', '30d': 'últimos 30 dias', desde: 'desde que a Maia começou' }
export const perFunil = (p: any): PerFunil => (p in PER_FUNIL ? p : '7d') as PerFunil

// ---------- o período, no dia do Brasil (o servidor é UTC) ----------
const diaBR = (ms = Date.now()) => new Date(ms - 3 * 3600e3).toISOString().slice(0, 10)
export function periodoFunil(p: PerFunil, neg: any, agora = Date.now()) {
  const hoje = diaBR(agora)
  const menos = (n: number) => new Date(Date.parse(hoje) - n * 86400e3).toISOString().slice(0, 10)
  const inicio = neg?.criado_em ? diaBR(Date.parse(neg.criado_em)) : menos(29)
  const desde = p === 'hoje' ? hoje : p === '7d' ? menos(6) : p === '30d' ? menos(29) : inicio
  return {
    periodo: p, rotulo: p === 'desde' ? `desde ${desde.slice(8, 10)}/${desde.slice(5, 7)}, quando a Maia começou` : PER_FUNIL[p],
    desde, ate: hoje,                                                   // dias no Brasil (o que vai pra Meta)
    de_iso: desde + 'T03:00:00.000Z', ate_iso: new Date(agora).toISOString(),   // o mesmo intervalo em UTC (o que vai pro banco)
  }
}

// ---------- o site do anúncio ----------
// o link do anúncio (meta.anuncio.site, ou o de uma campanha de site): o domínio e os utm que marcam a visita como "do anúncio"
export function siteDoFunil(neg: any, camps: any[] = []) {
  const url = siteDoAnuncio(neg) || camps.map(c => String(c?.publico?.site || '')).find(s => /^https:\/\//.test(s)) || ''
  if (!url) return null
  try {
    const u = new URL(url)
    const utm: Record<string, string> = {}
    for (const k of ['utm_source', 'utm_medium', 'utm_campaign']) { const v = u.searchParams.get(k); if (v) utm[k] = v }
    return { url, host: u.hostname.replace(/^www\./, ''), utm }
  } catch { return null }
}
// a visita veio do anúncio? Os utm do link do anúncio batem (o rastro.js guarda os utm da 1ª chegada e manda em todo evento).
// Sem utm no link, vale o fbclid (a Meta põe em todo clique; também vem de link orgânico do Facebook, por isso é o plano B)
export function doAnuncio(ev: any, site: { utm: Record<string, string> } | null) {
  if (!site) return false
  const ks = Object.keys(site.utm)
  if (ks.length) return ks.every(k => String(ev?.[k] || '') === site.utm[k])
  return !!ev?.fbclid
}
const doHost = (ev: any, host: string) => { try { return new URL(String(ev?.url || '')).hostname.replace(/^www\./, '') === host } catch { return false } }

// ---------- o banco da escola (site_eventos, gravado pelo /api/track) ----------
// No modo local (testes), a tabela é .maia-local/site_eventos.json (pelo maiaDb, que lê o arquivo)
const CAMPOS_EV = 'evento,visitor_id,ref,url,utm_source,utm_medium,utm_campaign,utm_content,fbclid,criado_em'
async function escola(caminho: string): Promise<any[]> {
  const U = process.env.NEXT_PUBLIC_SUPABASE_URL, K = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!U || !K) throw new Error('sem o banco da escola (site_eventos)')
  const r = await fetch(`${U}/rest/v1/${caminho}`, { headers: { apikey: K, Authorization: 'Bearer ' + K }, cache: 'no-store', signal: AbortSignal.timeout(15000) })
  if (!r.ok) throw new Error('site_eventos ' + r.status)
  return r.json()
}
export async function eventosDoSite(host: string, de: string, ate: string): Promise<any[]> {
  if (maiaLocal()) return (await db.lista('site_eventos')).filter(e => doHost(e, host) && e.criado_em >= de && e.criado_em <= ate)
  const out: any[] = []
  for (let off = 0; off < 50000; off += 1000) {
    const parte = await escola(`site_eventos?url=ilike.${encodeURIComponent('*' + host + '*')}&criado_em=gte.${encodeURIComponent(de)}&criado_em=lte.${encodeURIComponent(ate)}&select=${CAMPOS_EV}&order=criado_em.asc&limit=1000&offset=${off}`)
    out.push(...parte.filter(e => doHost(e, host)))
    if (parte.length < 1000) break
  }
  return out
}
async function visitasDoCodigo(ref: string): Promise<any[]> {
  if (maiaLocal()) return db.lista('site_eventos', { ref }, { ordem: 'criado_em' })
  return escola(`site_eventos?ref=eq.${encodeURIComponent(ref)}&select=${CAMPOS_EV}&order=criado_em.asc&limit=50`)
}

// ---------- o código do site na mensagem (#Z…) ----------
// O rastro.js põe " #<código>" no fim da mensagem do botão do WhatsApp: uma letra + 5 (letras sem I/O e números sem 0/1)
const CODIGO = /#([A-Z][A-HJ-NP-Z2-9]{5})(?![A-Za-z0-9])/g
export function codigoDoSite(texto: string): string | null {
  const ms = [...String(texto || '').matchAll(CODIGO)]
  return ms.length ? ms[ms.length - 1][1] : null
}
// a mensagem tem código do site? Confere no rastro e diz se a visita veio do anúncio. null = sem código ou código que o
// site nunca registrou (um "#PROMO1" qualquer não vira origem). Nunca derruba o atendimento (quem chama põe .catch)
export async function origemDoSite(neg: any, texto: string) {
  const ref = codigoDoSite(texto)
  if (!ref) return null
  const site = siteDoFunil(neg)
  let vs = await visitasDoCodigo(ref)
  if (site) vs = vs.filter(e => doHost(e, site.host))
  if (!vs.length) return null
  const ad = vs.find(e => doAnuncio(e, site))
  const v = ad || vs[0]
  return { ref, anuncio: !!ad, utm_campaign: v.utm_campaign || null, utm_content: v.utm_content || null, fbclid: ad?.fbclid || null, visitou_em: vs[0].criado_em, clicou_whatsapp: vs.some(e => e.evento === 'clique_whatsapp') }
}
// marca o lead com o código do site (uma vez por lead e código): é o que o funil conta em CONVERSOU
export async function marcaSite(neg: any, lead: any, s: NonNullable<Awaited<ReturnType<typeof origemDoSite>>>) {
  const ja = (await db.lista('lead_eventos', { negocio_id: neg.id, lead_id: lead.id, tipo: 'site' })).some(e => e.detalhe?.ref === s.ref)
  if (!ja) await db.insere('lead_eventos', { negocio_id: neg.id, lead_id: lead.id, tipo: 'site', autor: 'maia', detalhe: s })
}

// 08/12: de QUAL anúncio o contato veio (pra julgar cada anúncio pelas conversas e vendas que ele trouxe). O referral da Meta
// (anuncio_ref, quando a pessoa tocou no anúncio e caiu direto no WhatsApp) ou, no anúncio que leva pro site, o id do anúncio
// que o link leva no utm_content ({{ad.id}}) e que a Maia guardou no evento 'site' do lead ao ler o #Z… (só visita do anúncio).
// `em` = quando chegou por ele. evs = os lead_eventos do lead (qualquer tipo, qualquer ordem). null = não dá pra saber
export function anuncioDoLead(lead: any, evs: any[] = []): { id: string; em: string; pelo_site: boolean } | null {
  if (lead?.anuncio_ref) return { id: String(lead.anuncio_ref), em: String(lead.criado_em || ''), pelo_site: false }
  const s = evs.filter(e => e?.tipo === 'site' && e.lead_id === lead?.id && e.detalhe?.anuncio === true && e.detalhe?.utm_content)
    .sort((a, b) => (a.criado_em < b.criado_em ? -1 : 1))[0]
  return s ? { id: String(s.detalhe.utm_content), em: String(s.criado_em || lead.criado_em || ''), pelo_site: true } : null
}

// 23/12 (Zart; Guto: "por que não marcou o anúncio?"): de vez em quando (7 de 150 desde 16/12) a mensagem pronta
// do anúncio direto no WhatsApp chega SEM a etiqueta da Meta (referral) e o contato nascia 'organico'. Com a frase pronta da Meta na
// 1ª mensagem e o negócio recebendo clique de anúncio nos últimos 3 dias, a origem é 'anuncio' (sem dizer qual: não dá pra saber)
export const fraseDoAnuncio = (t: string) => /^\s*(ola! posso (ter|saber) mais informacoes sobre (isso|isto)\?|¡?hola! (quiero mas informacion|me gustaria conseguir mas informacion sobre esto))/.test(String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''))
export async function anuncioSemEtiqueta(neg: any, texto: string, agora = Date.now()) {
  if (!fraseDoAnuncio(texto)) return false
  const ult = (await db.lista('lead_eventos', { negocio_id: neg.id, tipo: 'ctwa' }, { ordem: 'criado_em', desc: true, limite: 1 }))[0]
  return !!ult && agora - Date.parse(ult.criado_em) < 3 * 86400e3
}

// ---------- a Meta: cliques no link das campanhas de site ----------
const n = (v: any) => (v == null || v === '' || isNaN(Number(v)) ? 0 : Number(v))
const acao = (lista: any[] | undefined, tipos: string[]) => { for (const t of tipos) { const a = (lista || []).find((x: any) => x?.action_type === t); if (a) return n(a.value) } return 0 }
const CACHE = new Map<string, { em: number; dados: any }>()
export async function numerosDaMeta(neg: any, camps: any[], desde: string, ate: string, forcar = false) {
  if (!metaReal()) return { ok: false as const, motivo: 'a Maia não está ligada na Meta neste servidor (modo simulado)' }
  // as campanhas de site deste negócio (as do banco) e, pela conta, as da Maia que levaram gente pra página (inclui
  // campanha apagada do banco: o histórico de "desde que ligou" não some)
  const ids = new Set(camps.filter(c => c.publico?.site && c.meta_campaign_id && !String(c.meta_campaign_id).startsWith('sim_')).map(c => String(c.meta_campaign_id)))
  const conta = neg?.meta?.ad_account_id
  if (!conta && !ids.size) return { ok: false as const, motivo: 'nenhuma campanha de site na Meta ainda' }
  const chave = `${neg.id}|${desde}|${ate}`
  const g = CACHE.get(chave)
  if (!forcar && g && Date.now() - g.em < 5 * 60e3) return g.dados
  const time_range = JSON.stringify({ since: desde, until: ate })
  const fields = 'campaign_id,campaign_name,ad_id,ad_name,spend,inline_link_clicks,actions'
  // a campanha de site mais recente do negócio (a que está valendo: os ids mudam quando ela é recriada)
  const atual = camps.filter(c => c.publico?.site && c.meta_campaign_id && !String(c.meta_campaign_id).startsWith('sim_'))
    .sort((a, b) => (String(b.ativada_em || b.criado_em) > String(a.ativada_em || a.criado_em) ? 1 : -1))[0] || null
  let linhas: any[] = [], adsAtual: any[] = []
  try {
    const vale = (r: any) => ids.has(String(r.campaign_id)) || (/maia/i.test(String(r.campaign_name || '')) && acao(r.actions, ['landing_page_view', 'omni_landing_page_view']) > 0)
    const [ins, ads] = await Promise.all([
      conta
        ? leMeta(`${contaAct(conta)}/insights`, { level: 'ad', time_range, fields, limit: '500' }).then((j: any) => (j?.data || []).filter(vale))
        : Promise.all([...ids].map(id => leMeta(`${id}/insights`, { level: 'ad', time_range, fields, limit: '500' }).then((j: any) => j?.data || []))).then(x => x.flat()),
      atual ? leMeta(`${atual.meta_campaign_id}/ads`, { fields: 'id,name,effective_status,ad_review_feedback,issues_info', limit: '100', locale: 'pt_BR' }).then((j: any) => j?.data || []).catch(() => []) : Promise.resolve([]),
    ])
    linhas = ins; adsAtual = ads
  } catch (e: any) { return { ok: false as const, motivo: 'a Meta não respondeu agora (' + String(e?.message || e).slice(0, 160) + ')' } }
  const contatosDe = (r: any) => acao(r?.actions, ['contact_total', 'offsite_conversion.fb_pixel_contact', 'contact'])
  // por anúncio: os da campanha atual (mesmo sem gasto ainda, com a situação) + os que gastaram no período
  const { situacao, motivosDoAnuncio } = await import('./campanha-numeros')
  const pecas = atual ? await Promise.all((atual.peca_ids || []).map((id: string) => db.um('pecas', { id }).catch(() => null))) : []
  const nomeAmigo = (adId: string, nomeMeta: string) => {
    const i = atual ? (atual.meta_ad_ids || []).map(String).indexOf(String(adId)) : -1
    const p: any = i >= 0 ? pecas[i] : null
    return String(p?.gancho || p?.titulo || String(nomeMeta || '').split(' · ').pop() || 'Anúncio').slice(0, 90)
  }
  const porAd = new Map<string, any>()
  for (const a of adsAtual) porAd.set(String(a.id), { id: String(a.id), nome: nomeAmigo(a.id, a.name), meta: a, investido: 0, whatsapp: 0 })
  for (const r of linhas) {
    const k = String(r.ad_id), x = porAd.get(k) || { id: k, nome: nomeAmigo(k, r.ad_name), meta: null, investido: 0, whatsapp: 0 }
    x.investido += n(r.spend); x.whatsapp += contatosDe(r); porAd.set(k, x)
  }
  const anuncios = [...porAd.values()].map(x => {
    const s = x.meta ? situacao(x.meta.effective_status) : { codigo: null, texto: 'campanha anterior', tom: '' }
    const motivos = x.meta ? motivosDoAnuncio(x.meta).map(m => m.replace(/\s*\(Meta:.*\)\s*$/, '')) : []
    const investido = Math.round(x.investido * 100) / 100
    return { id: x.id, nome: x.nome, investido, whatsapp: x.whatsapp, fonte: 'pelo Facebook', custo_whatsapp: x.whatsapp ? Math.round((investido / x.whatsapp) * 100) / 100 : null, situacao: s.texto, tom: s.tom, motivo: motivos[0] || null, atual: !!x.meta }
  }).sort((a, b) => Number(b.atual) - Number(a.atual) || b.investido - a.investido)
  const dados = {
    ok: true as const, campanhas: new Set(linhas.map(r => String(r.campaign_id))).size,
    cliques: linhas.reduce((s, r) => s + (n(r.inline_link_clicks) || acao(r.actions, ['link_click'])), 0),
    pagina: linhas.reduce((s, r) => s + acao(r.actions, ['landing_page_view', 'omni_landing_page_view']), 0),
    contatos: linhas.reduce((s, r) => s + contatosDe(r), 0),
    investido: Math.round(linhas.reduce((s, r) => s + n(r.spend), 0) * 100) / 100,
    anuncios,
  }
  CACHE.set(chave, { em: Date.now(), dados })
  if (CACHE.size > 200) for (const [k, v] of CACHE) if (Date.now() - v.em > 5 * 60e3) CACHE.delete(k)
  return dados
}

// ---------- a conta (pura, testada) ----------
export const taxa = (a: number | null, b: number | null) => (a && b != null ? Math.round((b / a) * 1000) / 10 : null)
export function contaSite(eventos: any[], site: { utm: Record<string, string> } | null) {
  const pagina = new Set<string>(), whatsapp = new Set<string>(), refs = new Set<string>()
  for (const e of eventos) {
    if (!doAnuncio(e, site)) continue
    const quem = String(e.visitor_id || e.ref || '')
    if (!quem) continue
    if (e.evento === 'page_view') pagina.add(quem)
    if (e.evento === 'clique_whatsapp') whatsapp.add(quem)
    if (e.ref) refs.add(String(e.ref))
  }
  return { pagina: pagina.size, whatsapp: whatsapp.size, refs }
}
// os contatos que chegaram do anúncio pelo site no período: o evento 'site' do lead (gravado pela Maia ao ler o #Z) com a
// visita do anúncio, ou com um código que o site viu vir do anúncio no período
export function contaConversas(eventosSite: any[], leads: any[], refsDoAnuncio: Set<string>, de: string, ate: string) {
  const ids = new Set<string>()
  for (const e of eventosSite) if (e.criado_em >= de && e.criado_em <= ate && (e.detalhe?.anuncio === true || refsDoAnuncio.has(String(e.detalhe?.ref || '')))) ids.add(e.lead_id)
  const ls = leads.filter(l => ids.has(l.id))
  const ganhos = ls.filter(l => l.etapa === 'ganho')
  return { conversou: ls.length, comprou: ganhos.length, valor: Math.round(ganhos.reduce((s, l) => s + (Number(l.valor) || 0), 0) * 100) / 100 }
}
export function montaEtapas(x: { cliques: number | null; pagina: number; whatsapp: number; conversou: number; comprou: number; valor: number }) {
  const etapas = [
    { chave: 'cliques', rotulo: 'Cliques no anúncio', fonte: 'pela Meta', n: x.cliques, explica: 'vezes que tocaram no anúncio pra abrir a página' },
    { chave: 'pagina', rotulo: 'Chegaram na página', fonte: 'pelo site', n: x.pagina, explica: 'pessoas que abriram a página dos bolões vindo do anúncio' },
    { chave: 'whatsapp', rotulo: 'Tocaram no WhatsApp', fonte: 'pelo site', n: x.whatsapp, explica: 'dessas pessoas, as que tocaram no botão do WhatsApp' },
    { chave: 'conversou', rotulo: 'Conversaram', fonte: 'pela Maia', n: x.conversou, explica: 'mandaram mensagem no WhatsApp da loja com o código da página' },
    { chave: 'comprou', rotulo: 'Compraram', fonte: 'pela Maia', n: x.comprou, valor: x.valor, explica: 'desses contatos, os que viraram venda' },
  ]
  return etapas.map((e, i) => ({ ...e, taxa: i ? taxa(etapas[i - 1].n, e.n) : null }))
}

// vendas que vieram do anúncio no período (venda marcada no período, de contato que veio do anúncio: pelo clique direto no
// WhatsApp, pelo #Z do site com visita do anúncio, ou marcado como anúncio) e a conta do retorno
// 08/12: com `eventosVenda` (os eventos 'ganho' e 'comprovante' do negócio), cada compra do período conta com o valor dela (o mesmo
// cliente comprando 2 vezes = 2 vendas); sem eles, a conta antiga (1 lead ganho = 1 venda com o lead.valor)
export function trafego(x: { investido: number | null; whatsapp: number; leads: any[]; eventosSite: any[]; refs: Set<string>; de: string; ate: string; eventosVenda?: any[] }) {
  const r2 = (v: number) => Math.round(v * 100) / 100
  const pelosite = new Set(x.eventosSite.filter(e => e.detalhe?.anuncio === true || x.refs.has(String(e.detalhe?.ref || ''))).map(e => e.lead_id))
  const doAd = (l: any) => l.origem === 'anuncio' || !!l.anuncio_ref || pelosite.has(l.id)
  const vendas = x.eventosVenda
    ? vendasDe(x.leads.filter(doAd), x.eventosVenda).filter(v => v.em >= x.de && v.em <= x.ate)
    : x.leads.filter(l => l.etapa === 'ganho' && l.ganho_em && l.ganho_em >= x.de && l.ganho_em <= x.ate && doAd(l)).map(l => ({ valor: Number(l.valor) || 0 }))
  const vendido = r2(vendas.reduce((s, v) => s + v.valor, 0))
  const inv = x.investido
  return {
    investido: inv, whatsapp: x.whatsapp, custo_whatsapp: inv != null && x.whatsapp ? r2(inv / x.whatsapp) : null,
    vendas: vendas.length, vendido, retorno: inv ? r2(vendido / inv) : null,
  }
}

// por anúncio, quem chegou no WhatsApp vem do SITE quando o link do anúncio leva o id dele (utm_content={{ad.id}}): aí bate
// com o total. Sem isso, fica o que a Meta conta (evento Contact do pixel), dito na fonte
export function porAnuncioDoSite(anuncios: any[], eventos: any[], site: { utm: Record<string, string> } | null) {
  const porAd = new Map<string, Set<string>>()
  for (const e of eventos) if (e.evento === 'clique_whatsapp' && e.utm_content && doAnuncio(e, site)) (porAd.get(String(e.utm_content)) || porAd.set(String(e.utm_content), new Set()).get(String(e.utm_content))!).add(String(e.visitor_id || e.ref))
  const temId = eventos.some(e => e.utm_content && anuncios.some(a => a.id === String(e.utm_content)))
  if (!temId) return anuncios
  return anuncios.map(a => { const w = porAd.get(a.id)?.size || 0; return { ...a, whatsapp: w, fonte: 'pelo site', custo_whatsapp: w ? Math.round((a.investido / w) * 100) / 100 : null } })
}

// ---------- tudo junto (o painel do dono e o da equipe chamam isto) ----------
export async function funilDoAnuncio(neg: any, pedido: any, opc: { forcar?: boolean; agora?: number } = {}) {
  const p = perFunil(pedido)
  const per = periodoFunil(p, neg, opc.agora)
  const camps = await db.lista('campanhas', { negocio_id: neg.id })
  const site = siteDoFunil(neg, camps)
  const base = { periodo: p, rotulo: per.rotulo, desde: per.desde, ate: per.ate, buscado_em: new Date().toISOString() }
  if (!site) return { ...base, disponivel: false, motivo: 'o negócio não anuncia pra um site (o funil é do anúncio que leva pra página e dali pro WhatsApp)' }
  const [evs, meta, evLead, leads, evVenda] = await Promise.all([
    eventosDoSite(site.host, per.de_iso, per.ate_iso).catch((e: any) => ({ erro: String(e?.message || e) })),
    numerosDaMeta(neg, camps, per.desde, per.ate, !!opc.forcar),
    db.lista('lead_eventos', { negocio_id: neg.id, tipo: 'site' }),
    db.lista('leads', { negocio_id: neg.id }),
    eventosDeVenda(neg.id),   // 08/12: cada compra conta (eventos 'ganho')
  ])
  const erroSite = Array.isArray(evs) ? null : evs.erro
  const s = contaSite(Array.isArray(evs) ? evs : [], site)
  const c = contaConversas(evLead, leads, s.refs, per.de_iso, per.ate_iso)
  const cliques = meta.ok ? meta.cliques : null
  // o bloco de TRÁFEGO (01/12, pro Rodrigo acompanhar): investido, quem chegou no WhatsApp, custo por chegada, vendas do anúncio
  const t = trafego({ investido: meta.ok ? meta.investido : null, whatsapp: s.whatsapp, leads, eventosSite: evLead, refs: s.refs, de: per.de_iso, ate: per.ate_iso, eventosVenda: evVenda })
  return {
    trafego: { ...t, anuncios: meta.ok ? porAnuncioDoSite(meta.anuncios, Array.isArray(evs) ? evs : [], site) : [] },
    ...base, disponivel: true, site: site.url.split('?')[0],
    etapas: montaEtapas({ cliques, pagina: s.pagina, whatsapp: s.whatsapp, conversou: c.conversou, comprou: c.comprou, valor: c.valor }),
    investido: meta.ok ? meta.investido : null,
    custo_conversa: meta.ok && meta.investido && c.conversou ? Math.round((meta.investido / c.conversou) * 100) / 100 : null,
    meta: meta.ok ? { campanhas: meta.campanhas, pagina: meta.pagina, contatos: meta.contatos } : { erro: meta.motivo },
    site_erro: erroSite,
  }
}
