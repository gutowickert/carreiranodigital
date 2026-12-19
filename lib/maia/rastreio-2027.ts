// Maia: o RASTREIO do funil "Contrata a Maia 2027" (#CONTRATAMAIA / #MAIA2027), do anúncio até a reserva paga (18/12).
// Guto: "funil sempre com rastreio" e "quero que esse seja o produto da escola". O caminho:
//   anúncio Meta → carreiranodigital.com/maia (pixel 3968641693466078) → botão do WhatsApp com "#CONTRATAMAIA-<utm_content> · <final do
//   visitante>" → a vendedora (lib/maia/vendedora.ts) qualifica e marca a ligação → o vendedor da vez faz a reserva de R$ 500 NA LIGAÇÃO.
// O que este arquivo faz:
//   - metaDoVisitante: acha o clique_wa do visitante no site_eventos (o mesmo jeito do origemMaia2027) e devolve fbp, fbc, url, ip, ua.
//   - enviaLeadMeta / enviaLigacaoMeta / Purchase: eventos server-side (CAPI) pro pixel da página, com event_id fixo por lead
//     ('cm27-lead-<id>', 'cm27-schedule-<id>', 'cm27-purchase-<id>') e a hora gravada em qualificacao.maia_rastreio (nunca manda duas vezes).
//   - criaLinkReserva: o link de pagamento de R$ 500 no Asaas da escola (o vendedor manda na ligação; a Maia NUNCA manda link pro lead).
//   - confereReservas: pra rotina de hora em hora; pagou → etapa 'ganho', andamento, aviso pro vendedor e pro Guto e Purchase pra Meta.
// Contrato com o painel (outra frente): qualificacao.maia_rastreio = { visitante?, lead_meta_em?, ligacao_meta_em?, ligacao_em?,
// ligacao_resultado? (o painel grava), reserva?: { link_url, link_id, criado_em, pago_em?, valor?, forma? }, purchase_meta_em? }.
// Sempre MESCLA em qualificacao (relê o lead e grava só a chave nova). Nunca derruba a conversa: tudo devolve { ok, erro? }.
// Em teste: OITO_LOCAL/MAIA_LOCAL = nada sai pra Meta nem pro Asaas (simulado). globalThis.__rastreio2027Fake { capi(ev), asaas(caminho,
// opts) (devolve undefined = não tratou), visita(visitante) } e globalThis.__maiaEscolaFake { umLead(id), leadsMaia2027() } trocam o banco.
import { createHash } from 'node:crypto'
import { codigoMaia2027 } from './origem-loterica'

export const PIXEL_MAIA = () => String(process.env.MAIA2027_PIXEL_ID || '3968641693466078').trim()   // o pixel da página /maia
export const URL_MAIA = 'https://www.carreiranodigital.com/maia'
export const RESERVA_VALOR = 500
const NOME = 'Contrata a Maia 2027'
const GRAPH = 'https://graph.facebook.com/v25.0'

const local = () => process.env.OITO_LOCAL === '1' || process.env.MAIA_LOCAL === '1'
const fakeR = () => (globalThis as any).__rastreio2027Fake as any
const fakeE = () => (globalThis as any).__maiaEscolaFake as any
type Res = { ok: boolean; erro?: string; pulou?: string; simulado?: boolean; patch?: Record<string, any> }

// ---------- o lead (relido sempre antes de gravar, pra mesclar com o que outra parte do sistema gravou) ----------
async function leadAtual(lead: any): Promise<any> {
  if (!lead?.id) return lead
  const f = fakeE()
  if (f) return (f.umLead ? await f.umLead(lead.id) : null) || lead
  try {
    const { supabaseAdmin: sb } = await import('@/lib/supabase-admin')
    const { data } = await sb.from('leads').select('id, nome, whatsapp, qualificacao, utm_content, fbclid, fbp, fbc').eq('id', lead.id).maybeSingle()
    return data ? { ...lead, ...data } : lead
  } catch { return lead }
}
// mescla um pedaço em qualificacao.maia_rastreio (e, se vier, outras chaves de qualificacao) e devolve a qualificacao nova
async function gravaRastreio(lead: any, patch: Record<string, any>, extraQ: Record<string, any> = {}) {
  const atual = await leadAtual(lead)
  const q = { ...(atual?.qualificacao || lead?.qualificacao || {}) }
  const novo = { ...q, ...extraQ, maia_rastreio: { ...(q.maia_rastreio || {}), ...patch } }
  const f = fakeE()
  if (f) await f.atualizaLead(lead.id, { qualificacao: novo })
  else {
    const { supabaseAdmin: sb } = await import('@/lib/supabase-admin')
    await sb.from('leads').update({ qualificacao: novo }).eq('id', lead.id)
  }
  if (lead) lead.qualificacao = novo
  return novo
}

// ---------- a visita no site (o clique no botão do WhatsApp) ----------
export type Visita = { visitante: string | null; fbp: string | null; fbc: string | null; url: string | null; ip: string | null; ua: string | null; fbclid: string | null }
// lead (usa qualificacao.maia_rastreio.visitante) e/ou os textos do cliente (o código "#CONTRATAMAIA-v1 · abc123")
export async function metaDoVisitante(lead: any, textos: string[] = []): Promise<Visita | null> {
  const visitante = (codigoMaia2027(textos)?.visitante || lead?.qualificacao?.maia_rastreio?.visitante || null) as string | null
  let ev: any = null
  if (visitante) {
    const f = fakeR()
    if (f?.visita) ev = await f.visita(visitante)
    else if (!(globalThis as any).__maiaAgendaFake && !local()) {
      try {
        const { supabaseAdmin: sb } = await import('@/lib/supabase-admin')
        const { data } = await sb.from('site_eventos').select('url, fbclid, meta, user_agent, client_ip, criado_em')
          .like('visitor_id', `%${visitante}`).eq('evento', 'clique_wa').order('criado_em', { ascending: false }).limit(1)
        ev = data?.[0] || null
      } catch { ev = null }
    }
  }
  const fbclid = ev?.fbclid || lead?.fbclid || null
  // fbc: o que a página gravou (cookie _fbc); sem ele, montado do fbclid com a hora do clique (formato fb.1.<ms>.<fbclid>)
  const fbc = ev?.meta?.fbc || lead?.fbc || (fbclid ? `fb.1.${Date.parse(ev?.criado_em || '') || Date.now()}.${fbclid}` : null)
  const fbp = ev?.meta?.fbp || lead?.fbp || null
  if (!visitante && !fbc && !fbp) return null
  return { visitante, fbp, fbc, url: ev?.url || null, ip: ev?.client_ip || null, ua: ev?.user_agent || null, fbclid }
}

// ---------- o envio pra Meta (CAPI) ----------
const sha = (v?: string | null) => { const s = String(v || '').trim().toLowerCase(); return s ? createHash('sha256').update(s).digest('hex') : undefined }
const shaFone = (v?: string | null) => { let d = String(v || '').replace(/\D/g, ''); if (!d) return undefined; if (!d.startsWith('55')) d = '55' + d; return createHash('sha256').update(d).digest('hex') }

export type EventoMeta = {
  eventName: 'Lead' | 'Schedule' | 'Purchase'; eventId: string; eventTime?: number; eventSourceUrl: string; actionSource: 'website' | 'chat' | 'business_messaging'
  ctwaClid?: string | null
  phone: string | null; firstName: string | null; externalId: string; fbc: string | null; fbp: string | null; clientIp: string | null; userAgent: string | null
  customData: Record<string, any>; pixel: string
}
// action_source: 'website' quando temos o navegador da visita (user agent do clique_wa; a Meta exige client_user_agent pra 'website'),
// assim o evento casa com o PageView/clique do pixel (fbp, fbc, ip, ua) e ajuda a campanha de Vendas do site; sem a visita, 'chat'
// (a conversão aconteceu na conversa do WhatsApp, igual ao lib/maia/capi-site.ts).
async function montaEvento(lead: any, nome: EventoMeta['eventName'], eventId: string, custom: Record<string, any>, textos: string[] = [], quando?: Date): Promise<EventoMeta> {
  const v = await metaDoVisitante(lead, textos).catch(() => null)
  // 19/12: veio do anúncio de clique pro WhatsApp (carrossel) e não passou pelo site: o evento vai como conversa de WhatsApp, com o
  // ctwa_clid (é o que liga o evento ao clique no anúncio). Se a Meta recusar, enviaEvento manda de novo como 'chat'.
  const ctwa = lead?.ctwa_clid || lead?.qualificacao?.maia_rastreio?.ctwa_clid || null
  return {
    eventName: nome, eventId, eventTime: Math.floor((quando || new Date()).getTime() / 1000),
    eventSourceUrl: v?.url || URL_MAIA, actionSource: v?.ua ? 'website' : ctwa ? 'business_messaging' : 'chat', ctwaClid: v?.ua ? null : ctwa,
    phone: lead?.whatsapp || null, firstName: String(lead?.nome || '').split(' ')[0] || null, externalId: String(lead.id),
    fbc: v?.fbc || null, fbp: v?.fbp || null, clientIp: v?.ip || null, userAgent: v?.ua || null,
    customData: { content_name: NOME, content_category: 'maia2027', ...custom }, pixel: PIXEL_MAIA(),
  }
}

async function enviaEvento(ev: EventoMeta): Promise<Res> {
  const f = fakeR()
  if (f?.capi) { const r = await f.capi(ev); return { ok: r?.ok !== false, simulado: true, ...(r?.erro ? { erro: r.erro } : {}) } }
  if (local()) { console.log(`[meta simulado] ${ev.eventName} ${ev.eventId} pixel ${ev.pixel} (${ev.actionSource}, fbc ${ev.fbc ? 'sim' : 'não'}, fbp ${ev.fbp ? 'sim' : 'não'})`); return { ok: true, simulado: true } }
  // 19/12: WhatsApp direto (ctwa_clid): sempre pelo caminho 2 (a lib/capi.ts não manda messaging_channel nem ctwa_clid); recusou → 'chat'
  if (ev.actionSource === 'business_messaging') {
    const r = await enviaDireto(ev)
    if (r.ok) return r
    const r2 = await enviaDireto({ ...ev, actionSource: 'chat', ctwaClid: null })
    return r2.ok ? { ...r2, erro: 'business_messaging recusado (' + (r.erro || '?') + '), foi como chat' } : r2
  }
  // 1) o pixel do lib/capi.ts (FB_PIXEL_ID) é o da página: usa a lib (o mesmo log em webhook_logs 'capi-<evento>')
  if (String(process.env.FB_PIXEL_ID || '').trim() === ev.pixel) {
    const { sendCapiEvent } = await import('@/lib/capi')
    return sendCapiEvent({
      eventName: ev.eventName, eventId: ev.eventId, eventSourceUrl: ev.eventSourceUrl, actionSource: ev.actionSource,
      phone: ev.phone, firstName: ev.firstName, fbc: ev.fbc, fbp: ev.fbp, clientIp: ev.clientIp, userAgent: ev.userAgent, externalId: ev.externalId, customData: ev.customData,
    })
  }
  return enviaDireto(ev)
}
// 2) direto pro pixel da página, com a mesma chave (FB_CAPI_TOKEN; a do usuário do sistema como reserva)
async function enviaDireto(ev: EventoMeta): Promise<Res> {
  const token = process.env.FB_CAPI_TOKEN || process.env.MAIA_ADS_TOKEN || process.env.FB_ADS_TOKEN || ''
  if (!token) return { ok: false, erro: 'sem chave da CAPI (FB_CAPI_TOKEN)' }
  const user_data: any = { external_id: [sha(ev.externalId)], country: [sha('br')] }
  const ph = shaFone(ev.phone); if (ph) user_data.ph = [ph]
  const fn = sha(ev.firstName); if (fn) user_data.fn = [fn]
  if (ev.fbc) user_data.fbc = ev.fbc
  if (ev.fbp) user_data.fbp = ev.fbp
  if (ev.clientIp) user_data.client_ip_address = ev.clientIp
  if (ev.userAgent) user_data.client_user_agent = ev.userAgent
  const bm = ev.actionSource === 'business_messaging' && !!ev.ctwaClid
  if (bm) { user_data.ctwa_clid = ev.ctwaClid; if (process.env.OITO_WA_WABA_ID) user_data.whatsapp_business_account_id = process.env.OITO_WA_WABA_ID }
  const corpo: any = { data: [{ event_name: ev.eventName, event_time: ev.eventTime || Math.floor(Date.now() / 1000), event_id: ev.eventId, action_source: bm ? 'business_messaging' : ev.actionSource === 'business_messaging' ? 'chat' : ev.actionSource, ...(bm ? { messaging_channel: 'whatsapp' } : { event_source_url: ev.eventSourceUrl }), user_data, custom_data: ev.customData }] }
  if (process.env.FB_TEST_EVENT_CODE) corpo.test_event_code = process.env.FB_TEST_EVENT_CODE
  let r: Res
  try {
    const res = await fetch(`${GRAPH}/${ev.pixel}/events?access_token=${encodeURIComponent(token)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo), signal: AbortSignal.timeout(15000) })
    const j: any = await res.json().catch(() => ({}))
    r = res.ok && !j.error ? { ok: true } : { ok: false, erro: 'Meta: ' + String(j?.error?.error_user_msg || j?.error?.message || res.status).slice(0, 300) }
  } catch (e: any) { r = { ok: false, erro: String(e?.message || e).slice(0, 300) } }
  try {
    const { supabaseAdmin: sb } = await import('@/lib/supabase-admin')
    await sb.from('webhook_logs').insert({ origem: 'capi-' + ev.eventName.toLowerCase(), evento: 'maia2027', status: r.ok ? 'processado' : 'erro',
      payload: { ok: r.ok, event_name: ev.eventName, event_id: ev.eventId, pixel: ev.pixel, action_source: ev.actionSource, value: ev.customData?.value ?? null, tem_fbc: !!ev.fbc, tem_fbp: !!ev.fbp, erro: r.erro || null } })
  } catch { /* log é best-effort */ }
  return r
}

// 19/12: o anúncio de clique pro WhatsApp que trouxe o lead (vai em qualificacao.maia_rastreio)
export const patchReferral = (ref: any) => ref?.source_id ? { canal: 'whatsapp_direto', ad_id: String(ref.source_id), ...(ref.ctwa_clid ? { ctwa_clid: ref.ctwa_clid } : {}), ...(ref.headline ? { anuncio_titulo: String(ref.headline).slice(0, 200) } : {}) } : {}

// Lead: o lead do #MAIA2027 nasceu (a vendedora chama logo depois de gravar a origem). Grava o visitante pra os próximos eventos.
export async function enviaLeadMeta(lead: any, textos: string[] = []): Promise<Res> {
  try {
    if (!lead?.id) return { ok: false, pulou: 'sem lead' }
    const atual = await leadAtual(lead)
    const rq = atual?.qualificacao?.maia_rastreio || {}
    if (rq.lead_meta_em) return { ok: true, pulou: 'já enviado' }
    const ev = await montaEvento({ ...lead, ...atual }, 'Lead', `cm27-lead-${lead.id}`, { ...(atual?.utm_content || lead.utm_content ? { utm_content: atual?.utm_content || lead.utm_content } : {}) }, textos)
    const r = await enviaEvento(ev)
    const visitante = codigoMaia2027(textos)?.visitante || rq.visitante || null
    const patch: Record<string, any> = { ...(visitante ? { visitante } : {}), ...patchReferral(lead.referral), ...(r.ok ? { lead_meta_em: new Date().toISOString() } : { lead_meta_erro: r.erro || 'falhou' }) }
    await gravaRastreio(lead, patch).catch(() => null)
    return { ...r, patch }
  } catch (e: any) { return { ok: false, erro: String(e?.message || e) } }
}

// Schedule: a ligação foi marcada (só a 1ª vez; remarcar não manda de novo, mas atualiza ligacao_em)
export async function enviaLigacaoMeta(lead: any, opc: { ligacao_em?: string | null; textos?: string[] } = {}): Promise<Res> {
  try {
    if (!lead?.id) return { ok: false, pulou: 'sem lead' }
    const atual = await leadAtual(lead)
    const rq = atual?.qualificacao?.maia_rastreio || {}
    const base: Record<string, any> = opc.ligacao_em ? { ligacao_em: opc.ligacao_em } : {}
    if (rq.ligacao_meta_em) { if (opc.ligacao_em) await gravaRastreio(lead, base).catch(() => null); return { ok: true, pulou: 'já enviado', patch: base } }
    const ev = await montaEvento({ ...lead, ...atual }, 'Schedule', `cm27-schedule-${lead.id}`, {}, opc.textos || [])
    const r = await enviaEvento(ev)
    const patch = { ...base, ...(r.ok ? { ligacao_meta_em: new Date().toISOString() } : { ligacao_meta_erro: r.erro || 'falhou' }) }
    await gravaRastreio(lead, patch).catch(() => null)
    return { ...r, patch }
  } catch (e: any) { return { ok: false, erro: String(e?.message || e) } }
}

// ---------- o Asaas da escola (mesma chave e chamada do lib/datas/gateway.ts) ----------
async function asaas(caminho: string, opts: RequestInit = {}): Promise<any> {
  const f = fakeR()
  if (f?.asaas) { const r = await f.asaas(caminho, opts); if (r !== undefined) return r }
  if (local()) return simulaAsaas(caminho, opts)
  if (!process.env.ASAAS_API_KEY) throw new Error('sem ASAAS_API_KEY')
  const r = await fetch('https://api.asaas.com/v3' + caminho, { ...opts, cache: 'no-store', signal: AbortSignal.timeout(12000),
    headers: { access_token: process.env.ASAAS_API_KEY as string, 'Content-Type': 'application/json', 'User-Agent': 'contrata-a-maia-2027' } })
  const j: any = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error('Asaas ' + caminho.split('?')[0] + ' ' + r.status + ': ' + JSON.stringify(j.errors || j).slice(0, 300))
  return j
}
// modo local: link de mentira e nenhum pagamento (nada sai pro Asaas)
function simulaAsaas(caminho: string, opts: RequestInit) {
  if (caminho === '/paymentLinks' && opts.method === 'POST') { const c = JSON.parse(String(opts.body || '{}')); return { id: 'lnk_simulado_' + c.externalReference, url: 'https://www.asaas.com/c/simulado-' + c.externalReference } }
  if (caminho.startsWith('/payments')) return { data: [] }
  return {}
}
const diaBRmais = (dias: number) => new Date(Date.now() - 3 * 3600e3 + dias * 86400e3).toISOString().slice(0, 10)

// o link da reserva de R$ 500 (Pix, cartão ou boleto: o cliente escolhe; o Asaas pede os dados dele só na hora de pagar).
// Idempotente: se o lead já tem reserva.link_url, devolve o mesmo.
export async function criaLinkReserva(lead: any): Promise<Res & { url?: string; id?: string }> {
  try {
    if (!lead?.id) return { ok: false, pulou: 'sem lead' }
    const atual = await leadAtual(lead)
    const res0 = atual?.qualificacao?.maia_rastreio?.reserva
    if (res0?.link_url) return { ok: true, pulou: 'já existe', url: res0.link_url, id: res0.link_id }
    const nome = String(atual?.nome || lead.nome || atual?.qualificacao?.maia_qualif?.negocio || 'cliente').trim()
    const ref = `CM27-${lead.id}`
    // vale até o fim da condição (30/12) ou 3 dias, o que for depois
    const fim = [diaBRmais(3), '2026-12-30'].sort().pop()
    const corpo: any = {
      name: `Reserva ${NOME} · ${nome}`.slice(0, 100), description: `Reserva da vaga ${NOME} (R$ ${RESERVA_VALOR}). O restante é pago no dia da implantação.`,
      value: RESERVA_VALOR, billingType: 'UNDEFINED', chargeType: 'DETACHED', maxInstallmentCount: 1, dueDateLimitDays: 3, endDate: fim,
      notificationEnabled: false, externalReference: ref,
    }
    const l = await asaas('/paymentLinks', { method: 'POST', body: JSON.stringify(corpo) })
    if (!l?.url) throw new Error('Asaas link sem url')
    const reserva = { link_url: l.url, link_id: l.id || null, criado_em: new Date().toISOString(), valor: RESERVA_VALOR }
    await gravaRastreio(lead, { reserva }).catch(() => null)
    return { ok: true, url: l.url, id: l.id, simulado: local() || undefined, patch: { reserva } }
  } catch (e: any) { return { ok: false, erro: String(e?.message || e) } }
}

// ---------- conferência dos pagamentos (rotina de hora em hora) ----------
const PAGO = ['RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH']
async function leadsComReserva(): Promise<any[]> {
  const f = fakeE()
  if (f) return f.leadsMaia2027 ? (await f.leadsMaia2027()) || [] : []
  const { supabaseAdmin: sb } = await import('@/lib/supabase-admin')
  const { ORG_CND } = await import('@/lib/org')
  const { data } = await sb.from('leads').select('id, nome, whatsapp, qualificacao, utm_content, fbclid, fbp, fbc').eq('org_id', ORG_CND)
    .eq('qualificacao->>maia_funil', 'maia2027').not('qualificacao->maia_rastreio->reserva->>link_id', 'is', null).limit(300)
  return data || []
}
async function pagamentoDa(ref: string, linkId: string | null) {
  const lista = await asaas(`/payments?externalReference=${encodeURIComponent(ref)}&limit=20`).catch(() => null)
  // igual ao gateway (12/12): o Asaas ignora filtro que não conhece; só vale a cobrança que traz ESTE código ou ESTE link
  const achou = (lista?.data || []).find((x: any) => PAGO.includes(x.status) && String(x.externalReference || '') === ref)
  if (achou) return achou
  if (linkId) {
    const l2 = await asaas(`/payments?paymentLink=${encodeURIComponent(linkId)}&limit=20`).catch(() => null)
    return (l2?.data || []).find((x: any) => PAGO.includes(x.status) && String(x.paymentLink || '') === linkId) || null
  }
  return null
}
const formaLegivel = (f: string | null) => ({ PIX: 'Pix', CREDIT_CARD: 'cartão', BOLETO: 'boleto' } as Record<string, string>)[String(f || '')] || f || '?'

export async function confereReservas(agora = new Date()): Promise<{ conferidos: number; pagos: number; erros: string[] }> {
  const out = { conferidos: 0, pagos: 0, erros: [] as string[] }
  let lista: any[] = []
  try { lista = await leadsComReserva() } catch (e: any) { out.erros.push('lista: ' + String(e?.message || e)); return out }
  for (const lead of lista) {
    const q = lead?.qualificacao || {}
    const res = q.maia_rastreio?.reserva
    if (q.maia_funil !== 'maia2027' || !res?.link_id || res.pago_em) continue
    out.conferidos++
    try {
      const pg = await pagamentoDa(`CM27-${lead.id}`, res.link_id)
      if (!pg) continue
      // o Asaas devolve só a data (AAAA-MM-DD): vira meio-dia de Brasília; sem data, a hora da conferência
      const dPg = String(pg.confirmedDate || pg.clientPaymentDate || pg.paymentDate || '')
      const tPg = dPg ? Date.parse(dPg.length === 10 ? dPg + 'T12:00:00-03:00' : dPg) : NaN
      const pago_em = new Date(Number.isFinite(tPg) ? Math.min(tPg, agora.getTime()) : agora.getTime()).toISOString()
      const valor = Number(pg.value) || RESERVA_VALOR
      const forma = pg.billingType || null
      const reserva = { ...res, pago_em, valor, forma, pagamento_id: pg.id || null }
      // 'ganho': o gatilho do banco (trg_lead_maia_sincroniza) move o cartão pro Ganho
      await gravaRastreio(lead, { reserva }, { maia_etapa: 'ganho' })
      out.pagos++
      const V = await import('./vendedora')
      const L = await import('./ligacao-rick')
      const fone = String(lead.whatsapp || '').replace(/\D/g, '')
      const quem = `${lead.nome || q.maia_qualif?.negocio || fone}${q.maia_qualif?.negocio ? ' (' + q.maia_qualif.negocio + (q.maia_qualif.cidade ? ', ' + q.maia_qualif.cidade : '') + ')' : ''}`
      const texto = `Pagou a reserva de R$ ${valor.toLocaleString('pt-BR')} (${NOME}) por ${formaLegivel(forma)}.`
      await (await V.escola()).andamento(lead.id, `${texto} Próximo passo: combinar a data da implantação (a partir de 05/01).`, V.ETAPA_FUNIL.ganho).catch(() => null)
      const nomeV = String(q.maia_ligacao?.vendedor || '')
      const vendedor = /mateus/i.test(nomeV) ? L.MATEUS : /rick/i.test(nomeV) ? L.RICK : L.vendedorDoDia(L.diaBR(agora.getTime()))
      await L.avisaLigacaoMarcada(`reserva paga (${NOME}) 💰`, `${quem}, fone ${fone}: ${texto} Combinar a data da implantação.`, vendedor).catch(() => null)
      // Purchase pra Meta (uma vez só por lead)
      const atual = await leadAtual(lead)
      if (!atual?.qualificacao?.maia_rastreio?.purchase_meta_em) {
        const ev = await montaEvento({ ...lead, ...atual }, 'Purchase', `cm27-purchase-${lead.id}`, { value: valor, currency: 'BRL' }, [], new Date(pago_em))
        const r = await enviaEvento(ev)
        await gravaRastreio(lead, r.ok ? { purchase_meta_em: new Date().toISOString() } : { purchase_meta_erro: r.erro || 'falhou' }).catch(() => null)
      }
      // o link é de um uso só: depois de pago, tira do ar (best-effort; o Asaas não tem limite de usos no link)
      if (!String(res.link_id).startsWith('lnk_simulado')) await asaas(`/paymentLinks/${encodeURIComponent(res.link_id)}`, { method: 'DELETE' }).catch(() => null)
    } catch (e: any) { out.erros.push(`${lead.id}: ${String(e?.message || e).slice(0, 200)}`) }
  }
  return out
}
