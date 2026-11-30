// Maia: o HISTÓRICO DO INSTAGRAM do negócio (30/11, Guto: "antes de sugerir, estudar o histórico pra não repetir e começar pelo
// que funciona"). Lê os últimos ~60 posts do Instagram (Graph: {ig}/media) com curtidas e comentários e, se a permissão deixar,
// o alcance, os salvos e os compartilhamentos (insights; erro de permissão → segue sem). Guarda um RESUMO em cache (evento
// 'ig_historico'), renovado 1x por semana: formatos usados, os 5 que mais engajaram, o que saiu nas últimas semanas, o assunto que
// se repete e engaja pouco, formato nunca usado e se pergunta no fim gera comentário. A pauta semanal (pauta-semana.ts) usa.
// Mesma chave e caminho do social.ts (tokenPagina / igDe). Sem MAIA_META_REAL=1 não sai pra Meta (o teste injeta os posts).
import { maiaDb as db } from './db'

export type PostIG = { id: string; caption?: string; media_type?: string; media_product_type?: string; timestamp: string; like_count?: number; comments_count?: number; permalink?: string; reach?: number | null; saved?: number | null; shares?: number | null }
export type ResumoIG = {
  lidos: number; de: string | null; ate: string | null; insights: boolean
  formatos: Record<string, { n: number; media: number }>
  nunca_usados: string[]
  top5: { dia: string; formato: string; texto: string; curtidas: number; comentarios: number; alcance: number | null; link?: string | null }[]
  recentes: { dia: string; formato: string; texto: string; engaj: number }[]          // últimas 3 semanas (não repetir)
  repetidos_fracos: { assunto: string; vezes: number; media: number }[]           // assunto que abre 3+ posts em 3 semanas e engaja abaixo da média
  pergunta_no_fim: { n: number; media_coment: number; media_coment_sem: number } | null
  media_geral: number
}

const DIA = 86400e3
const semAc = (s: any) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
export const formatoDe = (p: PostIG) => p.media_product_type === 'REELS' ? 'reels' : p.media_type === 'CAROUSEL_ALBUM' ? 'carrossel' : p.media_type === 'VIDEO' ? 'video' : 'foto'
const engaj = (p: PostIG) => (p.like_count || 0) + (p.comments_count || 0)
const curto = (s: any, n = 110) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t }
// o "assunto" de um post: as 2 primeiras palavras da legenda (ex.: "saiu aqui", "bolao mega"), sem emoji nem pontuação
const assuntoDe = (p: PostIG) => semAc(p.caption).replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(w => w.length >= 2).slice(0, 2).join(' ')
const terminaComPergunta = (p: PostIG) => /\?\s*(#[\p{L}\d_]+\s*)*$/u.test(String(p.caption || '').replace(/[\p{Extended_Pictographic}️]/gu, '').trim())

// o resumo, sem rede (o teste chama direto)
export function resumeHistorico(posts: PostIG[], agora = new Date()): ResumoIG {
  const ps = [...posts].filter(p => p?.timestamp).sort((a, b) => b.timestamp.localeCompare(a.timestamp))
  const media = (l: PostIG[], f: (p: PostIG) => number = engaj) => l.length ? Math.round(l.reduce((t, p) => t + f(p), 0) / l.length * 10) / 10 : 0
  const formatos: ResumoIG['formatos'] = {}
  const seisSem = ps.filter(p => Date.parse(p.timestamp) >= agora.getTime() - 42 * DIA)
  for (const f of ['reels', 'foto', 'carrossel', 'video']) {
    const l = (seisSem.length >= 6 ? seisSem : ps).filter(p => formatoDe(p) === f)
    if (l.length) formatos[f] = { n: l.length, media: media(l) }
  }
  const usados = new Set<string>(ps.map(formatoDe))
  const insights = ps.some(p => p.reach != null)
  const nota = (p: PostIG) => insights && p.reach != null ? p.reach + 10 * ((p.saved || 0) + (p.shares || 0)) : engaj(p)
  const top5 = [...ps].sort((a, b) => nota(b) - nota(a)).slice(0, 5).map(p => ({ dia: p.timestamp.slice(0, 10), formato: formatoDe(p), texto: curto(p.caption), curtidas: p.like_count || 0, comentarios: p.comments_count || 0, alcance: p.reach ?? null, link: p.permalink || null }))
  const tres = ps.filter(p => Date.parse(p.timestamp) >= agora.getTime() - 21 * DIA)
  const recentes = tres.map(p => ({ dia: p.timestamp.slice(0, 10), formato: formatoDe(p), texto: curto(p.caption, 90), engaj: engaj(p) }))
  const mg = media(ps)
  const porAssunto = new Map<string, PostIG[]>()
  for (const p of tres) { const a = assuntoDe(p); if (a) porAssunto.set(a, [...(porAssunto.get(a) || []), p]) }
  const repetidos_fracos = [...porAssunto.entries()].filter(([, l]) => l.length >= 3 && media(l) < mg).map(([assunto, l]) => ({ assunto, vezes: l.length, media: media(l) }))
  const comP = ps.filter(terminaComPergunta), semP = ps.filter(p => !terminaComPergunta(p))
  return {
    lidos: ps.length, de: ps.at(-1)?.timestamp.slice(0, 10) || null, ate: ps[0]?.timestamp.slice(0, 10) || null, insights,
    formatos, nunca_usados: ['reels', 'foto', 'carrossel'].filter(f => !usados.has(f)), top5, recentes, repetidos_fracos,
    pergunta_no_fim: comP.length ? { n: comP.length, media_coment: media(comP, p => p.comments_count || 0), media_coment_sem: media(semP, p => p.comments_count || 0) } : null,
    media_geral: mg,
  }
}

// o resumo em texto, pro pedido da IA
export function textoDoHistorico(r: ResumoIG | null) {
  if (!r || !r.lidos) return 'HISTÓRICO DO INSTAGRAM: não deu pra ler (segue sem).'
  const ddmm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`
  const l: string[] = [`HISTÓRICO DO INSTAGRAM (${r.lidos} posts de ${ddmm(r.de!)} a ${ddmm(r.ate!)}; engajamento = curtidas + comentários${r.insights ? ', e o alcance quando tem' : ''}; média geral ${r.media_geral}):`]
  l.push('Formatos: ' + Object.entries(r.formatos).map(([f, x]) => `${f} ${x.n} posts, média ${x.media}`).join(' · '))
  if (r.nunca_usados.length) l.push('Formato NUNCA usado (vale testar): ' + r.nunca_usados.join(', '))
  l.push('Os 5 que MAIS engajaram:\n' + r.top5.map((p, i) => `${i + 1}. ${ddmm(p.dia)} ${p.formato}: "${p.texto}" (${p.curtidas} curtidas, ${p.comentarios} comentários${p.alcance != null ? ', alcance ' + p.alcance : ''})`).join('\n'))
  if (r.repetidos_fracos.length) l.push('Assunto REPETIDO E FRACO nas últimas 3 semanas (não entra no feed desta semana): ' + r.repetidos_fracos.map(x => `"${x.assunto}..." ${x.vezes} vezes, média ${x.media}`).join('; '))
  if (r.pergunta_no_fim) l.push(`Legenda que termina com pergunta: ${r.pergunta_no_fim.n} posts, média de ${r.pergunta_no_fim.media_coment} comentários (sem pergunta: ${r.pergunta_no_fim.media_coment_sem})`)
  if (r.recentes.length) l.push('O que saiu nas últimas 3 semanas (NÃO repetir tema nem ângulo):\n' + r.recentes.map(p => `- ${ddmm(p.dia)} ${p.formato}: "${p.texto}" (${p.engaj})`).join('\n'))
  return l.join('\n')
}

// lê da Meta (60 posts; os insights dos 30 mais novos, parando no primeiro erro de permissão)
export async function lePostsIG(neg: any, max = 60): Promise<PostIG[]> {
  const { graph, tokenPagina, igDe } = await import('./social')
  const token = await tokenPagina(neg)
  const ig = await igDe(neg, token)
  const out: PostIG[] = []
  let after: string | null = null
  for (let pag = 0; pag < 4 && out.length < max; pag++) {
    const j: any = await graph('GET', `${ig}/media`, token, { fields: 'id,caption,media_type,media_product_type,timestamp,like_count,comments_count,permalink', limit: Math.min(50, max - out.length), ...(after ? { after } : {}) })
    out.push(...(j?.data || []))
    after = j?.paging?.cursors?.after && j?.paging?.next ? j.paging.cursors.after : null
    if (!after) break
  }
  let semPermissao = false
  for (const p of out.slice(0, 30)) {
    if (semPermissao) break
    try {
      const j: any = await graph('GET', `${p.id}/insights`, token, { metric: 'reach,saved,shares' })
      for (const d of j?.data || []) { const v = d?.values?.[0]?.value ?? d?.total_value?.value; if (d?.name === 'reach') p.reach = v; if (d?.name === 'saved') p.saved = v; if (d?.name === 'shares') p.shares = v }
    } catch (e: any) { if (/permiss|\(#10\)|\(#200\)|insights/i.test(String(e?.message || e))) semPermissao = true }
  }
  return out
}

// o resumo do cache (até 7 dias), ou lê de novo. Erro (sem chave, sem permissão) → null e a pauta segue sem
export async function historicoIG(neg: any, opc: { agora?: Date; forcar?: boolean; ler?: (neg: any) => Promise<PostIG[]> } = {}): Promise<ResumoIG | null> {
  const agora = opc.agora || new Date()
  const ult = (await db.lista('eventos', { negocio_id: neg.id, tipo: 'ig_historico' }, { ordem: 'criado_em', desc: true, limite: 1 }))[0]
  if (ult && !opc.forcar && agora.getTime() - Date.parse(ult.detalhe?.lido_em || ult.criado_em) < 7 * DIA && ult.detalhe?.resumo) return ult.detalhe.resumo
  if (!neg?.meta?.ig_id && !neg?.meta?.page_id) return null
  try {
    const { metaReal } = await import('./meta')
    if (!opc.ler && !metaReal()) return ult?.detalhe?.resumo || null
    const posts = await (opc.ler || lePostsIG)(neg)
    const resumo = resumeHistorico(posts, agora)
    await db.evento('ig_historico', neg.id, { lido_em: agora.toISOString(), resumo })
    return resumo
  } catch (e: any) {
    await db.evento('ig_historico_erro', neg.id, { erro: String(e?.message || e).slice(0, 200) }).catch(() => null)
    return ult?.detalhe?.resumo || null
  }
}
