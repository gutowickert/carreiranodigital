// Maia: os NÚMEROS DOS STORIES (08/12, Guto). Os stories que a Maia publica (stories.ts, eventos 'story_lote') somem do Instagram em
// 24 h, e os números deles (insights) também: tem que ler ANTES. Esta leitura roda de hora em hora (rotina.ts chama
// leNumerosStories) e guarda o último retrato de cada story no próprio lote: detalhe.numeros[<id do story no Instagram>].
// O que o Instagram dá de um story (Graph API, /{id}/insights):
//   views (visualizações), reach (contas alcançadas), replies (respostas), shares, total_interactions, follows, profile_visits
//   navigation com breakdown story_navigation_action_type: tap_forward (toque pra frente), tap_back (pra voltar),
//   tap_exit (saiu), swipe_forward (passou pro próximo perfil)
// Cada métrica é pedida junto; se a Meta recusar uma, pede uma por uma e fica com as que vierem (igual social.ts).
// Story simulado (id sim_..., sem MAIA_META_REAL) não é lido. Story que sumiu (passou das 24 h) fica marcado e não é lido de novo.
// Onde aparece: GET /api/maia/social?acao=stories&negocio=<id> (resumoStories) e o texto curto textoNumerosStories (pro painel e
// pro resumo da semana, quando ligarem).
import { maiaDb as db } from './db'
import { graph, tokenPagina } from './social'
import { metaReal } from './meta'

const H = 3600e3
const diaBR = (d: Date) => new Date(d.getTime() - 3 * H).toISOString().slice(0, 10)
const BASICAS = ['views', 'reach', 'replies', 'shares', 'total_interactions', 'follows', 'profile_visits']
const NOMES: Record<string, string> = { views: 'visualizacoes', reach: 'alcance', replies: 'respostas', shares: 'compartilhamentos', total_interactions: 'interacoes', follows: 'seguidores', profile_visits: 'visitas_perfil' }
const NAVEGA: Record<string, string> = { tap_forward: 'toques_frente', tap_back: 'toques_voltar', tap_exit: 'saidas', swipe_forward: 'passou_proximo' }

export type NumerosStory = { visualizacoes?: number; alcance?: number; respostas?: number; compartilhamentos?: number; interacoes?: number; seguidores?: number; visitas_perfil?: number
  toques_frente?: number; toques_voltar?: number; saidas?: number; passou_proximo?: number; lido_em: string; sumiu?: boolean; erro?: string }

const valor = (m: any) => { const v = m?.total_value?.value ?? m?.values?.[0]?.value; return typeof v === 'object' && v ? Object.values(v).reduce((s: number, x: any) => s + (Number(x) || 0), 0) : Number(v ?? 0) }
// o story não existe mais (passou das 24 h ou foi apagado). "Not enough viewers" (poucas visualizações) NÃO é sumiu: lê de novo depois
const sumiu = (e: any) => /does not exist|unsupported get request|cannot be loaded|has expired|media.*expired/i.test(String(e?.message || e))

// os números de UM story (id da mídia no Instagram)
export async function numerosDoStory(igMediaId: string, token: string): Promise<Omit<NumerosStory, 'lido_em'>> {
  const out: Record<string, number> = {}
  const pede = async (ms: string[]) => { const j = await graph('GET', `${igMediaId}/insights`, token, { metric: ms.join(',') }); for (const m of j.data || []) if (NOMES[m.name]) out[NOMES[m.name]] = valor(m) }
  try { await pede(BASICAS) } catch (e) {
    if (sumiu(e)) throw e
    for (const m of BASICAS) { try { await pede([m]) } catch (e2) { if (sumiu(e2) && !Object.keys(out).length) throw e2 } }
  }
  // a navegação vem quebrada por tipo de toque (o formato da resposta muda entre versões: lê os dois jeitos)
  try {
    const j = await graph('GET', `${igMediaId}/insights`, token, { metric: 'navigation', breakdown: 'story_navigation_action_type', metric_type: 'total_value' })
    for (const m of j.data || []) {
      for (const bd of m?.total_value?.breakdowns || []) for (const r of bd.results || []) {
        const k = NAVEGA[String(r.dimension_values?.[0] || '').toLowerCase()]
        if (k) out[k] = Number(r.value || 0)
      }
      const v = m?.values?.[0]?.value
      if (v && typeof v === 'object') for (const [k0, n] of Object.entries(v)) { const k = NAVEGA[k0.toLowerCase()]; if (k) out[k] = Number(n) || 0 }
    }
  } catch { /* sem navegação: fica só com as outras */ }
  return out
}

// os lotes postados nas últimas `horas` (de todo negócio, ou de um só)
async function lotesRecentes(negocio_id: string | null, relogio: Date, horas: number) {
  const desde = new Date(relogio.getTime() - (horas + 2) * H).toISOString()
  const evs = await db.lista('eventos', negocio_id ? { negocio_id, tipo: 'story_lote' } : { tipo: 'story_lote' }, { ordem: 'criado_em', desc: true, desde: ['criado_em', desde] })
  return evs.filter((e: any) => e.detalhe?.status === 'postado' && e.detalhe?.postado_em && relogio.getTime() - Date.parse(e.detalhe.postado_em) < horas * H)
}
const idsDoLote = (ev: any): string[] => [...new Set([...(ev.detalhe?.imgs || []).map((im: any) => im.ig_id), ...(ev.detalhe?.ig_ids || [])].filter(Boolean).map(String))]

// a leitura de hora em hora: todo story publicado pela Maia nas últimas 24 h, no máximo 1 leitura por story a cada 50 min.
// opc.forcar lê de novo mesmo com leitura recente; opc.negocio_id só de um negócio
export async function leNumerosStories(relogio = new Date(), opc: { negocio_id?: string | null; forcar?: boolean } = {}) {
  if (!metaReal()) return { pulou: 'modo simulado (sem MAIA_META_REAL)' }
  const lotes = await lotesRecentes(opc.negocio_id || null, relogio, 24)
  const negs = new Map<string, any>(), feitos: any[] = []
  for (const ev of lotes) {
    const ids = idsDoLote(ev).filter(id => !id.startsWith('sim_'))
    if (!ids.length) continue
    let neg = negs.get(ev.negocio_id)
    if (!neg) { neg = await db.um('negocios', { id: ev.negocio_id }); negs.set(ev.negocio_id, neg) }
    if (!neg || neg.contexto?.demo) continue
    const token = await tokenPagina(neg).catch(() => '')
    if (!token) { feitos.push({ lote: ev.id, erro: 'sem a chave da página' }); continue }
    const numeros: Record<string, NumerosStory> = { ...(ev.detalhe.numeros || {}) }
    let leu = 0
    for (const id of ids) {
      const ant = numeros[id]
      if (ant?.sumiu) continue
      if (!opc.forcar && ant?.lido_em && relogio.getTime() - Date.parse(ant.lido_em) < 50 * 60e3) continue
      try { numeros[id] = { ...(await numerosDoStory(id, token)), lido_em: relogio.toISOString() }; leu++ }
      catch (e: any) { numeros[id] = { ...(ant || {}), lido_em: ant?.lido_em || relogio.toISOString(), ...(sumiu(e) ? { sumiu: true } : { erro: String(e?.message || e).slice(0, 160) }) } }
    }
    if (!leu && JSON.stringify(numeros) === JSON.stringify(ev.detalhe.numeros || {})) continue
    // relê o lote antes de gravar (a rotina pode ter mudado outra coisa nele) e só troca os números
    const atual = await db.um('eventos', { id: ev.id }).catch(() => null)
    await db.atualiza('eventos', { id: ev.id }, { detalhe: { ...(atual?.detalhe || ev.detalhe), numeros, numeros_lido_em: relogio.toISOString() } })
    feitos.push({ negocio: ev.negocio_id, lote: ev.id, stories: ids.length, lidos: leu })
  }
  return { lotes: lotes.length, feitos }
}

// ---------- o que aparece no painel / relatório ----------
const soma = (xs: NumerosStory[], k: keyof NumerosStory) => xs.reduce((s, x) => s + (Number(x[k]) || 0), 0)
export async function resumoStories(negocio_id: string, dias = 7, relogio = new Date()) {
  const desde = new Date(relogio.getTime() - dias * 24 * H).toISOString()
  const evs = (await db.lista('eventos', { negocio_id, tipo: 'story_lote' }, { ordem: 'criado_em', desc: true, desde: ['criado_em', desde] }))
    .filter((e: any) => e.detalhe?.status === 'postado')
  const porDia: Record<string, any> = {}
  const todos: NumerosStory[] = [], porTipo: Record<string, NumerosStory[]> = { manha: [], bolao: [] }
  for (const e of evs) {
    const d = String(e.detalhe.data || diaBR(new Date(e.criado_em)))
    const ids = idsDoLote(e), nums = ids.map(id => e.detalhe.numeros?.[id]).filter((n: any) => n && !n.erro && n.alcance != null) as NumerosStory[]
    const o = (porDia[d] ||= { dia: d, stories: 0, com_numeros: 0, alcance: 0, visualizacoes: 0, respostas: 0, toques_frente: 0, toques_voltar: 0, saidas: 0 })
    o.stories += ids.length; o.com_numeros += nums.length
    for (const k of ['alcance', 'visualizacoes', 'respostas', 'toques_frente', 'toques_voltar', 'saidas'] as const) o[k] += soma(nums, k)
    todos.push(...nums); (porTipo[e.detalhe.lote] ||= []).push(...nums)
  }
  const media = (xs: NumerosStory[], k: keyof NumerosStory) => xs.length ? Math.round(soma(xs, k) / xs.length) : null
  const total = {
    stories: Object.values(porDia).reduce((s: number, o: any) => s + o.stories, 0), com_numeros: todos.length,
    alcance_medio: media(todos, 'alcance'), respostas: soma(todos, 'respostas'), saidas: soma(todos, 'saidas'),
    toques_frente: soma(todos, 'toques_frente'), toques_voltar: soma(todos, 'toques_voltar'),
    // quem sai do story em vez de seguir pro próximo: quanto menor, melhor (saídas ÷ alcance)
    taxa_saida: soma(todos, 'alcance') ? Math.round(soma(todos, 'saidas') / soma(todos, 'alcance') * 1000) / 10 : null,
    manha_alcance_medio: media(porTipo.manha || [], 'alcance'), bolao_alcance_medio: media(porTipo.bolao || [], 'alcance'),
  }
  return { dias, porDia: Object.values(porDia).sort((a: any, b: any) => a.dia.localeCompare(b.dia)), total, texto: textoDoResumo(total, dias) }
}
function textoDoResumo(t: any, dias: number) {
  if (!t.stories) return ''
  if (!t.com_numeros) return `Stories: ${t.stories} publicados nos últimos ${dias} dias (os números ainda não foram lidos).`
  const partes = [`Stories: ${t.stories} publicados nos últimos ${dias} dias, alcance médio de ${t.alcance_medio} pessoas por story`]
  if (t.manha_alcance_medio != null && t.bolao_alcance_medio != null) partes.push(`resultados ${t.manha_alcance_medio} e bolão ${t.bolao_alcance_medio}`)
  if (t.respostas) partes.push(`${t.respostas} ${t.respostas === 1 ? 'resposta' : 'respostas'}`)
  if (t.taxa_saida != null) partes.push(`${t.taxa_saida}% saíram no meio`)
  return partes.join(', ') + '.'
}
// o texto curto (uma linha), pro painel ou pro resumo da semana
export async function textoNumerosStories(negocio_id: string, dias = 7) {
  return (await resumoStories(negocio_id, dias).catch(() => null))?.texto || ''
}
