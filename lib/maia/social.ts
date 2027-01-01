// Maia: social media (06/11; desde 08/11 faz parte do plano único de R$ 997). Ela posta no Instagram e no Facebook do negócio e lê os resultados.
//   a) agenda: cada post = uma PEÇA (maia_pecas, tipo 'post' pra foto/carrossel e 'video' pra reels) + o registro da agenda em
//      maia_eventos 'social_post' (detalhe: peca_id, quando, tipo, midias, tema, formato, objetivo, redes, status, ids da Meta).
//      A legenda é o texto da peça: o ajuste do dono ou da equipe já vale pra publicação.
//      status: rascunho → aprovado_equipe → aprovado_dono → agendado → publicando/processando → publicado | erro | descartado
//      Só publica com os dois joinhas (aprovacao.ts: equipe primeiro, depois o 👍 do dono, que chega pelo WhatsApp dele).
//   b) publicar: Instagram (/{ig}/media → espera FINISHED → /{ig}/media_publish; foto, carrossel e REELS) e Facebook
//      (/{page}/photos, carrossel = fotos não publicadas + /{page}/feed com attached_media, vídeo = /{page}/videos), com a chave da página.
//      Limite da Meta: 100 posts por 24 h no Instagram (content_publishing_limit), conferido antes de publicar; container vence em 24 h.
//   c) resultados: 1x por dia, os posts dos últimos 30 dias (maia_eventos 'social_resultado', um retrato por post por dia).
//   d) análise do mês: no dia 1, a IA (modelo maior) compara tema, formato e horário → peça 'relatorio' que passa pela equipe.
//   e) link do perfil: wa.me com "Vim pelo Instagram"; o atendimento marca o lead com origem 'instagram' (origemDoTexto).
// Travas: tudo só com MAIA_SOCIAL_LIGADO=1 na rotina; sem MAIA_META_REAL=1 é simulado (ids sim_, nada sai pra Meta).
// Chave: meta.social_token do negócio, ou MAIA_SOCIAL_TOKEN, ou a do tráfego (MAIA_ADS_TOKEN/FB_ADS_TOKEN). Dela sai a chave da página.
import { maiaDb as db } from './db'
import { metaReal } from './meta'
import { conversaDoDono, conversaDaOperacao, mandaImagem, mandaVideo, mandaTexto, avisaEquipe } from './canal'
import { donoAprova, semAprovacao } from './aprovacao'
import { comFerramentas, JEITO } from './ia'
import { tomDoNegocio, textoNoTom } from './tom'
import { isoBR } from '@/lib/periodos'
import { tokenSocial, tokenWa, cifra } from './segredo'
import { regrasDeConteudo, travaDoFeed } from './regras-conteudo'

const GRAPH = 'https://graph.facebook.com/v25.0'
export const socialLigado = () => process.env.MAIA_SOCIAL_LIGADO === '1'
const horaBR = (d = new Date()) => (d.getUTCHours() + 21) % 24
const espera = (ms: number) => new Promise(r => setTimeout(r, ms))
const ESPERA_MS = () => Number(process.env.MAIA_SOCIAL_ESPERA_MS || 5000)
const sim = (o: string) => 'sim_' + o + '_' + Math.random().toString(36).slice(2, 8)

export type TipoPost = 'foto' | 'carrossel' | 'reels'
export type Midia = { url?: string; caminho?: string; tipo?: 'foto' | 'video' }
export type Rede = 'instagram' | 'facebook'
const ABERTOS = ['rascunho', 'aprovado_equipe', 'aprovado_dono', 'agendado', 'processando', 'publicando']

// ---------- a Graph API ----------
export async function graph(metodo: 'GET' | 'POST', caminho: string, token: string, params: Record<string, any> = {}) {
  const u = new URL(`${GRAPH}/${caminho}`)
  let body: URLSearchParams | undefined
  if (metodo === 'GET') for (const [k, v] of Object.entries(params)) u.searchParams.set(k, String(v))
  else { body = new URLSearchParams(); for (const [k, v] of Object.entries(params)) body.append(k, typeof v === 'string' ? v : JSON.stringify(v)) }
  const r = await fetch(u, { method: metodo, headers: { Authorization: 'Bearer ' + token }, ...(body ? { body } : {}), signal: AbortSignal.timeout(60000) })
  const j: any = await r.json().catch(() => ({}))
  if (!r.ok || j.error) throw new Error('Meta: ' + String(j?.error?.error_user_msg || j?.error?.message || r.status).slice(0, 300))
  return j
}
const tokenBase = (neg: any) => String(tokenSocial(neg) || process.env.MAIA_SOCIAL_TOKEN || process.env.MAIA_ADS_TOKEN || process.env.FB_ADS_TOKEN || '')
const chavesPagina = new Map<string, string>()
// a chave da página (é ela que publica no Facebook e, no login do Facebook, no Instagram ligado à página)
export async function tokenPagina(neg: any) {
  const pagina = String(neg?.meta?.page_id || '')
  if (!pagina) throw new Error('falta a página do negócio (meta.page_id)')
  if (chavesPagina.has(pagina)) return chavesPagina.get(pagina)!
  const base = tokenBase(neg)
  if (!base) throw new Error('falta a chave (meta.social_token, MAIA_SOCIAL_TOKEN ou MAIA_ADS_TOKEN)')
  const j = await graph('GET', pagina, base, { fields: 'access_token' }).catch(() => null)
  const t = j?.access_token || base
  chavesPagina.set(pagina, t)
  return t
}
// 10/12 (Resolve: post deu "(#10)" no Instagram e "(#200) as the page itself" no Facebook): quando o post dá erro, a Maia
// confere a chave que usou, sem nunca guardar a chave: de quem é (debug_token), os escopos e em quais ativos, se a página está
// em /me/accounts e com quais tarefas, o erro exato ao pedir a chave da página e se o Instagram abre. Vai em detalhe.diagnostico.
export async function diagnosticoChave(neg: any) {
  const base = tokenBase(neg), pg = String(neg?.meta?.page_id || ''), ig = String(neg?.meta?.ig_id || '')
  const msg = (e: any) => String(e?.message || e).slice(0, 300)
  const d: any = { chave: tokenSocial(neg) ? 'do negócio' : process.env.MAIA_SOCIAL_TOKEN ? 'MAIA_SOCIAL_TOKEN' : process.env.MAIA_ADS_TOKEN ? 'MAIA_ADS_TOKEN' : 'FB_ADS_TOKEN', em: new Date().toISOString() }
  if (!base) return { ...d, erro: 'sem chave' }
  try { const x = (await graph('GET', 'debug_token', base, { input_token: base })).data || {}; Object.assign(d, { usuario: x.user_id || null, app: x.app_id || null, tipo: x.type || null, valida: x.is_valid, expira: x.expires_at ?? null, escopos: x.scopes || [], granular: (x.granular_scopes || []).map((g: any) => ({ escopo: g.scope, ativos: g.target_ids || 'todos' })) }) } catch (e) { d.debug_erro = msg(e) }
  try { d.me = await graph('GET', 'me', base, { fields: 'id,name' }) } catch (e) { d.me_erro = msg(e) }
  try { const a = await graph('GET', 'me/accounts', base, { fields: 'id,name,tasks', limit: 100 }); d.paginas = (a.data || []).map((p: any) => ({ id: p.id, nome: p.name, tarefas: p.tasks })); d.tem_a_pagina = d.paginas.some((p: any) => p.id === pg) } catch (e) { d.paginas_erro = msg(e) }
  try { await graph('GET', pg, base, { fields: 'access_token' }); d.chave_da_pagina = 'ok' } catch (e) { d.chave_da_pagina_erro = msg(e) }
  try { d.instagram = (await graph('GET', ig, base, { fields: 'id,username' })).username || 'ok' } catch (e) { d.instagram_erro = msg(e) }
  return d
}
export async function igDe(neg: any, token: string) {
  if (neg.meta?.ig_id) return String(neg.meta.ig_id)
  const j = await graph('GET', String(neg.meta?.page_id), token, { fields: 'instagram_business_account' })
  const id = j?.instagram_business_account?.id
  if (!id) throw new Error('a página não tem Instagram profissional ligado (meta.ig_id)')
  const atual = await db.um('negocios', { id: neg.id })
  await db.atualiza('negocios', { id: neg.id }, { meta: { ...(atual?.meta || {}), ig_id: id } })
  return String(id)
}

// ---------- a agenda ----------
// 13/11 (Guto): não tem horário padrão ainda, então testa. Post sem hora marcada alterna 11h e 18h (o oposto do último)
export async function horaDeTeste(negocio_id: string): Promise<'11:00' | '18:00'> {
  const ps = (await db.lista('eventos', { negocio_id, tipo: 'social_post' }, { ordem: 'criado_em', desc: true })).slice(0, 1)
  const q = ps[0]?.detalhe?.quando
  if (!q) return '11:00'
  // o horário fica guardado em UTC: volta pra hora de Brasília antes de comparar
  return horaBR(new Date(q)) < 14 ? '18:00' : '11:00'
}
const legendaDe = (p: any) => [p?.gancho, p?.texto, p?.cta].filter(Boolean).join('\n\n')
// "2026-11-10T18:00" sem fuso é horário de Brasília
export const quandoIso = (q: string) => { const s = String(q || '').trim(); if (!s) return null; const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : (s.length <= 10 ? s + 'T12:00' : s) + '-03:00'); return isNaN(d.getTime()) ? null : d.toISOString() }
const quandoTxt = (iso: string) => { const d = new Date(new Date(iso).getTime() - 3 * 3600e3); return `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')} às ${d.getUTCHours()}h${d.getUTCMinutes() ? String(d.getUTCMinutes()).padStart(2, '0') : ''}` }

export async function posts(negocio_id?: string | null) {
  return db.lista('eventos', negocio_id ? { negocio_id, tipo: 'social_post' } : { tipo: 'social_post' }, { ordem: 'criado_em' })
}
export async function umPost(id: string | number) { return db.um('eventos', { id, tipo: 'social_post' }) }
async function salva(post: any, mudanca: any) {
  const detalhe = { ...post.detalhe, ...mudanca, atualizado_em: new Date().toISOString() }
  await db.atualiza('eventos', { id: post.id }, { detalhe })
  return { ...post, detalhe }
}

export async function criaPost(negocio_id: string, d: { quando: string; tipo: TipoPost; midias: Midia[]; legenda: string; tema?: string; formato?: string; objetivo?: string; redes?: Rede[]; por?: string }) {
  const neg = await db.um('negocios', { id: negocio_id })
  if (!neg) throw new Error('negócio não existe')
  // 08/11: plano único, a social media vale pra todo negócio da Maia ('essencial' antigo também); só a Maia Gestora (só leitura) não tem
  if (neg.plano === 'gestao') throw new Error('social media não faz parte da Maia Gestora (plano gestao)')
  if (!['foto', 'carrossel', 'reels'].includes(d.tipo)) throw new Error('tipo tem que ser foto, carrossel ou reels')
  const quando = quandoIso(d.quando)
  if (!quando) throw new Error('data/hora inválida (ex.: 2026-11-10T18:00)')
  const midias = (d.midias || []).filter(m => m && (m.url || m.caminho)).map(m => ({ ...m, tipo: m.tipo || (/\.(mp4|mov)(\?|$)/i.test(m.url || m.caminho || '') ? 'video' : 'foto') }))
  // 07/11 (segurança): arquivo do armazenamento só da pasta DESTE negócio (nunca a foto de outro cliente no post)
  if (midias.some(m => m.caminho && (!String(m.caminho).startsWith(neg.id + '/') || String(m.caminho).includes('..')))) throw new Error('mídia de fora da pasta deste negócio')
  if (d.tipo === 'foto' && (midias.length !== 1 || midias[0].tipo !== 'foto')) throw new Error('post de foto leva 1 foto')
  if (d.tipo === 'reels' && (midias.length !== 1 || midias[0].tipo !== 'video')) throw new Error('reels leva 1 vídeo')
  if (d.tipo === 'carrossel' && (midias.length < 2 || midias.length > 10)) throw new Error('carrossel leva de 2 a 10 fotos ou vídeos')
  // o Instagram só aceita JPEG na foto
  if (midias.some(m => m.tipo === 'foto' && /\.(png|webp|gif|heic)(\?|$)/i.test(m.url || m.caminho || ''))) throw new Error('foto tem que ser JPEG (o Instagram não aceita PNG/WEBP)')
  // 08/11 (pendência): a legenda fala com o público do negócio: no tom dele ("você" por padrão), sem IA
  const legenda = textoNoTom(neg, String(d.legenda || '').trim())
  if (!legenda) throw new Error('falta a legenda')
  if (legenda.length > 2200) throw new Error('legenda passa de 2.200 caracteres (limite do Instagram)')
  if ((legenda.match(/#[\p{L}\d_]+/gu) || []).length > 30) throw new Error('mais de 30 hashtags (limite do Instagram)')
  const redes = (d.redes?.length ? d.redes : ['instagram', 'facebook']).filter(r => r === 'instagram' || r === 'facebook') as Rede[]
  // 08/12 (lotéricas, regras-conteudo.ts): arte de bolão é só story (não entra no feed); legenda que cita sorteio que já passou
  // entra, mas com o motivo na nota da equipe (e na hora de publicar a trava confere de novo)
  const trava = await travaDoFeed(neg, { legenda, midias })
  if (trava.some(m => /arte de bolão/.test(m))) throw new Error('arte de bolão não vai pro feed (só story)')
  const peca = await db.insere('pecas', {
    negocio_id, tipo: d.tipo === 'reels' ? 'video' : 'post', status: 'revisao_equipe', titulo: `Post ${d.tipo}${d.tema ? ' · ' + d.tema : ''} · ${quandoTxt(quando)}`,
    texto: legenda, arquivo_path: midias[0]?.caminho || null, ...(trava.length ? { nota_equipe: 'Conferir antes de aprovar: ' + trava.join('; ') } : {}),
  })
  const ev = await db.insere('eventos', { negocio_id, tipo: 'social_post', detalhe: {
    peca_id: peca.id, quando, tipo: d.tipo, midias, tema: d.tema || null, formato: d.formato || null, objetivo: d.objetivo || null, redes,
    status: 'rascunho', ig: {}, fb: {}, tentativas: 0, por: d.por || null, simulado: !metaReal(),
  } })
  await avisaEquipe('post pra aprovar', `${neg.nome}: ${d.tipo} pra ${quandoTxt(quando)}${d.tema ? ' (' + d.tema + ')' : ''}${trava.length ? ' · conferir: ' + trava.join('; ') : ''}`, negocio_id)
  return ev
}

// o status da agenda acompanha a peça (a equipe e o dono aprovam a peça, pelo painel ou pelo WhatsApp)
export async function sincroniza(post: any) {
  if (!post || !ABERTOS.slice(0, 4).includes(post.detalhe?.status)) return post
  const p = await db.um('pecas', { id: post.detalhe.peca_id })
  let st = post.detalhe.status
  if (!p || p.status === 'descartada') st = 'descartado'
  else if (p.aprovado_dono_em && p.aprovado_equipe_em && (p.status === 'aprovada' || p.status === 'no_ar')) st = 'agendado'
  else if (p.status === 'com_dono') st = 'aprovado_equipe'
  else st = 'rascunho'   // revisao_equipe, ajuste_*, gerando
  return st === post.detalhe.status ? post : salva(post, { status: st })
}

const prontoPraPublicar = (p: any) => !!p?.aprovado_equipe_em && !!p?.aprovado_dono_em && (p.status === 'aprovada' || p.status === 'no_ar')

// a equipe aprovou: vai pro dono no WhatsApp (a mídia com a legenda), esperando o 👍 (igual ao aprovacao.equipeAprova)
export async function aprovaEquipe(post_id: string | number, por: string) {
  const post = await umPost(post_id)
  if (!post) throw new Error('post não existe')
  const peca = await db.um('pecas', { id: post.detalhe.peca_id })
  if (!peca || peca.status !== 'revisao_equipe') throw new Error('o post não está esperando a equipe (' + (peca?.status || '?') + ')')
  const neg = await db.um('negocios', { id: peca.negocio_id })
  // 10/12 (aprovacao.ts semAprovacao): sem o 👍 do dono, o post aprovado pela equipe já fica agendado
  if (semAprovacao(neg)) {
    const agora = new Date().toISOString()
    await db.atualiza('pecas', { id: peca.id }, { status: 'aprovada', aprovado_equipe_por: por, aprovado_equipe_em: agora, aprovado_dono_em: agora })
    return sincroniza(await umPost(post_id))
  }
  const cv = await conversaDaOperacao(neg)
  const m = post.detalhe.midias[0]
  const link = m.url || (await db.link(m.caminho))
  const extra = post.detalhe.tipo === 'carrossel' ? ` (carrossel com ${post.detalhe.midias.length}, essa é a 1ª)` : ''
  const legenda = `Post pro ${post.detalhe.redes.map((r: string) => r === 'instagram' ? 'Instagram' : 'Facebook').join(' e ')}, dia ${quandoTxt(post.detalhe.quando)}${extra}:\n\n${legendaDe(peca)}`
  const r = m.tipo === 'video' ? await mandaVideo(cv, link!, legenda, 'maia', peca.id) : await mandaImagem(cv, link!, legenda, 'maia', peca.id)
  const agora = new Date().toISOString()
  await db.atualiza('pecas', { id: peca.id }, { status: 'com_dono', aprovado_equipe_por: por, aprovado_equipe_em: agora, enviado_dono_em: agora, wamid_envio: r.wamid || null })
  await mandaTexto(cv, 'Me dá um 👍 nesse post que eu deixo agendado, ou me diz o que mudar.')
  return sincroniza(await umPost(post_id))
}

// o 👍 do dono (no WhatsApp ele vem pelo dono.ts; aqui é pro painel/teste)
export async function aprovaDono(post_id: string | number) {
  const post = await umPost(post_id)
  if (!post) throw new Error('post não existe')
  await donoAprova(post.negocio_id, post.detalhe.peca_id)
  return sincroniza(await umPost(post_id))
}

// 08/11 (pendência): a legenda do post fala com o PÚBLICO do negócio, então vale o tom do negócio (tom.ts), não o "tu"
// gaúcho da Maia com o dono. Negócio em "você" (o padrão): legenda em "você"
export function jeitoDaLegenda(neg: any) {
  const t = tomDoNegocio(neg)
  const pessoa = t.pessoa === 'voce'
    ? 'trata o leitor por "você" (seu, sua, pra você). NUNCA "tu", "teu", "tua", "pra ti" nem "contigo". Imperativo do "você": "Peça", "Chame", "Venha"'
    : 'trata o leitor por "tu" (teu, tua, pra ti), do jeito do Sul. Imperativo: "Pede", "Chama", "Vem"'
  const regiao = t.gaucho ? 'pode ter um toque gaúcho leve, sem forçar' : 'português neutro, sem regionalismo (nada de "ó", "bah", "tri", "guri")'
  // 08/12 (lotéricas): as regras da loja pra conteúdo (contexto.evitar + regras da equipe de criação + as fixas de bolão) entram em
  // todo prompt que escreve legenda (grade da semana, carrossel, ajuste de legenda). Ver regras-conteudo.ts
  return `Tu és a social media do negócio e escreves a legenda do post pro público dele, em português do Brasil. (Estas instruções falam contigo usando "tu"; na legenda vale só o JEITO DE FALAR abaixo.)
JEITO DE FALAR: ${pessoa}; ${regiao}; ${t.estilo === 'formal' ? 'educado e profissional, sem gíria' : 'leve e direto'}. Sem negrito e sem travessão.${regrasDeConteudo(neg)}`
}

// o ajuste pedido (equipe ou dono) num post: a IA reescreve só a legenda e volta pra revisão da equipe. null = não é post da agenda.
export async function refazPost(peca: any, nota: string, quem: 'equipe' | 'dono') {
  const post = (await posts(peca.negocio_id)).find(p => p.detalhe?.peca_id === peca.id)
  if (!post) return null
  const neg = await db.um('negocios', { id: peca.negocio_id })
  const { emJson } = await import('./ia')
  const r = await emJson<{ legenda: string }>(`${jeitoDaLegenda(neg)}\nLegenda de Instagram: começa com uma frase que prende, conteúdo útil, tamanho MÉDIO (de 400 a 900 caracteres), no máximo 5 hashtags, sem inventar preço nem promoção. Post orgânico é posicionamento: NÃO chama pro WhatsApp (se o post é de produto, pode dizer que o link está na bio).`,
    `NEGÓCIO: ${neg?.nome} (${neg?.nicho || ''}, ${neg?.cidade || ''}). O QUE A MAIA SABE: ${JSON.stringify(neg?.contexto || {})}\nTEMA: ${post.detalhe.tema || '-'} · FORMATO: ${post.detalhe.formato || post.detalhe.tipo}\nLEGENDA ATUAL:\n${legendaDe(peca)}\n\nAJUSTE PEDIDO PELA ${quem === 'equipe' ? 'EQUIPE' : 'DONA/DONO'}: ${nota}\nDevolve {"legenda":"..."}`)
  const [nova] = await db.atualiza('pecas', { id: peca.id }, { gancho: null, cta: null, texto: textoNoTom(neg, String(r.legenda || peca.texto)).slice(0, 2200), status: 'revisao_equipe', versao: (peca.versao || 1) + 1, ...(quem === 'equipe' ? { nota_equipe: nota } : { nota_dono: nota }) })
  await salva(post, { status: 'rascunho' })
  return nova
}

// ---------- publicar ----------
async function linkPublico(m: Midia) {
  const u = m.url || (await db.link(m.caminho, 3 * 86400))
  if (metaReal() && !/^https:\/\//.test(u || '')) throw new Error('a mídia precisa de um link público https (' + (m.caminho || m.url) + ')')
  return u!
}

// espera o container ficar pronto (FINISHED). Devolve o status do último olhar.
async function aguarda(id: string, token: string, vezes = 12) {
  for (let i = 0; i < vezes; i++) {
    const j = await graph('GET', id, token, { fields: 'status_code,status' })
    if (j.status_code !== 'IN_PROGRESS') return { status: String(j.status_code), detalhe: j.status }
    if (i < vezes - 1) await espera(ESPERA_MS())
  }
  return { status: 'IN_PROGRESS' }
}

// Instagram. Se o vídeo ainda está processando, guarda os containers e a próxima rodada continua dali.
async function publicaInstagram(neg: any, post: any, legenda: string): Promise<{ ig: any; pronto: boolean }> {
  const ig = { ...(post.detalhe.ig || {}) }
  if (ig.media_id) return { ig, pronto: true }
  if (!metaReal()) return { ig: { media_id: sim('ig_media'), container: sim('ig_container'), simulado: true }, pronto: true }
  const token = await tokenPagina(neg)
  const igId = await igDe(neg, token)
  const { tipo, midias } = post.detalhe
  if (!ig.container) {
    if (tipo === 'carrossel') {
      if (!ig.filhos?.length) {
        ig.filhos = []
        for (const m of midias) {
          const u = await linkPublico(m)
          const c = await graph('POST', `${igId}/media`, token, m.tipo === 'video' ? { media_type: 'VIDEO', video_url: u, is_carousel_item: 'true' } : { image_url: u, is_carousel_item: 'true' })
          ig.filhos.push(c.id)
        }
      }
      for (const f of ig.filhos) {
        const s = await aguarda(f, token)
        if (s.status === 'IN_PROGRESS') return { ig, pronto: false }
        if (s.status !== 'FINISHED') throw Object.assign(new Error(`Instagram recusou um item do carrossel (${s.status}${s.detalhe ? ': ' + s.detalhe : ''})`), { ig: { ...ig, filhos: [] } })
      }
      ig.container = (await graph('POST', `${igId}/media`, token, { media_type: 'CAROUSEL', children: ig.filhos.join(','), caption: legenda })).id
    } else if (tipo === 'reels') {
      ig.container = (await graph('POST', `${igId}/media`, token, { media_type: 'REELS', video_url: await linkPublico(midias[0]), caption: legenda, share_to_feed: 'true' })).id
    } else {
      ig.container = (await graph('POST', `${igId}/media`, token, { image_url: await linkPublico(midias[0]), caption: legenda })).id
    }
    ig.criado_em = new Date().toISOString()
  }
  const s = await aguarda(ig.container, token)
  if (s.status === 'IN_PROGRESS') return { ig, pronto: false }
  // venceu (24 h) ou deu erro: limpa pra criar de novo na próxima tentativa
  if (s.status !== 'FINISHED' && s.status !== 'PUBLISHED') throw Object.assign(new Error(`Instagram não processou a mídia (${s.status}${s.detalhe ? ': ' + s.detalhe : ''})`), { ig: { ...ig, container: null, filhos: [] } })
  // o limite de posts por 24 h
  const lim = await graph('GET', `${igId}/content_publishing_limit`, token, { fields: 'quota_usage,config' }).catch(() => null)
  const uso = lim?.data?.[0]
  if (uso && uso.config?.quota_total && uso.quota_usage >= uso.config.quota_total) throw Object.assign(new Error(`limite de posts do Instagram nas últimas 24 h (${uso.quota_usage}/${uso.config.quota_total})`), { ig, limite: true })
  ig.media_id = (await graph('POST', `${igId}/media_publish`, token, { creation_id: ig.container })).id
  const pl = await graph('GET', ig.media_id, token, { fields: 'permalink' }).catch(() => null)
  ig.permalink = pl?.permalink || null
  return { ig, pronto: true }
}

// 28/11 (stories.ts): um story de imagem no Instagram do negócio (link público https). Devolve o id da mídia publicada.
export async function publicaStoryIG(neg: any, url: string) {
  if (!metaReal()) return sim('ig_story')
  const token = await tokenPagina(neg)
  const igId = await igDe(neg, token)
  const c = await graph('POST', `${igId}/media`, token, { media_type: 'STORIES', image_url: url })
  const s = await aguarda(c.id, token)
  if (s.status !== 'FINISHED' && s.status !== 'PUBLISHED') throw new Error(`Instagram não processou o story (${s.status}${s.detalhe ? ': ' + s.detalhe : ''})`)
  return String((await graph('POST', `${igId}/media_publish`, token, { creation_id: c.id })).id)
}

// 17/12 (Resolve, Vitor: "quando eu postava no Insta já ia pro Face"): story postado pela API não vai sozinho pro Facebook.
// O story da página: a foto sobe sem publicar e vira story (photo_stories). Liga com meta.stories.facebook = true
export async function publicaStoryFB(neg: any, url: string) {
  if (!metaReal()) return sim('fb_story')
  const token = await tokenPagina(neg)
  const pagina = String(neg?.meta?.page_id || '')
  const f = await graph('POST', `${pagina}/photos`, token, { url, published: 'false' })
  const s = await graph('POST', `${pagina}/photo_stories`, token, { photo_id: f.id })
  return String(s.post_id || s.id || f.id)
}

// 01/01 (Guto, Resolve: "elimina os stories que não se aplicam mais pelas datas"): apaga UM story que a Maia postou (lote + título).
// Só apaga id que está gravado no lote desse negócio. Cada rede responde por si: erro numa não esconde a outra
export async function apagaStory(negocio_id: string, lote_id: string | number, titulo: string, por: string) {
  const neg = await db.um('negocios', { id: negocio_id }), ev = await db.um('eventos', { id: lote_id, tipo: 'story_lote' })
  if (!neg || !ev || ev.negocio_id !== neg.id) throw new Error('lote de stories não existe')
  const im = (ev.detalhe?.imgs || []).find((i: any) => i.titulo === titulo)
  if (!im) throw new Error('story não está nesse lote')
  if (!metaReal()) return { simulado: true }
  const token = await tokenPagina(neg), r: any = {}
  for (const [rede, mid] of [['instagram', im.ig_id], ['facebook', im.fb_id]] as const) {
    if (!/^[\d_]+$/.test(String(mid || ''))) { r[rede] = 'sem id'; continue }
    try {
      const x = await fetch(`${GRAPH}/${mid}`, { method: 'DELETE', headers: { Authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(30000) })
      const j: any = await x.json().catch(() => ({}))
      r[rede] = x.ok && !j.error ? 'apagado' : 'erro: ' + String(j?.error?.message || x.status).slice(0, 250)
    } catch (e: any) { r[rede] = 'erro: ' + String(e?.message || e).slice(0, 250) }
  }
  await db.evento('story_apagado', neg.id, { lote: ev.id, titulo, ...r, por })
  return r
}

// Facebook (página)
async function publicaFacebook(neg: any, post: any, legenda: string) {
  const fb = { ...(post.detalhe.fb || {}) }
  if (fb.post_id || fb.video_id) return fb
  if (!metaReal()) return { post_id: sim('fb_post'), simulado: true }
  const token = await tokenPagina(neg)
  const pagina = String(neg.meta.page_id)
  const { tipo, midias } = post.detalhe
  if (tipo === 'reels') {
    const v = await graph('POST', `${pagina}/videos`, token, { file_url: await linkPublico(midias[0]), description: legenda })
    return { video_id: v.id, post_id: v.post_id || null }
  }
  if (tipo === 'carrossel') {
    // no Facebook o carrossel é um post com várias fotos (as fotos sobem sem publicar e entram juntas). Vídeo no meio fica de fora.
    const ids: string[] = []
    for (const m of midias.filter((x: Midia) => x.tipo !== 'video')) ids.push((await graph('POST', `${pagina}/photos`, token, { url: await linkPublico(m), published: 'false' })).id)
    const p = await graph('POST', `${pagina}/feed`, token, { message: legenda, attached_media: ids.map(id => ({ media_fbid: id })) })
    return { post_id: p.id, fotos: ids }
  }
  const f = await graph('POST', `${pagina}/photos`, token, { url: await linkPublico(midias[0]), message: legenda })
  return { photo_id: f.id, post_id: f.post_id || f.id }
}

export async function publica(post_id: string | number, opc: { forcar?: boolean; por?: string } = {}) {
  let post = await sincroniza(await umPost(post_id))
  if (!post) throw new Error('post não existe')
  const peca = await db.um('pecas', { id: post.detalhe.peca_id })
  if (!prontoPraPublicar(peca)) throw new Error('o post não tem os dois 👍 (equipe e dono)')
  const st = post.detalhe.status
  if (st === 'publicado' || st === 'descartado') return post
  // trava contra publicar duas vezes (a rotina e o botão ao mesmo tempo)
  if (st === 'publicando' && Date.now() - Date.parse(post.detalhe.atualizado_em || 0) < 10 * 60e3) return post
  if (st === 'erro' && !opc.forcar) return post
  if (!opc.forcar && post.detalhe.quando > new Date().toISOString()) throw new Error('ainda não é a hora desse post (' + quandoTxt(post.detalhe.quando) + ')')
  const neg = await db.um('negocios', { id: post.negocio_id })
  // 08/12 (lotéricas, regras-conteudo.ts): a trava do feed na hora de sair. Arte de bolão (é só story) ou legenda com sorteio que
  // já passou (data vencida, ou "sorteio hoje" escrito noutro dia) não publica: volta pra revisão da equipe com o motivo
  // (só antes de sair em alguma rede: com metade já no ar, a outra metade termina)
  if (!post.detalhe.ig?.media_id && !post.detalhe.fb?.post_id && !post.detalhe.fb?.video_id) {
    const trava = await travaDoFeed(neg, { legenda: legendaDe(peca), midias: post.detalhe.midias || [], criadoEm: peca?.criado_em || null }).catch(() => [] as string[])
    if (trava.length) {
      await db.atualiza('pecas', { id: peca!.id }, { status: 'revisao_equipe', nota_equipe: 'Segurei a publicação: ' + trava.join('; ') })
      post = await salva(post, { status: 'rascunho', bloqueado: { motivos: trava, em: new Date().toISOString() } })
      await db.evento('social_bloqueado', post.negocio_id, { post: post.id, peca_id: peca!.id, motivos: trava })
      await avisaEquipe('post segurado', `${neg?.nome}: o post de ${quandoTxt(post.detalhe.quando)} não saiu: ${trava.join('; ')}. Voltou pra revisão da equipe.`, post.negocio_id, true)
      return post
    }
  }
  post = await salva(post, { status: 'publicando', tentativas: (post.detalhe.tentativas || 0) + 1 })
  const legenda = legendaDe(peca)
  let ig = post.detalhe.ig || {}, fb = post.detalhe.fb || {}, falta = false, limite = ''
  const erros: string[] = []
  if (post.detalhe.redes.includes('instagram')) {
    try { const r = await publicaInstagram(neg, post, legenda); ig = r.ig; falta = !r.pronto } catch (e: any) { if (e.ig) ig = e.ig; if (e.limite) { falta = true; limite = e.message } else erros.push('Instagram: ' + e.message) }
  }
  if (post.detalhe.redes.includes('facebook')) {
    try { fb = await publicaFacebook(neg, post, legenda) } catch (e: any) { erros.push('Facebook: ' + e.message) }
  }
  // bateu no limite de 24 h do Instagram: não é erro, fica processando e a próxima rodada tenta de novo
  if (limite && !erros.length) return salva(post, { status: 'processando', ig, fb, erro: limite })
  if (erros.length) {
    const diagnostico = await diagnosticoChave(neg).catch((e: any) => ({ erro: String(e?.message || e).slice(0, 200) }))
    post = await salva(post, { status: 'erro', ig, fb, erro: erros.join(' · '), diagnostico })
    await avisaEquipe('post não saiu', `${neg?.nome}: ${erros.join(' · ').slice(0, 180)}`, post.negocio_id, true)
    return post
  }
  if (falta) return salva(post, { status: 'processando', ig, fb, erro: null })
  post = await salva(post, { status: 'publicado', ig, fb, erro: null, publicado_em: new Date().toISOString(), publicado_por: opc.por || 'rotina' })
  await db.atualiza('pecas', { id: peca!.id }, { status: 'no_ar' })
  await db.evento('social_publicado', post.negocio_id, { post: post.id, ig: ig.media_id || null, fb: fb.post_id || null, simulado: !metaReal() })
  return post
}

// a rotina: publica o que venceu (agendado e com a hora passada) e continua o que estava processando
export async function publicaVencidos() {
  const agora = new Date().toISOString(), feitos: any[] = []
  for (let p of await posts()) {
    if (!ABERTOS.includes(p.detalhe?.status)) continue
    p = await sincroniza(p)
    if (!['agendado', 'processando', 'publicando'].includes(p.detalhe.status) || p.detalhe.quando > agora) continue
    // 03/12 (vitrine.ts): post do negócio de demonstração nunca vai pras redes
    if (await import('./vitrine').then(v => v.vitrinePorId(p.negocio_id)).catch(() => false)) continue
    try { const r = await publica(p.id); feitos.push({ post: p.id, status: r.detalhe.status, erro: r.detalhe.erro || undefined }) } catch (e: any) { feitos.push({ post: p.id, erro: e.message }) }
  }
  return feitos
}

// ---------- resultados ----------
const METRICAS_IG: Record<string, string[]> = {
  foto: ['views', 'reach', 'likes', 'comments', 'saved', 'shares', 'total_interactions', 'follows', 'profile_visits'],
  carrossel: ['views', 'reach', 'likes', 'comments', 'saved', 'shares', 'total_interactions', 'follows', 'profile_visits'],
  reels: ['views', 'reach', 'likes', 'comments', 'saved', 'shares', 'total_interactions', 'ig_reels_avg_watch_time'],
}
const METRICAS_FB = ['post_media_view', 'post_total_media_view_unique', 'post_reactions_by_type_total', 'post_clicks']
const valorDe = (m: any) => { const v = m?.total_value?.value ?? m?.values?.[0]?.value; return typeof v === 'object' && v ? Object.values(v).reduce((s: number, x: any) => s + (Number(x) || 0), 0) : Number(v ?? 0) }
// pede todas juntas; se a Meta recusar uma (métrica que não vale pra aquele post), pede uma por uma e fica com as que vierem
async function insights(id: string, token: string, metricas: string[], extra: Record<string, string> = {}) {
  const pede = async (ms: string[]) => { const j = await graph('GET', `${id}/insights`, token, { metric: ms.join(','), ...extra }); const o: Record<string, number> = {}; for (const m of j.data || []) o[m.name] = valorDe(m); return o }
  try { return await pede(metricas) } catch {
    const o: Record<string, number> = {}
    for (const m of metricas) { try { Object.assign(o, await pede([m])) } catch { /* essa não vale pra esse post */ } }
    return o
  }
}
const simulaMetricas = (tipo: string) => { const n = (a: number) => Math.round(a * (0.5 + Math.random())); const reach = n(tipo === 'reels' ? 900 : 400); return { views: n(reach * 1.6), reach, likes: n(reach * 0.06), comments: n(reach * 0.01), saved: n(reach * 0.015), shares: n(reach * 0.01), total_interactions: n(reach * 0.09), ...(tipo === 'reels' ? {} : { follows: n(3) }) } }

// 24/11 (post apagado direto no Instagram pelo Nando): a leitura dos números falhava calada e o post seguia "publicado" no
// painel, "sem números". Agora a Maia pergunta à Meta se o post ainda existe. 'sumiu' só com o erro de objeto inexistente
// (100/33); qualquer outro erro (rede, limite) é 'erro' e não marca nada.
async function abreNaMeta(id: string, token: string): Promise<'ok' | 'sumiu' | 'erro'> {
  const u = new URL(`${GRAPH}/${id}`); u.searchParams.set('fields', 'id')
  const r = await fetch(u, { headers: { Authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(30000) }).catch(() => null)
  if (!r) return 'erro'
  const j: any = await r.json().catch(() => ({}))
  if (r.ok && j?.id) return 'ok'
  const e = j?.error || {}
  return e.code === 100 && (e.error_subcode === 33 || /does not exist/i.test(String(e.message || ''))) ? 'sumiu' : 'erro'
}
// o post sumiu da rede SÓ se a conta (Instagram ou página) ainda abre com a mesma chave: senão é chave/permissão, não post apagado
async function confereApagados(post: any, neg: any) {
  const d = post.detalhe || {}
  if (!metaReal() || d.ig?.simulado || d.fb?.simulado) return post
  const token = await tokenPagina(neg).catch(() => '')
  if (!token) return post
  const agora = new Date().toISOString(), mud: any = {}
  if (d.ig?.media_id && !d.ig.apagado_em && neg.meta?.ig_id && (await abreNaMeta(d.ig.media_id, token)) === 'sumiu' && (await abreNaMeta(neg.meta.ig_id, token)) === 'ok') mud.ig = { ...d.ig, apagado_em: agora }
  const fbId = d.fb?.post_id || d.fb?.video_id
  if (fbId && !d.fb.apagado_em && neg.meta?.page_id && (await abreNaMeta(fbId, token)) === 'sumiu' && (await abreNaMeta(neg.meta.page_id, token)) === 'ok') mud.fb = { ...d.fb, apagado_em: agora }
  if (!mud.ig && !mud.fb) return post
  const ig = mud.ig || d.ig, fb = mud.fb || d.fb
  const vivas = [ig?.media_id && !ig.apagado_em, fbId && !fb?.apagado_em].filter(Boolean).length
  post = await salva(post, { ...mud, ...(vivas ? {} : { status: 'apagado', apagado_em: agora }) })
  const onde = [mud.ig ? 'Instagram' : '', mud.fb ? 'Facebook' : ''].filter(Boolean).join(' e ')
  await db.evento('social_apagado', post.negocio_id, { post: post.id, peca_id: d.peca_id, onde, todo: !vivas })
  await avisaEquipe('post apagado na rede', `${neg.nome}: o post de ${quandoTxt(d.publicado_em || d.quando)} foi apagado direto no ${onde}${vivas ? ' (segue no ar na outra rede)' : ''}. Saiu da conta dos resultados.`, post.negocio_id)
  return post
}

export async function leResultados(opc: { negocio_id?: string | null } = {}) {
  const desde = new Date(Date.now() - 30 * 86400e3).toISOString(), dia = isoBR(new Date()), feitos: any[] = []
  for (const post of await posts(opc.negocio_id)) {
    const d = post.detalhe || {}
    if (d.status !== 'publicado' || !d.publicado_em || d.publicado_em < desde) continue
    const neg = await db.um('negocios', { id: post.negocio_id })
    if (neg?.contexto?.demo?.vitrine) continue   // 03/12 (vitrine.ts): os resultados da demonstração já vêm simulados (não lê a Meta)
    // 24/11: apagado direto na rede? sai da leitura (e, se sumiu das duas, vira 'apagado')
    const conf = await confereApagados(post, neg).catch(() => post)
    if (conf.detalhe?.status === 'apagado') { feitos.push({ post: post.id, apagado: true }); continue }
    const dd = conf.detalhe || d
    const r: any = { dia }
    try {
      if (dd.ig?.media_id && !dd.ig.apagado_em) r.ig = !metaReal() || d.ig.simulado ? simulaMetricas(d.tipo) : await insights(d.ig.media_id, await tokenPagina(neg), METRICAS_IG[d.tipo] || METRICAS_IG.foto)
      if ((d.fb?.post_id || d.fb?.video_id) && !dd.fb?.apagado_em) {
        if (!metaReal() || d.fb.simulado) r.fb = { post_media_view: Math.round(Math.random() * 500), post_total_media_view_unique: Math.round(Math.random() * 300), post_reactions_by_type_total: Math.round(Math.random() * 20) }
        else {
          const token = await tokenPagina(neg)
          let pid = d.fb.post_id
          if (!pid && d.fb.video_id) { pid = (await graph('GET', d.fb.video_id, token, { fields: 'post_id' }).catch(() => null))?.post_id || null; if (pid) await salva(conf, { fb: { ...dd.fb, post_id: pid } }) }
          if (pid) {
            r.fb = await insights(pid, token, METRICAS_FB, { period: 'lifetime' })
            const c = await graph('GET', pid, token, { fields: 'shares,comments.summary(true).limit(0),reactions.summary(true).limit(0)' }).catch(() => null)
            if (c) Object.assign(r.fb, { comentarios: c.comments?.summary?.total_count ?? 0, reacoes: c.reactions?.summary?.total_count ?? 0, compartilhamentos: c.shares?.count ?? 0 })
          }
        }
      }
    } catch (e: any) { r.erro = String(e.message).slice(0, 200) }
    // um retrato por post por dia (rodou de novo no mesmo dia: atualiza)
    const ja = (await db.lista('eventos', { negocio_id: post.negocio_id, tipo: 'social_resultado' })).find(e => e.detalhe?.post === post.id && e.detalhe?.dia === dia)
    const det = { post: post.id, peca_id: d.peca_id, ...r }
    if (ja) await db.atualiza('eventos', { id: ja.id }, { detalhe: det }); else await db.insere('eventos', { negocio_id: post.negocio_id, tipo: 'social_resultado', detalhe: det })
    if (!r.erro) await salva(conf, { resultado: r })   // 24/11: conf (com a marca de apagado), não o post antigo
    feitos.push({ post: post.id, ig: !!r.ig, fb: !!r.fb, erro: r.erro })
  }
  return feitos
}

// ---------- análise do mês ----------
const faixa = (iso: string) => { const h = horaBR(new Date(iso)); return h < 12 ? 'manhã (até 12h)' : h < 18 ? 'tarde (12h-18h)' : 'noite (18h+)' }
const mesAnterior = (d = new Date()) => { const [a, m] = isoBR(d).split('-').map(Number); return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, '0')}` }

export function agrega(lista: any[]) {
  const grupos: Record<string, Record<string, any>> = { tema: {}, formato: {}, tipo: {}, horario: {} }
  for (const p of lista) {
    const ig = p.detalhe.resultado?.ig || {}, fb = p.detalhe.resultado?.fb || {}
    const alc = (ig.reach || 0) + (fb.post_total_media_view_unique || 0)
    const inter = (ig.total_interactions || 0) + (fb.reacoes || fb.post_reactions_by_type_total || 0) + (fb.comentarios || 0) + (fb.compartilhamentos || 0)
    const chaves: Record<string, string> = { tema: p.detalhe.tema || 'sem tema', formato: p.detalhe.formato || p.detalhe.tipo, tipo: p.detalhe.tipo, horario: faixa(p.detalhe.publicado_em || p.detalhe.quando) }
    for (const [g, k] of Object.entries(chaves)) {
      const o = (grupos[g][k] ||= { posts: 0, alcance: 0, interacoes: 0, salvos: 0, compartilhamentos: 0, seguidores: 0, views: 0 })
      o.posts++; o.alcance += alc; o.interacoes += inter; o.salvos += ig.saved || 0; o.compartilhamentos += (ig.shares || 0) + (fb.compartilhamentos || 0); o.seguidores += ig.follows || 0; o.views += (ig.views || 0) + (fb.post_media_view || 0)
    }
  }
  for (const g of Object.values(grupos)) for (const o of Object.values(g)) { o.alcance_medio = Math.round(o.alcance / o.posts); o.taxa_interacao = o.alcance ? Math.round(o.interacoes / o.alcance * 1000) / 10 : null }
  return grupos
}

const jsonDe = (t: string) => { const a = t.indexOf('{'), b = t.lastIndexOf('}'); return JSON.parse(t.slice(a, b + 1)) }

export async function analiseDoMes(negocio_id: string, opc: { mes?: string; forcar?: boolean } = {}) {
  const mes = opc.mes || mesAnterior()
  const neg = await db.um('negocios', { id: negocio_id })
  if (!neg) throw new Error('negócio não existe')
  const ja = (await db.lista('eventos', { negocio_id, tipo: 'social_analise' })).find(e => e.detalhe?.mes === mes)
  if (ja && !opc.forcar) return { pulou: 'já feita', peca_id: ja.detalhe.peca_id }
  const doMes = (await posts(negocio_id)).filter(p => p.detalhe?.status === 'publicado' && isoBR(new Date(p.detalhe.publicado_em)).slice(0, 7) === mes)
  if (!doMes.length) return { pulou: 'nenhum post publicado em ' + mes }
  const ag = agrega(doMes)
  const lista = doMes.map(p => ({ dia: isoBR(new Date(p.detalhe.publicado_em)), hora: horaBR(new Date(p.detalhe.publicado_em)), tipo: p.detalhe.tipo, tema: p.detalhe.tema, formato: p.detalhe.formato, objetivo: p.detalhe.objetivo, ig: p.detalhe.resultado?.ig || null, fb: p.detalhe.resultado?.fb || null }))
  const r = await comFerramentas(`${JEITO}\nAgora tu és a analista de social media do negócio. Lê os números dos posts do mês e escreve pro dono, no WhatsApp, curto e direto. Só usa os números que vieram; não inventa nenhum.`,
    `NEGÓCIO: ${neg.nome} (${neg.nicho || ''}, ${neg.cidade || ''}). O QUE A MAIA SABE: ${JSON.stringify(neg.contexto || {})}
MÊS: ${mes} · ${doMes.length} posts publicados
POR TEMA, FORMATO, TIPO E HORÁRIO (somas e médias): ${JSON.stringify(ag)}
CADA POST: ${JSON.stringify(lista).slice(0, 12000)}

Compara por tema, formato e horário (alcance médio, taxa de interação, salvos e compartilhamentos valem mais que curtida). Com poucos posts num grupo, fala que é sinal, não certeza.
HORÁRIO: ainda não tem padrão (13/11). Enquanto um horário não mostrar vantagem clara, o plano ALTERNA 11h e 18h, pra testar; quando um ganhar, ele fica e testa um terceiro.
Devolve SÓ o JSON: {"resumo":"2 a 3 frases","repetir":["..."],"testar":["..."],"parar":["..."],"plano":[{"semana":1,"dia":"terça","horario":"18h","tipo":"foto|carrossel|reels","tema":"...","formato":"...","ideia":"uma frase"}]}
No máximo 3 itens em repetir, testar e parar. Plano do mês seguinte com 8 a 12 posts.`, [], 1,
    { modelo: process.env.MAIA_MODELO_ANALISE || 'claude-sonnet-5-5', uso: { tipo: 'social_analise', negocio_id } })
  let a: any
  try { a = jsonDe(r.texto) } catch { throw new Error('a IA não devolveu a análise no formato certo') }
  const l = (t: string, xs: string[]) => (xs?.length ? `${t}: ${xs.join('; ')}.` : '')
  const plano = (a.plano || []).map((p: any) => `· semana ${p.semana}, ${p.dia} ${p.horario}: ${p.tipo} sobre ${p.tema} (${p.ideia})`).join('\n')
  const texto = [a.resumo, l('Repetir', a.repetir), l('Testar', a.testar), l('Parar', a.parar), plano ? `Rascunho do plano do mês que vem:\n${plano}` : ''].filter(Boolean).join('\n\n')
  const peca = await db.insere('pecas', { negocio_id, tipo: 'relatorio', status: 'revisao_equipe', titulo: `Social media ${mes}`, texto })
  await db.evento('social_analise', negocio_id, { mes, peca_id: peca.id, posts: doMes.length, agregados: ag, analise: a })
  await avisaEquipe('análise de social pra aprovar', `${neg.nome}: ${mes}`, negocio_id)
  return { peca_id: peca.id, texto }
}

// ---------- o link do perfil ----------
const sem = (s: string) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
export const TEXTO_LINK: Record<Rede, string> = { instagram: 'Vim pelo Instagram', facebook: 'Vim pelo Facebook' }
// a 1ª mensagem com o texto pronto do link marca a origem do lead
export function origemDoTexto(texto: string): 'instagram' | 'facebook' | null {
  const t = sem(texto)
  if (/\bvim (pelo|do|pelo perfil do) (insta|instagram)\b/.test(t)) return 'instagram'
  if (/\bvim (pelo|do|pela pagina do) (face|facebook)\b/.test(t)) return 'facebook'
  return null
}
export async function linkDoPerfil(negocio_id: string, rede: Rede = 'instagram') {
  const neg = await db.um('negocios', { id: negocio_id })
  if (!neg) throw new Error('negócio não existe')
  let numero = String(neg.meta?.wa?.numero || neg.contexto?.whatsapp || '').replace(/\D/g, '')
  if (!numero && metaReal() && neg.wa_phone_id && tokenWa(neg)) {
    const j = await graph('GET', String(neg.wa_phone_id), tokenWa(neg), { fields: 'display_phone_number' }).catch(() => null)
    numero = String(j?.display_phone_number || '').replace(/\D/g, '')
    if (numero) await db.atualiza('negocios', { id: neg.id }, { meta: { ...(neg.meta || {}), wa: { ...(neg.meta?.wa || {}), numero } } })
  }
  if (!numero) throw new Error('falta o número do WhatsApp do negócio (conecta o WhatsApp ou preenche meta.wa.numero)')
  return { link: `https://wa.me/${numero}?text=${encodeURIComponent(TEXTO_LINK[rede])}`, texto: TEXTO_LINK[rede], numero }
}

// ---------- a rotina (de hora em hora; só com MAIA_SOCIAL_LIGADO=1) ----------
export async function rotinaSocial(opc: { forcar?: boolean; grade?: boolean } = {}) {
  if (!socialLigado()) return { pulou: 'MAIA_SOCIAL_LIGADO desligado' }
  const r: any = {}
  try { r.publicados = await publicaVencidos() } catch (e: any) { r.publicar_erro = e.message }
  const h = horaBR()
  try { if (h === 7 || opc.forcar) r.resultados = await leResultados() } catch (e: any) { r.resultados_erro = e.message }
  // 23/11: toda quinta às 10h a Maia monta a semana seguinte de quem tem página + Instagram (grade-social.ts)
  try { if ((new Date(Date.now() - 3 * 3600e3).getUTCDay() === 4 && h === 10) || opc.grade) { const { gradesDaSemana } = await import('./grade-social'); r.grades = await gradesDaSemana() } } catch (e: any) { r.grades_erro = e.message }
  try {
    if ((isoBR(new Date()).slice(8, 10) === '01' && h === 9) || opc.forcar) {
      r.analises = []
      const negs = new Set((await posts()).filter(p => p.detalhe?.status === 'publicado').map(p => p.negocio_id))
      for (const id of negs) { if (await import('./vitrine').then(v => v.vitrinePorId(id)).catch(() => false)) continue; try { r.analises.push({ negocio: id, ...(await analiseDoMes(id)) }) } catch (e: any) { r.analises.push({ negocio: id, erro: e.message }) } }
    }
  } catch (e: any) { r.analises_erro = e.message }
  return r
}

// o que o painel mostra
export async function agenda(negocio_id: string) {
  const lista = await Promise.all((await posts(negocio_id)).map(p => sincroniza(p)))
  const pecas = await db.lista('pecas', { negocio_id })
  // 14/11 (aba Social): o link de cada mídia pra prévia (o carrossel da oficina ainda sem slides usa a 1ª foto da peça)
  const linkDe = async (m: Midia) => m.url || (m.caminho ? await db.link(m.caminho).catch(() => null) : null)
  return Promise.all(lista.map(async p => {
    const pc = pecas.find(x => x.id === p.detalhe.peca_id)
    const links = (await Promise.all((p.detalhe.midias || []).map(linkDe))).filter(Boolean)
    if (!links.length && pc?.arquivo_path) { const l = await db.link(pc.arquivo_path).catch(() => null); if (l) links.push(l) }
    return { id: p.id, ...p.detalhe, legenda: legendaDe(pc), peca_status: pc?.status || null, nota_equipe: pc?.nota_equipe || null, nota_dono: pc?.nota_dono || null, links }
  }))
}
export async function resultados(negocio_id: string) {
  return (await db.lista('eventos', { negocio_id, tipo: 'social_resultado' }, { ordem: 'criado_em', desc: true })).map(e => ({ id: e.id, em: e.criado_em, ...e.detalhe }))
}
export async function analises(negocio_id: string) {
  const evs = await db.lista('eventos', { negocio_id, tipo: 'social_analise' }, { ordem: 'criado_em', desc: true })
  return Promise.all(evs.map(async e => ({ id: e.id, mes: e.detalhe.mes, posts: e.detalhe.posts, analise: e.detalhe.analise, peca: await db.um('pecas', { id: e.detalhe.peca_id }) })))
}

// ---------- a ligação (14/11, aba Social do painel da equipe) ----------
// o que falta pra postar, em linguagem simples. Nunca devolve a chave: só se está guardada.
export async function ligacao(negocio_id: string) {
  const neg = await db.um('negocios', { id: negocio_id })
  if (!neg) throw new Error('negócio não existe')
  const m = neg.meta || {}
  const chave_guardada = !!m.social_token
  const chave_reserva = !!(process.env.MAIA_SOCIAL_TOKEN || process.env.MAIA_ADS_TOKEN || process.env.FB_ADS_TOKEN)
  const faltas: string[] = []
  if (neg.plano === 'gestao') faltas.push('a Maia Gestora (só leitura) não tem social media')
  if (!m.page_id) faltas.push('falta a página do negócio (o ID da página do Facebook)')
  if (!chave_guardada && !chave_reserva) faltas.push('falta a chave do social (cola a chave da página aqui embaixo)')
  if (!m.ig_id) faltas.push(m.page_id ? 'falta achar o Instagram profissional ligado à página' : 'falta o Instagram (ele sai da página, depois que ela estiver aqui)')
  if (!socialLigado()) faltas.push('a social está desligada no servidor (MAIA_SOCIAL_LIGADO): nada sai sozinho no horário')
  if (!metaReal()) faltas.push('modo simulado (sem MAIA_META_REAL): os posts não saem de verdade')
  let link: string | null = null
  try { link = (await linkDoPerfil(negocio_id, 'instagram')).link } catch { /* sem número do WhatsApp ainda */ }
  return {
    page_id: m.page_id || null, ig_id: m.ig_id || null, chave_guardada, chave_reserva,
    cifrada: !!process.env.MAIA_CRIPTO_CHAVE, social_ligado: socialLigado(), meta_real: metaReal(),
    gestora: neg.plano === 'gestao', pronto: !faltas.length, faltas, link_perfil: link,
  }
}

// salva a página, o Instagram e/ou a chave do social (a chave vai cifrada e nunca volta pro painel)
export async function salvaLigacao(negocio_id: string, d: { page_id?: string | null; ig_id?: string | null; social_token?: string | null; apagar_chave?: boolean }, por: string) {
  const neg = await db.um('negocios', { id: negocio_id })
  if (!neg) throw new Error('negócio não existe')
  const meta: any = { ...(neg.meta || {}) }
  const so = (v: any) => String(v ?? '').trim()
  if (d.page_id !== undefined) {
    const p = so(d.page_id)
    if (p && !/^\d{5,25}$/.test(p)) throw new Error('o ID da página tem só números (ex.: 102938475610293)')
    // trocou a página: o Instagram achado era da página antiga
    if (p !== String(meta.page_id || '')) { if (meta.page_id) chavesPagina.delete(String(meta.page_id)); delete meta.ig_id }
    if (p) meta.page_id = p; else delete meta.page_id
  }
  if (d.ig_id !== undefined) {
    const i = so(d.ig_id)
    if (i && !/^\d{5,25}$/.test(i)) throw new Error('o ID do Instagram tem só números')
    if (i) meta.ig_id = i; else delete meta.ig_id
  }
  const nova = so(d.social_token)
  if (d.apagar_chave) delete meta.social_token
  else if (nova && nova !== '(guardada)') {
    if (/\s/.test(nova) || nova.length < 20) throw new Error('essa chave não parece certa (cola a chave inteira, sem espaço)')
    meta.social_token = cifra(nova)
  }
  if (meta.page_id) chavesPagina.delete(String(meta.page_id))
  await db.atualiza('negocios', { id: neg.id }, { meta })
  await db.evento('social_ligacao', neg.id, { por, page_id: meta.page_id || null, ig_id: meta.ig_id || null, chave: d.apagar_chave ? 'apagada' : nova && nova !== '(guardada)' ? 'nova' : 'igual' })
  return ligacao(neg.id)
}

// acha o Instagram profissional pela página (o mesmo caminho da publicação). Sem MAIA_META_REAL não procura na Meta.
export async function achaInstagram(negocio_id: string) {
  const neg = await db.um('negocios', { id: negocio_id })
  if (!neg) throw new Error('negócio não existe')
  if (!neg.meta?.page_id) throw new Error('falta a página do negócio: preenche o ID da página primeiro')
  if (!metaReal()) return { simulado: true, ig_id: neg.meta?.ig_id || null, aviso: 'modo simulado: sem MAIA_META_REAL a Maia não procura na Meta' }
  chavesPagina.delete(String(neg.meta.page_id))
  const token = await tokenPagina(neg)
  return { ig_id: await igDe({ ...neg, meta: { ...neg.meta, ig_id: null } }, token) }
}

// a equipe corrige a legenda na mão (só antes de aprovar: depois disso o dono já viu)
export async function editaLegenda(post_id: string | number, texto: string, por: string) {
  const post = await umPost(post_id)
  if (!post) throw new Error('post não existe')
  const peca = await db.um('pecas', { id: post.detalhe.peca_id })
  if (!peca || peca.status !== 'revisao_equipe') throw new Error('só dá pra editar a legenda antes da equipe aprovar')
  const neg = await db.um('negocios', { id: peca.negocio_id })
  const legenda = textoNoTom(neg, String(texto || '').trim())
  if (!legenda) throw new Error('falta a legenda')
  if (legenda.length > 2200) throw new Error('legenda passa de 2.200 caracteres (limite do Instagram)')
  if ((legenda.match(/#[\p{L}\d_]+/gu) || []).length > 30) throw new Error('mais de 30 hashtags (limite do Instagram)')
  await db.atualiza('pecas', { id: peca.id }, { gancho: null, cta: null, texto: legenda })
  await db.evento('social_legenda_editada', peca.negocio_id, { post: post.id, peca: peca.id, por })
  return sincroniza(await umPost(post_id))
}

// descartar um post que ainda não saiu (inclusive o que deu erro): a peça vai pra descartada e a agenda acompanha
export async function descartaPost(post_id: string | number, por: string) {
  const post = await umPost(post_id)
  if (!post) throw new Error('post não existe')
  if (['publicado', 'publicando', 'processando'].includes(post.detalhe?.status)) throw new Error('esse post já saiu (ou está saindo): não dá pra descartar')
  const { descarta } = await import('./aprovacao')
  await descarta(post.detalhe.peca_id, por)
  return salva(post, { status: 'descartado', descartado_por: por })
}
