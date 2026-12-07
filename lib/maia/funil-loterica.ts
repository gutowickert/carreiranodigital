// Maia: o RELATÓRIO DO FUNIL DAS LOTÉRICAS a cada 6 h pro Guto (07/12, pedido do Guto: "me avisa também como tá o funil a cada
// 6 horas"). Rotina em app/api/maia/funil-loterica (0h, 6h, 12h e 18h de Brasília), pelo mesmo envio dos avisos de ligação
// (avisaGutoMaia: janela de 24 h aberta = texto inteiro; fechada = modelo maia_novidades com o começo do texto).
// Primeiro as últimas 6 h, depois o acumulado desde o início da campanha (07/12, ou MAIA_LOT_INICIO).
//   a) Anúncio: conta da escola 1294787635603943, campanhas com "Lotéricas" no nome (token do tráfego: MAIA_ADS_TOKEN ou
//      FB_ADS_TOKEN). Gasto, pessoas alcançadas, cliques no link, visualizações da página (landing_page_view). A Meta não dá
//      alcance por hora: nas 6 h vai sem alcance. Sem leitura da conta: diz "sem leitura da conta" (não inventa).
//   b) WhatsApp da Maia: conversas novas (mensagem com #LOTERICA ou lead no funil lotérica), quem respondeu as perguntas (4 das 5),
//      ligações marcadas com o Rick (nome, cidade/UF e horário), passou pro time, perdidas e sem resposta (a Maia falou por
//      último há mais de 3 h e não tem ligação marcada).
//   c) "O que eu faria agora" só quando algo está claramente errado (gasto sem conversa, clique sem visita na página).
// Só nome e cidade. Nunca CPF. Um envio por janela: marca no estado do Oito 'funil_lot_<hora>'. Prévia monta e não envia.
import { RICK, rotulo, whatsGuto, avisaGutoMaia } from './ligacao-rick'

const H = 3600e3
const INICIO = () => process.env.MAIA_LOT_INICIO || '2026-12-07T00:00:00-03:00'
const CONTA = '1294787635603943'
const CAMPANHA = process.env.MAIA_LOT_CAMPANHA || 'Lotéricas'
const GRAPH = 'https://graph.facebook.com/v25.0'

const fim8 = (x: any) => String(x || '').replace(/\D/g, '').slice(-8)
const so = (x: any) => String(x || '').replace(/\s+/g, ' ').trim()
const reais = (n: number) => 'R$ ' + n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const int = (n: number) => Math.round(n).toLocaleString('pt-BR')
const ddmm = (t: number) => new Date(t - 3 * H).toISOString().slice(5, 10).split('-').reverse().join('/')
const horaBR = (t: number) => Number(new Date(t - 3 * H).toISOString().slice(11, 13))

// ---------- a) o anúncio ----------
type Anuncio = { gasto: number; alcance: number | null; cliques: number; visitas: number }
async function graph(caminho: string, params: Record<string, string>) {
  const toks = [...new Set([process.env.MAIA_ADS_TOKEN, process.env.FB_ADS_TOKEN].filter(Boolean) as string[])]
  let ultimo = 'sem token'
  for (const t of toks) {
    const u = new URL(`${GRAPH}/${caminho}`)
    for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v)
    u.searchParams.set('access_token', t)
    const j: any = await fetch(u, { signal: AbortSignal.timeout(30000) }).then(r => r.json()).catch((e: any) => ({ error: { message: String(e?.message || e) } }))
    if (!j?.error) return j
    ultimo = String(j.error.message || 'erro')
  }
  throw new Error(ultimo)
}
const acao = (acts: any[] | undefined, tipo: string) => Number((acts || []).find((a: any) => a.action_type === tipo)?.value || 0)

async function leAnuncio(agora: Date) {
  const conta: any = await graph('act_' + CONTA, { fields: 'timezone_offset_hours_utc' })
  const off = Number(conta.timezone_offset_hours_utc || 0)   // a conta está em America/Noronha (UTC-2)
  const diaConta = (t: number) => new Date(t + off * H).toISOString().slice(0, 10)
  const filtro = JSON.stringify([{ field: 'campaign.name', operator: 'CONTAIN', value: CAMPANHA }])
  const ini = Date.parse(INICIO())
  const total: any = await graph(`act_${CONTA}/insights`, {
    level: 'account', fields: 'spend,reach,inline_link_clicks,actions', filtering: filtro,
    time_range: JSON.stringify({ since: diaConta(ini), until: diaConta(agora.getTime()) }),
  })
  const t0 = total.data?.[0] || {}
  const acumulado: Anuncio = { gasto: Number(t0.spend || 0), alcance: Number(t0.reach || 0), cliques: Number(t0.inline_link_clicks || 0), visitas: acao(t0.actions, 'landing_page_view') }
  // por hora (fuso da conta), pras últimas 6 e 12 h
  const de12 = agora.getTime() - 12 * H
  const hora: any = await graph(`act_${CONTA}/insights`, {
    level: 'account', fields: 'spend,inline_link_clicks,actions', filtering: filtro, limit: '500',
    breakdowns: 'hourly_stats_aggregated_by_advertiser_time_zone',
    time_range: JSON.stringify({ since: diaConta(Math.max(de12, ini)), until: diaConta(agora.getTime()) }),
  })
  const horas = (hora.data || []).map((r: any) => {
    const hh = String(r.hourly_stats_aggregated_by_advertiser_time_zone || '').slice(0, 2)
    return { t: Date.parse(`${r.date_start}T${hh}:00:00Z`) - off * H, gasto: Number(r.spend || 0), cliques: Number(r.inline_link_clicks || 0), visitas: acao(r.actions, 'landing_page_view') }
  })
  const soma = (desde: number): Anuncio => horas.filter((h: any) => h.t > desde - H && h.t >= ini - H).reduce((a: Anuncio, h: any) => ({ gasto: a.gasto + h.gasto, alcance: null, cliques: a.cliques + h.cliques, visitas: a.visitas + h.visitas }), { gasto: 0, alcance: null, cliques: 0, visitas: 0 })
  return { acumulado, seis: soma(agora.getTime() - 6 * H), doze: soma(de12) }
}

// ---------- b) o WhatsApp da Maia ----------
type Lig = { t: number; nome: string; onde: string; inicio: string }
type Zap = { novas: number; qualificadas: number; ligacoes: Lig[]; time: number; perdidas: number; motivos: string[]; semResposta: number }

const qualificada = (q: any) => ['cidade', 'vende_whats', 'msgs_dia', 'posta_insta', 'anuncia'].filter(k => so(q?.maia_qualif?.[k])).length >= 4
const nomeDe = (l: any) => so(l?.nome).split(' ').slice(0, 2).join(' ') || 'Sem nome'
const ondeDe = (l: any) => {
  const f = l?.qualificacao?.maia_qualif || {}, q = l?.qualificacao || {}
  const neg = so(f.negocio).replace(/\s*[;(].*$/, '')
  const cid = so(f.cidade || q.cidade), uf = so(f.uf || q.uf).toUpperCase()
  return [neg && neg.slice(0, 40), cid ? cid + (uf ? '/' + uf : '') : uf].filter(Boolean).join(', ')
}

async function leWhats(agora: Date) {
  const { supabaseAdmin: sb } = await import('@/lib/supabase-admin')
  const { ORG_CND } = await import('@/lib/org')
  const ini = INICIO()
  const gw = await whatsGuto().catch(() => null)
  const time = new Set([RICK.whatsapp, gw, ...String(process.env.MAIA_AVISO_EQUIPE_WHATS || '').split(','), ...String(process.env.MAIA_FONES_EQUIPE || '').split(',')].map(fim8).filter(x => x.length === 8))
  const fora = (tel: any) => { const d = String(tel || '').replace(/\D/g, ''); return !d || d.startsWith('55000') || time.has(fim8(d)) }

  const [leadsR, msgsR] = await Promise.all([
    sb.from('leads').select('id, nome, whatsapp, criado_em, atualizado_em, qualificacao').eq('org_id', ORG_CND)
      .eq('qualificacao->>maia_funil', 'loterica').gte('atualizado_em', ini).limit(1000),
    sb.from('oito_wa_msgs').select('conversa_id, criado_em').eq('autor', 'cliente').ilike('texto', '%#LOTERICA%').gte('criado_em', ini).order('criado_em', { ascending: true }).limit(3000),
  ])
  if (leadsR.error) throw new Error('leads: ' + leadsR.error.message)
  if (msgsR.error) throw new Error('mensagens: ' + msgsR.error.message)
  const leads = (leadsR.data || []).filter((l: any) => !fora(l.whatsapp))

  // conversas do número da Maia: as que mandaram #LOTERICA + as dos leads do funil
  const idsMsg = [...new Set((msgsR.data || []).map((m: any) => m.conversa_id))]
  const cvA = idsMsg.length ? await sb.from('oito_wa_conversas').select('id, telefone').in('id', idsMsg) : { data: [] as any[] }
  const fones = [...new Set(leads.flatMap((l: any) => { const d = String(l.whatsapp || '').replace(/\D/g, ''); const c = d.length <= 11 ? '55' + d : d; return [c, /^55\d{10}$/.test(c) ? c.slice(0, 4) + '9' + c.slice(4) : /^55\d{2}9\d{8}$/.test(c) ? c.slice(0, 4) + c.slice(5) : ''] }).filter(Boolean))]
  const cvB = fones.length ? await sb.from('oito_wa_conversas').select('id, telefone').in('telefone', fones) : { data: [] as any[] }
  const conversa = new Map<string, string>()   // fim8 → id da conversa
  for (const c of [...(cvA.data || []), ...(cvB.data || [])]) if (!fora(c.telefone)) conversa.set(fim8(c.telefone), c.id)
  const telDaConversa = new Map<string, string>([...conversa.entries()].map(([k, v]) => [v, k]))

  // quando cada conversa começou (1ª mensagem com o código, ou o lead do funil criado depois do início)
  const comeco = new Map<string, number>()
  const cedo = (k: string, t: number) => { const ja = comeco.get(k); if (!ja || t < ja) comeco.set(k, t) }
  for (const m of msgsR.data || []) { const k = telDaConversa.get(m.conversa_id); if (k) cedo(k, Date.parse(m.criado_em)) }

  // os andamentos do funil (ligação marcada, passou pro time, perdido) dizem QUANDO aconteceu
  const ids = leads.map((l: any) => l.id)
  const andR = ids.length ? await sb.from('lead_andamentos').select('lead_id, observacao, criado_em').in('lead_id', ids).gte('criado_em', ini).order('criado_em', { ascending: true }).limit(5000) : { data: [] as any[] }
  const porId = new Map<string, any>(leads.map((l: any) => [l.id, l]))
  // lead do funil sem mensagem com o código (disse "tenho uma lotérica"): conta de quando entrou (lead novo) ou do 1º andamento da lotérica
  const primeiroAnd = new Map<string, number>()
  for (const a of andR.data || []) if (/lot[eé]rica/i.test(String(a.observacao || "")) && !primeiroAnd.has(a.lead_id)) primeiroAnd.set(a.lead_id, Date.parse(a.criado_em))
  for (const l of leads) {
    const k = fim8(l.whatsapp); if (comeco.has(k)) continue
    const t = Date.parse(l.criado_em) >= Date.parse(ini) ? Date.parse(l.criado_em) : primeiroAnd.get(l.id)
    if (t) cedo(k, t)
  }

  // a última mensagem de cada conversa (pra "sem resposta")
  const cvIds = [...conversa.values()]
  const ultR = cvIds.length ? await sb.from('oito_wa_msgs').select('conversa_id, autor, criado_em').in('conversa_id', cvIds).gte('criado_em', ini).order('criado_em', { ascending: false }).limit(5000) : { data: [] as any[] }
  const ultima = new Map<string, any>()
  for (const m of ultR.data || []) if (!ultima.has(m.conversa_id)) ultima.set(m.conversa_id, m)

  const conta = (desde: number): Zap => {
    const z: Zap = { novas: 0, qualificadas: 0, ligacoes: [], time: 0, perdidas: 0, motivos: [], semResposta: 0 }
    for (const t of comeco.values()) if (t >= desde) z.novas++
    for (const l of leads) if (qualificada(l.qualificacao) && Date.parse(l.atualizado_em) >= desde) z.qualificadas++
    for (const a of andR.data || []) {
      const t = Date.parse(a.criado_em); if (t < desde) continue
      const l = porId.get(a.lead_id); if (!l) continue
      const ob = String(a.observacao || '')
      if (/^Lotérica: ligação marcada/.test(ob)) z.ligacoes.push({ t, nome: nomeDe(l), onde: ondeDe(l), inicio: l.qualificacao?.maia_ligacao?.inicio || '' })
      else if (/^Lotérica · passou pro time/.test(ob)) z.time++
      else if (/^Lotérica · perdido/.test(ob)) { z.perdidas++; const m = so(l.qualificacao?.maia_motivo_perda); if (m) z.motivos.push(m.slice(0, 30)) }
    }
    return z
  }
  // sem resposta agora: a Maia (ou o time) falou por último há mais de 3 h, sem ligação marcada pra frente, não perdido nem com o time
  let semResposta = 0
  for (const l of leads) {
    const q = l.qualificacao || {}
    if (['perdido', 'ganho', 'reuniao'].includes(q.maia_etapa)) continue
    if (q.maia_ligacao?.inicio && Date.parse(q.maia_ligacao.inicio) > agora.getTime()) continue
    const cid = conversa.get(fim8(l.whatsapp)); const u = cid ? ultima.get(cid) : null
    if (u && u.autor !== 'cliente' && agora.getTime() - Date.parse(u.criado_em) > 3 * H) semResposta++
  }
  const total = conta(Date.parse(ini)); total.semResposta = semResposta
  return { seis: conta(agora.getTime() - 6 * H), doze: conta(agora.getTime() - 12 * H), total }
}

// ---------- o texto ----------
function linhaAnuncio(a: Anuncio | null, erro: string | null) {
  if (!a) return `Anúncio: sem leitura da conta${erro ? ' (' + erro.slice(0, 80) + ')' : ''}.`
  return `Anúncio: ${reais(a.gasto)} gastos${a.alcance !== null ? ` · ${int(a.alcance)} pessoas alcançadas` : ''} · ${int(a.cliques)} cliques no link · ${int(a.visitas)} visitas na página`
}
function linhaZap(z: Zap, comSemResposta = false) {
  const perd = z.perdidas ? `${z.perdidas} perdida${z.perdidas > 1 ? 's' : ''}${z.motivos.length ? ' (' + [...new Set(z.motivos)].slice(0, 3).join('; ') + ')' : ''}` : '0 perdidas'
  return `WhatsApp: ${z.novas} conversa${z.novas === 1 ? '' : 's'} nova${z.novas === 1 ? '' : 's'} · ${z.qualificadas} respond${z.qualificadas === 1 ? 'eu' : 'eram'} as perguntas · ${z.ligacoes.length} ligaç${z.ligacoes.length === 1 ? 'ão marcada' : 'ões marcadas'} · ${z.time} pro time · ${perd}${comSemResposta ? ` · ${z.semResposta} sem resposta há mais de 3 h` : ''}`
}
const linhasLig = (ls: Lig[], agora: Date) => ls.map(l => `- ${l.nome}${l.onde ? ' (' + l.onde + ')' : ''}: ${l.inicio ? rotulo(l.inicio, agora) : 'horário no CRM'}`)

export async function montaFunil(agora = new Date()) {
  let anuncio: Awaited<ReturnType<typeof leAnuncio>> | null = null, erroAnuncio: string | null = null
  try { anuncio = await leAnuncio(agora) } catch (e: any) { erroAnuncio = String(e?.message || e) }
  const z = await leWhats(agora)
  const ini = Date.parse(INICIO())
  const titulo = `funil das lotéricas, ${horaBR(agora.getTime())}h de ${ddmm(agora.getTime())}`
  const nada6 = !z.seis.novas && !z.seis.ligacoes.length && !z.seis.time && !z.seis.perdidas && !z.seis.qualificadas
  const L: string[] = []
  if (agora.getTime() < ini) L.push(`A campanha conta a partir de ${ddmm(ini)}; ainda não começou.`)
  else if (nada6) {
    L.push(`6 h sem conversa nova${anuncio ? '; gasto ' + reais(anuncio.seis.gasto) + (anuncio.seis.cliques ? `, ${int(anuncio.seis.cliques)} clique${anuncio.seis.cliques === 1 ? '' : 's'} no link` : '') : '; sem leitura da conta'}.`)
  } else {
    L.push('Últimas 6 h', linhaAnuncio(anuncio ? anuncio.seis : null, erroAnuncio), linhaZap(z.seis))
    if (z.seis.ligacoes.length) L.push('Ligações marcadas com o Rick:', ...linhasLig(z.seis.ligacoes, agora))
  }
  L.push('', `Desde ${ddmm(ini)}`, linhaAnuncio(anuncio ? anuncio.acumulado : null, erroAnuncio), linhaZap(z.total, true))
  if (z.total.ligacoes.length && !(z.seis.ligacoes.length === z.total.ligacoes.length && !nada6)) L.push('Ligações marcadas com o Rick:', ...linhasLig(z.total.ligacoes.slice(-8), agora))
  // c) só o que está claramente errado
  const faria: string[] = []
  if (anuncio && agora.getTime() - ini >= 12 * H && anuncio.doze.gasto >= 20 && z.doze.novas === 0)
    faria.push(`${reais(anuncio.doze.gasto)} gastos em 12 h e nenhuma conversa chegou: conferir se o botão do site abre o WhatsApp da Maia com #LOTERICA e se o anúncio leva pro site certo.`)
  if (anuncio && anuncio.doze.cliques >= 30 && anuncio.doze.visitas === 0)
    faria.push(`${int(anuncio.doze.cliques)} cliques em 12 h e nenhuma visita contada na página: conferir se o site abre e se o pixel está disparando.`)
  if (faria.length) L.push('', 'O que eu faria agora: ' + faria.join(' '))
  return { titulo, texto: L.join('\n'), anuncio: anuncio ? 'lido' : 'sem leitura', numeros: { seis: { ...z.seis, ligacoes: z.seis.ligacoes.length }, total: { ...z.total, ligacoes: z.total.ligacoes.length } } }
}

export async function avisoFunilLoterica(agora = new Date(), previa = false) {
  const chave = 'funil_lot_' + new Date(agora.getTime() - 3 * H).toISOString().slice(0, 13)
  const { oitoDb: db } = await import('@/lib/oito/db')
  if (!previa) {
    const ja: any = await db.um('estado', { chave }).catch(() => null)
    if (ja) return { pulou: 'já mandou nesta janela', chave }
  }
  const m = await montaFunil(agora)
  if (previa) return { previa: true, ...m }
  await db.insere('estado', { chave, valor: { em: agora.toISOString(), numeros: m.numeros } }).catch(() => null)
  const r: any = await avisaGutoMaia(m.titulo, m.texto)
  return { enviado: !!r?.ok, janela_aberta: !!r?.janela, ...m }
}
