// Agendador do Instagram do Valezão (25/12/2026, ok do Guto: "pode criar sim"). SEPARADO da Wood, da Maia e do Oito:
// - usa o mesmo login do Instagram do Oito (a volta passa pela rota do Oito, que é o endereço fixo no app da Meta);
// - conta (o @ que pode ligar), conexão (token), agenda e trava ficam na tabela oito_estado, com chave "valezao_…". NÃO usar arquivo
//   do storage pra isso: ele devolve a versão antiga logo depois de gravar (visto na prova de 25/12) e o post sairia repetido;
// - os vídeos e as imagens ficam no bucket PRIVADO "valezao";
// - quem chama é o cron da Vercel, de 15 em 15 min.
// Travas: só sai post com aprovado:true (ok do Guto); só liga o @ que está em valezao_conta; uma rodada por vez (valezao_trava);
// post atrasado além da validade não sai ("é amanhã" não pode sair depois); não manda aviso no WhatsApp de ninguém.
import { supabaseAdmin as sb } from '@/lib/supabase-admin'
import { IG_GRAPH, IG_VERSAO, igFetch, legendaIG, renovaToken, trocaCodigo } from '@/lib/oito/postar'

const B = 'valezao'
export type Post = {
  id: string; quando: string; tipo: 'reels' | 'carrossel' | 'foto' | 'story'
  // caminhos DENTRO do bucket privado; o Instagram recebe um endereço assinado, que só nasce na hora de postar
  video?: string; capa?: string; imagem?: string; imagens?: string[]; legenda?: string
  aprovado?: boolean; validade_h?: number
  status?: 'pendente' | 'processando' | 'publicado' | 'erro'; container?: string; ig_media_id?: string; link?: string
  publicado_em?: string; erro?: string; tentativas?: number; iniciado_em?: string
}
type Conexao = { token: string; expira_em: string; ig_user_id: string; usuario: string; tipo?: string; token_em: string }

const T = 'oito_estado', k = (c: string) => 'valezao_' + c
async function le<V>(chave: string): Promise<V | null> {
  const { data, error } = await sb.from(T).select('valor').eq('chave', k(chave)).maybeSingle()
  if (error) throw new Error('não leu ' + chave + ': ' + error.message)
  return (data?.valor as V) ?? null
}
async function grava(chave: string, valor: unknown) {
  const { error } = await sb.from(T).upsert({ chave: k(chave), valor }, { onConflict: 'chave' })
  if (error) throw new Error('não gravou ' + chave + ': ' + error.message)
}

// a volta do login (chamada pela rota do Oito quando o state é "valezao")
export async function conectaValezao(code: string) {
  const conta = await le<{ usuario: string }>('conta')
  if (!conta?.usuario) throw new Error('O nome da conta do jogo ainda não foi cadastrado.')
  const t = await trocaCodigo(code)
  if (String(t.usuario).toLowerCase() !== conta.usuario.replace(/^@/, '').toLowerCase()) throw new Error(`Entrou com @${t.usuario}, mas a conta do jogo é @${conta.usuario}. Saia dessa conta no Instagram e abra o link de novo.`)
  if (t.tipo && !/BUSINESS|CREATOR/i.test(t.tipo)) throw new Error('A conta ainda é pessoal: troque pra profissional (Empresa) e abra o link de novo.')
  await grava('conexao', { ...t, token_em: new Date().toISOString() })
  return { usuario: t.usuario }
}

// a conexão, renovando o token quando ele tem mais de 20 dias (vale 60)
async function conexao(): Promise<Conexao | null> {
  const c = await le<Conexao>('conexao')
  if (!c?.token) return null
  if (Date.now() - Date.parse(c.token_em || '2000-01-01') > 20 * 86400e3) {
    try { const r = await renovaToken(c.token); Object.assign(c, r, { token_em: new Date().toISOString() }); await grava('conexao', c) } catch { /* segue com o atual até vencer */ }
  }
  return c
}

// a chave é única na tabela: só uma rodada consegue criar a trava. Trava com mais de 10 min é de rodada que morreu.
async function pegaTrava() {
  const cria = async () => !(await sb.from(T).insert({ chave: k('trava'), valor: { em: new Date().toISOString() } })).error
  if (await cria()) return true
  const t = await le<{ em: string }>('trava')
  if (!t || Date.now() - Date.parse(t.em) < 10 * 60e3) return false
  await sb.from(T).delete().eq('chave', k('trava')).eq('valor->>em', t.em)
  return cria()
}

const espera = (ms: number) => new Promise(r => setTimeout(r, ms))
async function estado(id: string, auth: Record<string, string>) {
  return String((await igFetch(`${IG_GRAPH}/${IG_VERSAO}/${id}?fields=status_code`, { headers: auth })).status_code || '')
}
async function esperaPronto(id: string, auth: Record<string, string>, ate: number) {
  while (Date.now() < ate) {
    const s = await estado(id, auth)
    if (s === 'FINISHED' || s === 'PUBLISHED') return s
    if (s === 'ERROR' || s === 'EXPIRED') throw new Error('o Instagram recusou a mídia (' + s + ')')
    await espera(5000)
  }
  return 'IN_PROGRESS'
}
async function endereco(caminho: string) {
  const { data, error } = await sb.storage.from(B).createSignedUrl(caminho, 3 * 3600)
  if (error || !data) throw new Error('arquivo não encontrado: ' + caminho)
  return data.signedUrl
}

async function criaContainer(c: Conexao, p: Post, auth: Record<string, string>, ate: number) {
  const caption = legendaIG(p.legenda)
  const post = async (body: Record<string, string>) => String((await igFetch(`${IG_GRAPH}/${IG_VERSAO}/${c.ig_user_id}/media`, { method: 'POST', headers: auth, body: new URLSearchParams(body) })).id)
  if (p.tipo === 'reels') {
    if (!p.video) throw new Error('reels sem vídeo')
    return post({ media_type: 'REELS', video_url: await endereco(p.video), caption, share_to_feed: 'true', ...(p.capa ? { cover_url: await endereco(p.capa) } : {}) })
  }
  if (p.tipo === 'story') {
    if (p.video) return post({ media_type: 'STORIES', video_url: await endereco(p.video) })
    if (p.imagem) return post({ media_type: 'STORIES', image_url: await endereco(p.imagem) })
    throw new Error('story sem arquivo')
  }
  if (p.tipo === 'foto') {
    if (!p.imagem) throw new Error('foto sem imagem')
    return post({ image_url: await endereco(p.imagem), caption })
  }
  const imgs = p.imagens || []
  if (imgs.length < 2 || imgs.length > 10) throw new Error('carrossel precisa de 2 a 10 imagens')
  const filhos: string[] = []
  for (const i of imgs) filhos.push(await post({ image_url: await endereco(i), is_carousel_item: 'true' }))
  for (const f of filhos) if ((await esperaPronto(f, auth, ate)) !== 'FINISHED') throw new Error('imagem do carrossel demorou demais')
  return post({ media_type: 'CAROUSEL', children: filhos.join(','), caption })
}

async function publica(c: Conexao, p: Post, auth: Record<string, string>) {
  try {
    const pub = await igFetch(`${IG_GRAPH}/${IG_VERSAO}/${c.ig_user_id}/media_publish`, { method: 'POST', headers: auth, body: new URLSearchParams({ creation_id: p.container! }) })
    p.ig_media_id = String(pub.id)
  } catch (e) {
    // a resposta pode ter se perdido com o post já no ar. Sem certeza de que NÃO saiu, para e deixa pra gente olhar.
    const s = await estado(p.container!, auth).catch(() => 'sem resposta')
    if (s === 'FINISHED') throw e
    if (s !== 'PUBLISHED') { p.tentativas = 99; throw new Error('não deu pra confirmar se saiu; conferir no Instagram antes de repetir') }
  }
  if (p.ig_media_id) try { p.link = (await igFetch(`${IG_GRAPH}/${IG_VERSAO}/${p.ig_media_id}?fields=permalink`, { headers: auth })).permalink } catch { }
  p.status = 'publicado'; p.publicado_em = new Date().toISOString(); p.erro = undefined
}

export async function rodaAgenda(opc: { limiteMs?: number } = {}) {
  const ate = Date.now() + (opc.limiteMs ?? 240e3)
  if (!(await le<Conexao>('conexao'))?.token) return { ok: false, motivo: 'Instagram ainda não conectado' }
  if (!(await pegaTrava())) return { ok: false, motivo: 'outra rodada em andamento' }
  try {
    const ag = (await le<Post[]>('agenda')) || []
    const c = (await conexao())!
    const auth = { Authorization: 'Bearer ' + c.token }
    const feitos: { id: string; resultado: string }[] = []
    for (const p of ag) {
      const st = p.status || 'pendente'
      if (st === 'publicado' || st === 'erro' || p.aprovado !== true) continue
      const hora = Date.parse(p.quando)
      if (!(hora <= Date.now())) continue
      if (st === 'pendente' && Date.now() - hora > (p.validade_h ?? 3) * 3600e3) {
        p.status = 'erro'; p.erro = 'passou da hora sem publicar' + (p.erro ? ' (' + p.erro + ')' : '')
        feitos.push({ id: p.id, resultado: p.erro }); await grava('agenda', ag); continue
      }
      if (Date.now() > ate) break
      try {
        if (st === 'pendente') {
          p.status = 'processando'; p.iniciado_em = new Date().toISOString(); p.tentativas = (p.tentativas || 0) + 1
          await grava('agenda', ag)
          p.container = await criaContainer(c, p, auth, ate)
          await grava('agenda', ag)
        }
        if (!p.container) throw new Error('a rodada anterior parou no meio')
        const s = await esperaPronto(p.container, auth, ate)
        if (s === 'PUBLISHED') { p.status = 'publicado'; p.publicado_em = new Date().toISOString(); feitos.push({ id: p.id, resultado: 'já estava publicado' }) }
        else if (s === 'FINISHED') { await publica(c, p, auth); feitos.push({ id: p.id, resultado: 'publicado' }) }
        else if (Date.now() - Date.parse(p.iniciado_em || p.quando) > 2 * 3600e3) throw new Error('o Instagram não terminou de processar em 2 h')
        else feitos.push({ id: p.id, resultado: 'processando' })
      } catch (e: any) {
        p.erro = String(e?.message || e).slice(0, 300)
        p.container = undefined
        p.status = (p.tentativas || 0) >= 3 ? 'erro' : 'pendente'
        feitos.push({ id: p.id, resultado: p.erro })
      }
      await grava('agenda', ag)
    }
    return { ok: true, feitos: feitos.length }
  } finally { await sb.from(T).delete().eq('chave', k('trava')) }
}

// retrato pra conferir de fora: só o que já é público. O que ainda vai sair não aparece (é surpresa do lançamento).
export async function verAgenda() {
  const [ag, c] = await Promise.all([le<Post[]>('agenda'), le<Conexao>('conexao')])
  const n = (f: (p: Post) => boolean) => (ag || []).filter(f).length
  return {
    conectado: c ? '@' + c.usuario : null, expira_em: c?.expira_em || null,
    aguardando_ok: n(p => !p.status && p.aprovado !== true), na_fila: n(p => p.aprovado === true && ['pendente', 'processando'].includes(p.status || 'pendente')),
    com_erro: n(p => p.status === 'erro'), publicados: (ag || []).filter(p => p.status === 'publicado').map(p => p.link || p.id),
  }
}
