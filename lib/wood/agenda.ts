// Agendador do Instagram da Wood (02/12/2026, pedido do Guto: "monta um agendador próprio da Wood"). SEPARADO da Maia e do Oito:
// - usa só o login do Instagram (o mesmo app da Meta do Oito; a volta do login passa pela rota do Oito porque o endereço é fixo no app);
// - guarda tudo no bucket PRIVADO "wood" do storage da escola: conexao.json (token de 60 dias, renovado aqui) e agenda.json (os posts);
// - quem chama é o GitHub (.github/workflows/wood-agenda.yml), de 15 em 15 min: publica o que já está na hora.
// Reels, carrossel e foto. Um post nunca sai duas vezes: antes de chamar o Instagram ele vira "processando" e isso é gravado.
import { supabaseAdmin as sb } from '@/lib/supabase-admin'
import { IG_GRAPH, IG_VERSAO, igFetch, legendaIG, renovaToken, trocaCodigo } from '@/lib/oito/postar'
import { avisaDono } from '@/lib/oito/servico'

const B = 'wood'
export type Post = {
  id: string; quando: string; tipo: 'reels' | 'carrossel' | 'foto'
  video_url?: string; capa_url?: string; imagens?: string[]; imagem_url?: string; legenda: string
  status?: 'pendente' | 'processando' | 'publicado' | 'erro'; container?: string; ig_media_id?: string; link?: string
  publicado_em?: string; erro?: string; tentativas?: number; iniciado_em?: string
}
type Conexao = { token: string; expira_em: string; ig_user_id: string; usuario: string; tipo?: string; token_em: string }

async function le<T>(arq: string): Promise<T | null> {
  const { data, error } = await sb.storage.from(B).download(arq)
  if (error || !data) return null
  return JSON.parse(await data.text()) as T
}
async function grava(arq: string, v: unknown) {
  const { error } = await sb.storage.from(B).upload(arq, new Blob([JSON.stringify(v, null, 1)], { type: 'application/json' }), { upsert: true, contentType: 'application/json' })
  if (error) throw new Error('não gravou ' + arq + ': ' + error.message)
}

// a volta do login do Instagram (chamada pela rota do Oito quando o state é da Wood)
export async function conectaWood(code: string) {
  const t = await trocaCodigo(code)
  if (t.tipo && !/BUSINESS|CREATOR/i.test(t.tipo)) throw new Error('A conta do Instagram é pessoal: troque pra profissional (comercial ou criador) e conecte de novo.')
  await grava('conexao.json', { ...t, token_em: new Date().toISOString() })
  avisaDono('Wood: Instagram conectado', `@${t.usuario} ligado ao agendador da Wood`)
  return { usuario: t.usuario }
}

// a conexão, renovando o token quando ele tem mais de 20 dias (vale 60)
async function conexao(): Promise<Conexao | null> {
  const c = await le<Conexao>('conexao.json')
  if (!c?.token) return null
  if (Date.now() - Date.parse(c.token_em || '2000-01-01') > 20 * 86400e3) {
    try { const r = await renovaToken(c.token); Object.assign(c, r, { token_em: new Date().toISOString() }); await grava('conexao.json', c) } catch { /* segue com o atual até vencer */ }
  }
  return c
}

const espera = (ms: number) => new Promise(r => setTimeout(r, ms))
async function estado(id: string, auth: Record<string, string>) {
  const s = await igFetch(`${IG_GRAPH}/${IG_VERSAO}/${id}?fields=status_code,status`, { headers: auth })
  return String(s.status_code || '')
}
async function esperaPronto(id: string, auth: Record<string, string>, ate: number) {
  while (Date.now() < ate) {
    const s = await estado(id, auth)
    if (s === 'FINISHED') return 'FINISHED'
    if (s === 'ERROR' || s === 'EXPIRED') throw new Error('o Instagram recusou a mídia (' + s + ')')
    await espera(5000)
  }
  return 'IN_PROGRESS'
}

async function criaContainer(c: Conexao, p: Post, auth: Record<string, string>, ate: number) {
  const base = `${IG_GRAPH}/${IG_VERSAO}/${c.ig_user_id}`
  const legenda = legendaIG(p.legenda)
  const post = (body: Record<string, string>) => igFetch(`${base}/media`, { method: 'POST', headers: auth, body: new URLSearchParams(body) })
  if (p.tipo === 'reels') {
    if (!p.video_url) throw new Error('reels sem video_url')
    return String((await post({ media_type: 'REELS', video_url: p.video_url, caption: legenda, share_to_feed: 'true', ...(p.capa_url ? { cover_url: p.capa_url } : {}) })).id)
  }
  if (p.tipo === 'foto') {
    if (!p.imagem_url) throw new Error('foto sem imagem_url')
    return String((await post({ image_url: p.imagem_url, caption: legenda })).id)
  }
  const imgs = p.imagens || []
  if (imgs.length < 2 || imgs.length > 10) throw new Error('carrossel precisa de 2 a 10 imagens')
  const filhos: string[] = []
  for (const u of imgs) filhos.push(String((await post({ image_url: u, is_carousel_item: 'true' })).id))
  for (const f of filhos) if ((await esperaPronto(f, auth, ate)) !== 'FINISHED') throw new Error('imagem do carrossel demorou demais')
  return String((await post({ media_type: 'CAROUSEL', children: filhos.join(','), caption: legenda })).id)
}

async function publica(c: Conexao, p: Post, auth: Record<string, string>) {
  const pub = await igFetch(`${IG_GRAPH}/${IG_VERSAO}/${c.ig_user_id}/media_publish`, { method: 'POST', headers: auth, body: new URLSearchParams({ creation_id: p.container! }) })
  p.ig_media_id = String(pub.id)
  try { p.link = (await igFetch(`${IG_GRAPH}/${IG_VERSAO}/${p.ig_media_id}?fields=permalink`, { headers: auth })).permalink } catch { }
  p.status = 'publicado'; p.publicado_em = new Date().toISOString(); p.erro = undefined
  avisaDono('Wood: post publicado', `${p.id} saiu no Instagram${p.link ? ' ' + p.link : ''}`)
}

// roda a agenda: publica o que já está na hora (até 24 h de atraso) e termina os que ficaram processando
export async function rodaAgenda(opc: { limiteMs?: number } = {}) {
  const ate = Date.now() + (opc.limiteMs ?? 240e3)
  const ag = (await le<Post[]>('agenda.json')) || []
  const c = await conexao()
  if (!c) return { ok: false, motivo: 'Instagram da Wood ainda não conectado (abrir /api/wood/instagram)', pendentes: ag.filter(p => (p.status || 'pendente') === 'pendente').length }
  const auth = { Authorization: 'Bearer ' + c.token }
  const feitos: any[] = []
  for (const p of ag) {
    const st = p.status || 'pendente'
    if (st === 'publicado' || st === 'erro') continue
    const hora = Date.parse(p.quando)
    if (st === 'pendente' && !(hora <= Date.now())) continue
    if (st === 'pendente' && Date.now() - hora > 24 * 3600e3) { p.status = 'erro'; p.erro = 'passou mais de 24 h da hora marcada sem publicar'; feitos.push({ id: p.id, erro: p.erro }); continue }
    if (Date.now() > ate) break
    try {
      if (st === 'pendente') {
        p.status = 'processando'; p.iniciado_em = new Date().toISOString(); p.tentativas = (p.tentativas || 0) + 1
        await grava('agenda.json', ag)   // trava: outra rodada não pega o mesmo post
        p.container = await criaContainer(c, p, auth, ate)
        await grava('agenda.json', ag)
      }
      if (!p.container) throw new Error('sem container')
      const s = await esperaPronto(p.container, auth, ate)
      if (s === 'FINISHED') { await publica(c, p, auth); feitos.push({ id: p.id, publicado: p.ig_media_id }) }
      else if (Date.now() - Date.parse(p.iniciado_em || p.quando) > 2 * 3600e3) throw new Error('o Instagram não terminou de processar em 2 h')
      else feitos.push({ id: p.id, processando: true })
    } catch (e: any) {
      const msg = String(e?.message || e).slice(0, 300)
      p.container = undefined
      if ((p.tentativas || 0) >= 3) { p.status = 'erro'; p.erro = msg; avisaDono('Wood: post não saiu', `${p.id}: ${msg}`) }
      else { p.status = 'pendente'; p.erro = msg }
      feitos.push({ id: p.id, erro: msg })
    }
    await grava('agenda.json', ag)
  }
  return { ok: true, conta: '@' + c.usuario, feitos, proximos: ag.filter(p => (p.status || 'pendente') === 'pendente').map(p => ({ id: p.id, quando: p.quando })) }
}

// o retrato da agenda (sem o token): pra conferir de fora
export async function verAgenda() {
  const [ag, c] = await Promise.all([le<Post[]>('agenda.json'), le<Conexao>('conexao.json')])
  return {
    conexao: c ? { usuario: '@' + c.usuario, tipo: c.tipo, expira_em: c.expira_em, renovado_em: c.token_em } : null,
    posts: (ag || []).map(p => ({ id: p.id, quando: p.quando, tipo: p.tipo, status: p.status || 'pendente', link: p.link, erro: p.erro })),
  }
}
