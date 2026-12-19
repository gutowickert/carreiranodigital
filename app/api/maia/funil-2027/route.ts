import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin as sb } from '@/lib/supabase-admin'
import { orgDaRequest } from '@/lib/org'
import { chamadaPermitida } from '@/lib/exigir-login'

// Maia: o FUNIL DO "CONTRATA A MAIA 2027" POR ANÚNCIO (18/12, pedido do Guto: "pense todos os pontos relevantes pra trackearmos
// esse funil todo"). Tela em app/dashboard/funil-maia-2027. GET ?de=YYYY-MM-DD&ate=YYYY-MM-DD (padrão: 18/12/2026 até hoje, Brasília).
// Uma linha por anúncio (utm_content: C1L..C5L, V1L) e o total. Fonte de cada etapa:
//   - Meta (conta da escola act_1294787635603943, campanha 120254819150690472): gasto, impressões e cliques no link por anúncio.
//     O nome do anúncio começa com o código ("C1L · ..."). Sem token no servidor ou sem resposta: gasto null e segue.
//   - Site (site_eventos, gravado pela página /maia via /api/track, utm_campaign começando com "contrata-maia-2027"):
//     visitas, leram, tempo, partes vistas, tocaram no WhatsApp. Visitante marcado como interno (meta.interno) fica fora.
//   - WhatsApp da Maia (oito_wa_msgs com #CONTRATAMAIA ... · <final do visitante>): desistiram no WhatsApp = tocou no botão e
//     nenhuma mensagem com o final dele chegou em 30 min.
//   - CRM da escola (leads com qualificacao.maia_funil = 'maia2027'): mandaram mensagem, qualificados, fora do perfil,
//     ligação marcada/feita/não atendeu, reserva paga e receita (contrato: maia_qualificado, maia_fora_motivo, maia_rastreio).
// Só leitura. Protegida como as telas de painel: quem está logado no sistema (ou chamada interna do servidor).

export const maxDuration = 60

const TZ = 'America/Sao_Paulo'
const INICIO = '2026-12-18'
const CONTA = '1294787635603943'
const CAMPANHA_ID = '120254819150690472'
// 19/12: o carrossel que abre o WhatsApp direto (teste A/B contra a página) pode ficar em outra campanha: os ids extras vão em
// MAIA2027_CAMPANHAS (separados por vírgula). O anúncio dele se chama "CAR · ..." e o lead ganha utm_content 'car' (origem-loterica.ts)
const CAMPANHAS = () => [...new Set([CAMPANHA_ID, ...String(process.env.MAIA2027_CAMPANHAS || '').split(',').map(x => x.trim()).filter(x => /^\d+$/.test(x))])]
const CAMP_PREFIXO = 'contrata-maia-2027'
const GRAPH = 'https://graph.facebook.com/v25.0'
const PARTES = ['viu_agencia', 'viu_atendimento', 'viu_oferta', 'viu_perguntas', 'viu_final'] as const
const ETAPAS_LIGACAO = new Set(['reuniao', 'proposta', 'ganho'])
const MIN30 = 30 * 60e3

const hojeBR = () => new Date().toLocaleDateString('en-CA', { timeZone: TZ })
function addDays(s: string, d: number) { const [y, m, dd] = s.split('-').map(Number); const x = new Date(Date.UTC(y, m - 1, dd)); x.setUTCDate(x.getUTCDate() + d); return x.toISOString().slice(0, 10) }
const dataOk = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s)
const codigo = (v: any) => String(v || '').trim().toUpperCase()
const vfim = (vid: any) => String(vid || '').replace(/[^a-z0-9]/gi, '').toLowerCase().slice(-6)
const r2 = (n: number) => Math.round(n * 100) / 100

// ---------- a Meta: gasto e cliques por anúncio (cache de 5 min) ----------
type Meta = { gasto: number; impressoes: number; cliques: number }
const CACHE = new Map<string, { em: number; dados: any }>()
async function graph(caminho: string, params: Record<string, string>) {
  const toks = [...new Set([process.env.MAIA_ADS_TOKEN, process.env.FB_ADS_TOKEN].filter(Boolean) as string[])]
  if (!toks.length) throw new Error('sem token da Meta no servidor')
  let ultimo = 'erro'
  for (const t of toks) {
    const u = new URL(`${GRAPH}/${caminho}`)
    for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v)
    u.searchParams.set('access_token', t)
    const j: any = await fetch(u, { signal: AbortSignal.timeout(20000), cache: 'no-store' }).then(r => r.json()).catch((e: any) => ({ error: { message: String(e?.message || e) } }))
    if (!j?.error) return j
    ultimo = String(j.error.message || 'erro')
  }
  throw new Error(ultimo)
}
async function leMeta(de: string, ate: string): Promise<{ ok: true; porCodigo: Map<string, Meta> } | { ok: false; motivo: string }> {
  const chave = `${de}|${ate}|${CAMPANHAS().join(',')}`
  const c = CACHE.get(chave)
  if (c && Date.now() - c.em < 5 * 60e3) return c.dados
  try {
    const linhas: any[] = []
    let j: any = await graph(`act_${CONTA}/insights`, {
      level: 'ad', fields: 'ad_id,ad_name,spend,impressions,inline_link_clicks', limit: '500',
      filtering: JSON.stringify([{ field: 'campaign.id', operator: 'IN', value: CAMPANHAS() }]),
      time_range: JSON.stringify({ since: de, until: ate }),
    })
    for (let i = 0; i < 10; i++) {
      linhas.push(...(j?.data || []))
      const prox = j?.paging?.next
      if (!prox) break
      j = await fetch(prox, { signal: AbortSignal.timeout(20000) }).then(r => r.json())
      if (j?.error) break
    }
    const porCodigo = new Map<string, Meta>()
    for (const r of linhas) {
      // o nome começa com o código: "C1L · ..." (aceita também "C1L - ..." ou "C1L ...")
      const m = String(r.ad_name || '').trim().match(/^([A-Za-z0-9]+)/)
      const k = m ? codigo(m[1]) : '(anúncio sem código)'
      const x = porCodigo.get(k) || { gasto: 0, impressoes: 0, cliques: 0 }
      x.gasto += Number(r.spend || 0); x.impressoes += Number(r.impressions || 0); x.cliques += Number(r.inline_link_clicks || 0)
      porCodigo.set(k, x)
    }
    const dados = { ok: true as const, porCodigo }
    CACHE.set(chave, { em: Date.now(), dados })
    return dados
  } catch (e: any) {
    return { ok: false, motivo: String(e?.message || e).slice(0, 200) }
  }
}

// ---------- o banco ----------
async function eventosDoSite(deISO: string, ateISO: string) {
  const out: any[] = []
  for (let from = 0; from < 100000; from += 1000) {
    const { data, error } = await sb.from('site_eventos').select('visitor_id, sessao_id, evento, utm_content, meta, criado_em')
      .ilike('utm_campaign', CAMP_PREFIXO + '%')
      .gte('criado_em', deISO).lt('criado_em', ateISO)
      .order('criado_em', { ascending: true }).range(from, from + 999)
    if (error) throw new Error('site_eventos: ' + error.message)
    out.push(...(data || []))
    if (!data || data.length < 1000) break
  }
  return out
}
async function leadsDoFunil(org: string, deISO: string, ateISO: string) {
  const out: any[] = []
  for (let from = 0; from < 20000; from += 1000) {
    const { data, error } = await sb.from('leads').select('id, criado_em, atualizado_em, utm_campaign, utm_content, qualificacao')
      .eq('org_id', org).eq('qualificacao->>maia_funil', 'maia2027')
      .gte('atualizado_em', deISO).lt('criado_em', ateISO)
      .order('criado_em', { ascending: true }).range(from, from + 999)
    if (error) throw new Error('leads: ' + error.message)
    out.push(...(data || []))
    if (!data || data.length < 1000) break
  }
  return out
}
// as mensagens com o código da página: o final do visitante → os horários em que chegou mensagem com ele
const RE_FIM = /#\s*(?:MAIA\s*2027|CONTRATA\s*A?\s*MAIA)(?:-[A-Za-z0-9_-]+?)?\s*[·.]\s*([a-z0-9]{6})|\(\s*CM-(?:[A-Za-z0-9_-]+?-)?([a-z0-9]{6})\s*\)/i   // 19/12: + o código discreto (CM-V1L-abc123)
async function mensagensComCodigo(deISO: string, ateISO: string): Promise<Map<string, number[]>> {
  const fim = new Date(Date.parse(ateISO) + MIN30).toISOString()
  const mapa = new Map<string, number[]>()
  for (const padrao of ['%#CONTRATA%', '%MAIA2027%', '%MAIA 2027%', '%(CM-%']) {
    for (let from = 0; from < 20000; from += 1000) {
      const { data, error } = await sb.from('oito_wa_msgs').select('texto, criado_em').eq('autor', 'cliente')
        .ilike('texto', padrao).gte('criado_em', deISO).lt('criado_em', fim)
        .order('criado_em', { ascending: true }).range(from, from + 999)
      if (error) throw new Error('mensagens: ' + error.message)
      for (const m of data || []) {
        const x = String(m.texto || '').match(RE_FIM)
        if (!x) continue
        const k = (x[1] || x[2]).toLowerCase(), t = Date.parse(m.criado_em)
        const l = mapa.get(k) || []; if (!l.includes(t)) l.push(t); mapa.set(k, l)
      }
      if (!data || data.length < 1000) break
    }
  }
  return mapa
}

// ---------- a conta ----------
type Grupo = {
  visitas: Set<string>; leram: Set<string>; partes: Record<string, Set<string>>; tocaram: Set<string>; desistiram: Set<string>
  sessaoSeg: Map<string, number>
  mandaram: number; qualificados: number; fora: number; foraMotivos: Record<string, number>
  ligacaoMarcada: number; ligacaoFeita: number; naoAtendeu: number; reservaPaga: number; receita: number
}
const novoGrupo = (): Grupo => ({
  visitas: new Set(), leram: new Set(), partes: Object.fromEntries(PARTES.map(p => [p, new Set<string>()])), tocaram: new Set(), desistiram: new Set(),
  sessaoSeg: new Map(), mandaram: 0, qualificados: 0, fora: 0, foraMotivos: {}, ligacaoMarcada: 0, ligacaoFeita: 0, naoAtendeu: 0, reservaPaga: 0, receita: 0,
})
function mediana(v: number[]) {
  if (!v.length) return null
  const s = [...v].sort((a, b) => a - b), m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2)
}

export async function GET(req: NextRequest) {
  if (!(await chamadaPermitida(req))) return NextResponse.json({ ok: false, error: 'faça login' }, { status: 401 })
  try {
    const sp = req.nextUrl.searchParams
    const hoje = hojeBR()
    let de = (sp.get('de') || '').slice(0, 10), ate = (sp.get('ate') || '').slice(0, 10)
    if (!dataOk(de)) de = INICIO
    if (!dataOk(ate)) ate = hoje
    if (de > ate) [de, ate] = [ate, de]
    const org = await orgDaRequest(req.headers.get('authorization'))
    const deISO = de + 'T00:00:00-03:00'
    const ateISO = addDays(ate, 1) + 'T00:00:00-03:00'

    const [eventos, leads, msgs, meta] = await Promise.all([
      eventosDoSite(deISO, ateISO),
      leadsDoFunil(org, deISO, ateISO),
      mensagensComCodigo(deISO, ateISO).then(m => ({ ok: true as const, m })).catch((e: any) => ({ ok: false as const, motivo: String(e?.message || e) })),
      leMeta(de, ate),
    ])

    // visitantes internos (alguma vez com meta.interno) ficam fora de tudo
    const internos = new Set<string>()
    for (const e of eventos) if (e.meta && e.meta.interno === true && e.visitor_id) internos.add(String(e.visitor_id))

    const grupos = new Map<string, Grupo>()
    const grupo = (k: string) => { let g = grupos.get(k); if (!g) { g = novoGrupo(); grupos.set(k, g) } return g }
    const T = novoGrupo()
    const cliques: { vid: string; t: number; k: string }[] = []

    for (const e of eventos) {
      const vid = String(e.visitor_id || ''); if (!vid || internos.has(vid)) continue
      const k = codigo(e.utm_content) || '(sem utm_content)'
      const alvos = [T, grupo(k)]
      const ev = String(e.evento || '')
      const seg = ev === 'saiu' ? Number(e.meta?.segundos) : NaN
      for (const g of alvos) {
        if (ev === 'page_view') g.visitas.add(vid)
        else if (ev === 'scroll_50') g.leram.add(vid)
        else if (ev === 'clique_wa') g.tocaram.add(vid)
        else if ((PARTES as readonly string[]).includes(ev)) g.partes[ev].add(vid)
        else if (ev === 'saiu' && isFinite(seg) && seg >= 0) {
          if (seg >= 20) g.leram.add(vid)
          const s = String(e.sessao_id || vid)
          g.sessaoSeg.set(s, Math.max(g.sessaoSeg.get(s) || 0, Math.min(seg, 4 * 3600)))
        }
      }
      if (ev === 'clique_wa') cliques.push({ vid, t: Date.parse(e.criado_em), k })
    }

    // desistiram no WhatsApp: tocou no botão e nenhuma mensagem com o final dele chegou em até 30 min depois do toque
    // (o mesmo visitante tocando várias vezes: basta um toque seguido de mensagem pra não contar como desistência)
    const cruzou = msgs.ok
    if (msgs.ok) {
      const chegou = new Map<string, boolean>()   // vid|grupo → mandou depois de algum toque
      for (const c of cliques) {
        const ts = msgs.m.get(vfim(c.vid)) || []
        const ok = ts.some(t => t >= c.t - 60e3 && t <= c.t + MIN30)
        const kk = c.vid + '|' + c.k
        chegou.set(kk, (chegou.get(kk) || false) || ok)
      }
      const porVid = new Map<string, boolean>()
      for (const [kk, ok] of chegou) {
        const [vid, k] = [kk.slice(0, kk.lastIndexOf('|')), kk.slice(kk.lastIndexOf('|') + 1)]
        if (!ok) grupo(k).desistiram.add(vid)
        porVid.set(vid, (porVid.get(vid) || false) || ok)
      }
      for (const [vid, ok] of porVid) if (!ok) T.desistiram.add(vid)
    }

    // o CRM: cada lead do funil no grupo do anúncio dele
    for (const l of leads) {
      const q = l.qualificacao || {}
      const ras = q.maia_rastreio || {}
      const k = codigo(l.utm_content) || '(sem anúncio identificado)'
      const res = ras.ligacao_resultado?.resultado
      const marcada = ETAPAS_LIGACAO.has(String(q.maia_etapa || '')) || !!ras.ligacao_em || !!q.maia_ligacao?.inicio
      const paga = !!ras.reserva?.pago_em
      const valor = paga ? Number(ras.reserva?.valor || 0) || 0 : 0
      const motivo = String(q.maia_fora_motivo || 'sem motivo').trim().slice(0, 60) || 'sem motivo'
      for (const g of [T, grupo(k)]) {
        g.mandaram++
        if (q.maia_qualificado === true) g.qualificados++
        if (q.maia_qualificado === false) { g.fora++; g.foraMotivos[motivo] = (g.foraMotivos[motivo] || 0) + 1 }
        if (marcada) g.ligacaoMarcada++
        if (res && res !== 'nao_atendeu') g.ligacaoFeita++
        if (res === 'nao_atendeu') g.naoAtendeu++
        if (paga) { g.reservaPaga++; g.receita += valor }
      }
    }

    // a Meta por código; anúncio que só existe na Meta (gastou e ninguém chegou) também aparece
    if (meta.ok) for (const k of meta.porCodigo.keys()) grupo(k)

    const linha = (chave: string, g: Grupo, m: Meta | null) => {
      const n = {
        visitas: g.visitas.size, leram: g.leram.size, tocaram: g.tocaram.size, mandaram: g.mandaram,
        desistiram: cruzou ? g.desistiram.size : Math.max(0, g.tocaram.size - g.mandaram),
        qualificados: g.qualificados, fora: g.fora, ligacaoMarcada: g.ligacaoMarcada, ligacaoFeita: g.ligacaoFeita,
        naoAtendeu: g.naoAtendeu, reservaPaga: g.reservaPaga,
      }
      const partes = Object.fromEntries(PARTES.map(p => [p, g.partes[p].size]))
      const gasto = m ? r2(m.gasto) : null
      const custo: Record<string, number | null> = {}
      if (gasto != null && gasto > 0) for (const [kk, v] of Object.entries({ ...n, cliques: m?.cliques || 0 })) custo[kk] = v ? r2(gasto / v) : null
      return {
        chave, ...n, partes,
        tempoMediano: mediana([...g.sessaoSeg.values()]), sessoesComTempo: g.sessaoSeg.size,
        foraMotivos: Object.entries(g.foraMotivos).sort((a, b) => b[1] - a[1]).map(([motivo, qt]) => ({ motivo, qt })),
        receita: r2(g.receita),
        gasto, impressoes: m ? m.impressoes : null, cliques: m ? m.cliques : null,
        custo,
      }
    }
    const metaDe = (k: string) => (meta.ok ? meta.porCodigo.get(k) || { gasto: 0, impressoes: 0, cliques: 0 } : null)
    const anuncios = [...grupos.entries()].map(([k, g]) => linha(k, g, metaDe(k)))
      .sort((a, b) => {
        const ca = /^[A-Z]\d+[A-Z]*$/.test(a.chave), cb = /^[A-Z]\d+[A-Z]*$/.test(b.chave)
        if (ca !== cb) return ca ? -1 : 1
        return a.chave < b.chave ? -1 : a.chave > b.chave ? 1 : 0
      })
    let metaTotal: Meta | null = null
    if (meta.ok) { metaTotal = { gasto: 0, impressoes: 0, cliques: 0 }; for (const m of meta.porCodigo.values()) { metaTotal.gasto += m.gasto; metaTotal.impressoes += m.impressoes; metaTotal.cliques += m.cliques } }
    const total = linha('Total', T, metaTotal)

    return NextResponse.json({
      ok: true, de, ate, buscado_em: new Date().toISOString(),
      total, anuncios,
      fontes: {
        meta: meta.ok ? { ok: true, conta: 'act_' + CONTA, campanha: CAMPANHA_ID, obs: 'dias no fuso da conta de anúncios' } : { ok: false, motivo: meta.motivo },
        desistiram: cruzou ? 'cruzado: tocou no botão e nenhuma mensagem com o final do visitante chegou em 30 min' : `estimado: tocaram menos mandaram (sem cruzar as mensagens: ${(msgs as any).motivo || 'erro'})`,
        internos_excluidos: internos.size,
        leads_no_periodo: leads.length,
      },
    })
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: (e && e.message) || 'erro' }, { status: 200 })
  }
}
