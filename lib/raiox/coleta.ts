// Raio-X do Negócio: a COLETA. Busca no Google a ficha da pessoa e a dos 3 concorrentes (com as até 5 avaliações que a
// Places API devolve), abre o site de todos (lib/diagnostico/site.ts), lê o Instagram profissional de quem tiver @ achado
// (lib/diagnostico/instagram.ts) e tenta os anúncios ativos pela Biblioteca de Anúncios (ads_archive, FB_ADS_TOKEN).
// Nada aqui inventa dado: o que não veio fica null e vai pra lista "faltou" com o motivo.
// As fontes ficam atrás do tipo Fontes pra o script de teste poder trocar por dados gravados (scripts/_raiox-teste.mjs).
import { analisarSite, instagramDoHtml } from '@/lib/diagnostico/site'
import { perfilInstagramDiagnostico, limparUsuario, GRAPH } from '@/lib/diagnostico/instagram'
import type { Entrada } from './tipos'

export type Avaliacao = { autor: string; nota: number | null; quando: string | null; data: string | null; texto: string }
export type FichaGoogle = {
  place_id: string; nome: string; endereco: string; nota: number | null; avaliacoes: number
  fotos: number              // quantas fotos a ficha tem (a API devolve no máximo 10)
  foto: string | null        // URL pública da 1ª foto (só na prévia)
  foto_ref: string | null    // nome interno da 1ª foto na Places API (pra pedir a URL)
  horarios: string[] | null; site: string | null; telefone: string | null; maps: string | null; tipo: string | null
  funcionando: boolean; avaliacoes_texto: Avaliacao[]
}
export type Postagem = { tipo: string; data: string | null; curtidas: number | null; comentarios: number | null; legenda: string; link: string | null }
export type PerfilIG = { usuario: string; nome: string | null; bio: string; site: string | null; seguidores: number; total_posts: number | null; postagens: Postagem[] }
export type SiteDados = { url: string; abriu: boolean; velocidade: number | null; whatsapp: boolean; pixel: boolean; tag_google: boolean; instagram: string | null; telefones: string[]; titulo: string | null }

export type Fontes = {
  // busca de texto no Google (Places API New). completo=true traz avaliações e fotos (mais caro); false é o básico da prévia
  googleBuscar(texto: string, max: number, completo: boolean): Promise<FichaGoogle[]>
  googleDetalhe(placeId: string, completo: boolean): Promise<FichaGoogle | null>
  instagram(usuario: string): Promise<PerfilIG | { erro: string }>
  site(url: string): Promise<SiteDados | { erro: string }>
  // a Biblioteca de Anúncios pela API mostra anúncios COMERCIAIS do Brasil? (no Brasil ela costuma devolver só políticos)
  anunciosDisponivel(): Promise<boolean>
  anunciosAtivos(nome: string): Promise<number | null>
  fotoUrl(ref: string): Promise<string | null>
}

export type Coletado = {
  nome: string; ehVoce: boolean
  ficha: FichaGoogle | null; instagram: PerfilIG | null; site: SiteDados | null
  instagram_usuario: string | null      // o @ achado (mesmo que a leitura falhe)
  anuncios: number | null; link_biblioteca: string
}
export type Coleta = { voce: Coletado; concorrentes: Coletado[]; anuncios_api: boolean; faltou: string[]; ms: Record<string, number> }

// ---------------------------------------------------------------- utilidades
export const semAcento = (s: string) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const PARADAS = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'a', 'o', 'em', 'ltda', 'me', 'eireli', 'unidade', 'loja', 'matriz', 'filial', 'centro', 'the'])
export const palavras = (s: string) => semAcento(s).replace(/[^a-z0-9]+/g, ' ').split(' ').filter(p => p.length > 1 && !PARADAS.has(p))
// quanto das palavras de "procurado" aparecem em "nome" (0 a 1)
export function parecido(procurado: string, nome: string): number {
  const a = palavras(procurado), b = new Set(palavras(nome))
  if (!a.length) return 0
  return a.filter(p => b.has(p)).length / a.length
}
export const dominio = (u: string | null | undefined) => {
  if (!u) return null
  try { return new URL(/^https?:/i.test(u) ? u : 'https://' + u).hostname.replace(/^www\./, '').toLowerCase() } catch { return null }
}
export const ehRedeSocial = (u: string) => /^(https?:\/\/)?(?:[a-z0-9-]+\.)*(?:instagram\.com|instagr\.am|facebook\.com|fb\.com|wa\.me|whatsapp\.com|linktr\.ee|linkin\.bio|beacons\.ai)(?:[/?#:]|$)/i.test(u)
export const linkBiblioteca = (nome: string) =>
  `https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=BR&q=${encodeURIComponent(nome)}&search_type=keyword_unordered`
const quem = (c: { ehVoce: boolean; nome: string }) => (c.ehVoce ? 'do teu negócio' : `de ${c.nome}`)
const cidadeSemUF = (c: string) => String(c || '').replace(/[,/-]?\s*\b[A-Z]{2}\b\s*$/, '').trim()
export { cidadeSemUF }

// ---------------------------------------------------------------- fontes reais
export const ultimoErroGoogle = { v: '' }
const CAMPOS_BASE = ['id', 'displayName', 'formattedAddress', 'rating', 'userRatingCount', 'websiteUri', 'nationalPhoneNumber', 'googleMapsUri', 'businessStatus', 'primaryTypeDisplayName', 'regularOpeningHours.weekdayDescriptions']
const CAMPOS_COMPLETO = [...CAMPOS_BASE, 'reviews', 'photos']

function fichaDoLugar(p: any): FichaGoogle {
  return {
    place_id: String(p.id || ''),
    nome: p.displayName?.text ?? '',
    endereco: p.formattedAddress ?? '',
    nota: typeof p.rating === 'number' ? p.rating : null,
    avaliacoes: p.userRatingCount ?? 0,
    fotos: Array.isArray(p.photos) ? p.photos.length : 0,
    foto: null,
    foto_ref: typeof p.photos?.[0]?.name === 'string' ? p.photos[0].name : null,
    horarios: p.regularOpeningHours?.weekdayDescriptions ?? null,
    site: typeof p.websiteUri === 'string' && p.websiteUri ? p.websiteUri : null,
    telefone: p.nationalPhoneNumber ?? null,
    maps: p.googleMapsUri ?? null,
    tipo: p.primaryTypeDisplayName?.text ?? null,
    funcionando: !p.businessStatus || p.businessStatus === 'OPERATIONAL',
    avaliacoes_texto: (p.reviews || []).map((a: any) => ({
      autor: String(a.authorAttribution?.displayName || '').trim().split(/\s+/)[0] || 'Cliente',
      nota: typeof a.rating === 'number' ? a.rating : null,
      quando: a.relativePublishTimeDescription ?? null,
      data: a.publishTime ?? null,
      texto: String(a.text?.text || a.originalText?.text || '').slice(0, 600),
    })),
  }
}

async function primeiraFoto(nome: string | undefined, chave: string): Promise<string | null> {
  if (typeof nome !== 'string' || !/^places\/[^/]+\/photos\/[^/]+$/.test(nome)) return null
  try {
    const r = await fetch(`https://places.googleapis.com/v1/${nome}/media?maxWidthPx=600&skipHttpRedirect=true`, { headers: { 'X-Goog-Api-Key': chave }, signal: AbortSignal.timeout(4_000), cache: 'no-store' })
    const j: any = await r.json().catch(() => null)
    return typeof j?.photoUri === 'string' ? j.photoUri : null
  } catch { return null }
}

const chaveGoogle = () => { const k = process.env.GOOGLE_API_KEY; if (!k) throw new Error('falta GOOGLE_API_KEY no servidor'); return k }

export const fontesReais: Fontes = {
  async googleBuscar(texto, max, completo) {
    const chave = chaveGoogle()
    const campos = (completo ? CAMPOS_COMPLETO : [...CAMPOS_BASE, 'photos']).map(c => 'places.' + c).join(',')
    const r = await fetch('https://places.googleapis.com/v1/places:searchText', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': chave, 'X-Goog-FieldMask': campos },
      body: JSON.stringify({ textQuery: texto, languageCode: 'pt-BR', regionCode: 'BR', maxResultCount: Math.min(20, Math.max(1, max)) }),
      signal: AbortSignal.timeout(completo ? 15_000 : 6_000), cache: 'no-store',
    })
    const j: any = await r.json().catch(() => null)
    if (!r.ok || j?.error) throw new Error('Google Places: ' + String(j?.error?.message || 'HTTP ' + r.status).slice(0, 200))
    const lugares: any[] = j?.places || []
    return lugares.map(fichaDoLugar)
  },
  async googleDetalhe(placeId, completo) {
    const chave = chaveGoogle()
    if (!/^[A-Za-z0-9_-]{10,300}$/.test(placeId)) return null
    const campos = (completo ? CAMPOS_COMPLETO : [...CAMPOS_BASE, 'photos']).join(',')
    const r = await fetch(`https://places.googleapis.com/v1/places/${placeId}?languageCode=pt-BR&regionCode=BR`, {
      headers: { 'X-Goog-Api-Key': chave, 'X-Goog-FieldMask': campos }, signal: AbortSignal.timeout(completo ? 12_000 : 5_000), cache: 'no-store',
    })
    const j: any = await r.json().catch(() => null)
    if (!r.ok || !j || j.error) { ultimoErroGoogle.v = 'http ' + r.status + ' ' + String(j?.error?.message || '').slice(0, 300); return null }
    ultimoErroGoogle.v = 'ok, avaliacoes: ' + ((j.reviews || []).length)
    // 14/12: a Places API (New) desta chave volta sem avaliações; tenta a API antiga de detalhes só pras avaliações
    if (completo && !(j.reviews || []).length) try {
      const rl = await fetch('https://maps.googleapis.com/maps/api/place/details/json?place_id=' + placeId + '&fields=reviews&language=pt-BR&reviews_sort=newest&key=' + chave, { signal: AbortSignal.timeout(6_000), cache: 'no-store' })
      const jl: any = await rl.json().catch(() => null)
      const revs = jl?.result?.reviews || []
      ultimoErroGoogle.v += ' | antiga: ' + (jl?.status || rl.status) + ' ' + revs.length + ' ' + String(jl?.error_message || '').slice(0, 200)
      if (revs.length) j.reviews = revs.map((a: any) => ({ rating: a.rating, text: { text: a.text }, originalText: { text: a.text }, relativePublishTimeDescription: a.relative_time_description, publishTime: a.time ? new Date(a.time * 1000).toISOString() : undefined, authorAttribution: { displayName: a.author_name } }))
    } catch (e) { ultimoErroGoogle.v += ' | antiga erro ' + String(e).slice(0, 100) }
    return fichaDoLugar(j)
  },
  async fotoUrl(ref) { return primeiraFoto(ref, chaveGoogle()) },
  async instagram(usuario) {
    const r: any = await perfilInstagramDiagnostico(usuario)
    if (!r.ok) return { erro: String(r.erro || 'falhou') }
    return {
      usuario: r.usuario, nome: r.nome, bio: r.bio || '', site: r.site || null, seguidores: r.seguidores ?? 0, total_posts: r.total_posts ?? null,
      postagens: (r.postagens || []).map((p: any) => ({ tipo: p.tipo, data: p.data, curtidas: p.curtidas, comentarios: p.comentarios, legenda: p.legenda || '', link: p.permalink || null })),
    }
  },
  async site(url) {
    const r: any = await analisarSite(url)
    if (!r.ok) return { erro: String(r.erro || 'falhou') }
    return {
      url: r.url_final || url, abriu: !!r.abriu, velocidade: r.velocidade?.nota_0a100 ?? null,
      whatsapp: (r.links_whatsapp || []).length > 0, pixel: !!r.tem_pixel_meta, tag_google: !!r.tem_google_tag,
      instagram: r.instagram || null, telefones: r.telefones || [], titulo: r.titulo || null,
    }
  },
  async anunciosDisponivel() {
    // prova: uma busca comercial ampla. Se vier anúncio SEM "bylines" (quem pagou, só existe em anúncio político), a API cobre comercial no Brasil.
    const tk = process.env.FB_ADS_TOKEN
    if (!tk) return false
    try {
      const q = new URLSearchParams({ ad_reached_countries: "['BR']", ad_active_status: 'ACTIVE', ad_type: 'ALL', search_terms: 'loja', fields: 'id,page_name,bylines', limit: '10', access_token: tk })
      const r = await fetch(`${GRAPH}/ads_archive?${q}`, { signal: AbortSignal.timeout(8_000), cache: 'no-store' })
      const j: any = await r.json().catch(() => null)
      if (!r.ok || !j || j.error) return false
      return (j.data || []).some((a: any) => !a.bylines)
    } catch { return false }
  },
  async anunciosAtivos(nome) {
    const tk = process.env.FB_ADS_TOKEN
    if (!tk) return null
    try {
      let url: string | null = `${GRAPH}/ads_archive?` + new URLSearchParams({ ad_reached_countries: "['BR']", ad_active_status: 'ACTIVE', ad_type: 'ALL', search_terms: nome, fields: 'id,page_name', limit: '100', access_token: tk })
      let total = 0
      for (let i = 0; url && i < 3; i++) {
        const r: Response = await fetch(url, { signal: AbortSignal.timeout(8_000), cache: 'no-store' })
        const j: any = await r.json().catch(() => null)
        if (!r.ok || !j || j.error) return null
        total += (j.data || []).filter((a: any) => parecido(nome, a.page_name || '') >= 0.6).length
        url = j.paging?.next || null
      }
      return total
    } catch { return null }
  },
}

// ---------------------------------------------------------------- achar a pessoa e os concorrentes
// escolhe entre os candidatos da busca pelo nome. certo = nome bate bem com o que a pessoa digitou
export function escolherFicha(negocio: string, candidatos: FichaGoogle[]): { ficha: FichaGoogle | null; certo: boolean } {
  const ativos = candidatos.filter(c => c.funcionando)
  if (!ativos.length) return { ficha: null, certo: false }
  const notas = ativos.map(c => ({ c, s: parecido(negocio, c.nome) }))
  const melhor = notas.reduce((a, b) => (b.s > a.s ? b : a))
  if (melhor.s >= 0.6) return { ficha: melhor.c, certo: melhor.s >= 0.75 || notas.filter(n => n.s >= 0.6).length === 1 }
  return { ficha: null, certo: false }
}

// mesma marca (filial): mesmo site, ou nome quase igual
function mesmaMarca(a: FichaGoogle, b: FichaGoogle): boolean {
  if (a.place_id && a.place_id === b.place_id) return true
  const da = dominio(a.site), db = dominio(b.site)
  if (da && db && da === db && !ehRedeSocial(a.site!)) return true
  return parecido(a.nome, b.nome) >= 0.75 || parecido(b.nome, a.nome) >= 0.75
}

// os 3 concorrentes: entre os que o Google mostra pra "<ramo> em <cidade>", tira a própria empresa (e as filiais dela),
// fica com quem tem nota razoável (4,0 ou mais) e pega os 3 com mais avaliações; se faltar, completa com os outros
export function escolherConcorrentes(lista: FichaGoogle[], voce: FichaGoogle | null, negocio: string): FichaGoogle[] {
  const fora = (f: FichaGoogle) => (voce ? mesmaMarca(f, voce) : false) || parecido(negocio, f.nome) >= 0.75
  const validos = lista.filter(f => f.funcionando && f.place_id !== voce?.place_id && !fora(f))
  const ordem = (a: FichaGoogle, b: FichaGoogle) => b.avaliacoes - a.avaliacoes
  const bons = validos.filter(f => (f.nota ?? 0) >= 4).sort(ordem)
  const resto = validos.filter(f => (f.nota ?? 0) < 4).sort(ordem)
  const escolhidos: FichaGoogle[] = []
  for (const f of [...bons, ...resto]) {
    if (escolhidos.length >= 3) break
    if (escolhidos.some(e => mesmaMarca(e, f))) continue   // duas filiais da mesma marca contam uma vez
    escolhidos.push(f)
  }
  return escolhidos
}

// ---------------------------------------------------------------- coleta completa
export async function coletar(entrada: Entrada, aoProgresso: (etapa: string) => void, fontes: Fontes = fontesReais): Promise<Coleta> {
  const faltou: string[] = []
  const ms: Record<string, number> = {}
  const t0 = Date.now()
  const marca = (k: string, t: number) => { ms[k] = Date.now() - t }
  const cidade = entrada.cidade.trim(), ramo = entrada.ramo.trim(), negocio = entrada.negocio.trim()

  aoProgresso(`procurando o teu negócio e os concorrentes no Google em ${cidade}...`)
  const [fichaVoce, lista] = await Promise.all([
    (async () => {
      try {
        if (entrada.place_id) { const f = await fontes.googleDetalhe(entrada.place_id, true); if (f) return f }
        const c = await fontes.googleBuscar(`${negocio} ${cidade}`, 3, true)
        return escolherFicha(negocio, c).ficha
      } catch (e: any) { faltou.push('Google do teu negócio: a busca falhou (' + String(e?.message || e).slice(0, 120) + ').'); return null }
    })(),
    fontes.googleBuscar(`${ramo} em ${cidade}`, 12, true).catch((e: any) => { faltou.push('Concorrentes: a busca no Google falhou (' + String(e?.message || e).slice(0, 120) + ').'); return [] as FichaGoogle[] }),
  ])
  marca('google', t0)
  if (!fichaVoce) faltou.push(`Não achamos o teu negócio no Google Maps com o nome "${negocio}" em ${cidade}. A área Google ficou sem dado.`)

  aoProgresso(`escolhendo os 3 concorrentes que mais aparecem quando alguém procura ${ramo} em ${cidade}...`)
  const fichasConc = escolherConcorrentes(lista, fichaVoce, negocio)
  if (fichasConc.length < 3) faltou.push(`O Google mostrou só ${fichasConc.length} concorrente(s) de ${ramo} em ${cidade} pra comparar.`)

  const voce: Coletado = { nome: fichaVoce?.nome || negocio, ehVoce: true, ficha: fichaVoce, instagram: null, site: null, instagram_usuario: null, anuncios: null, link_biblioteca: linkBiblioteca(fichaVoce?.nome || negocio) }
  const conc: Coletado[] = fichasConc.map(f => ({ nome: f.nome, ehVoce: false, ficha: f, instagram: null, site: null, instagram_usuario: null, anuncios: null, link_biblioteca: linkBiblioteca(f.nome) }))
  const todos = [voce, ...conc]

  // o site de cada um: o informado pela pessoa, senão o da ficha (se não for rede social)
  const urlSite = (c: Coletado): string | null => {
    const u = c.ehVoce && entrada.site ? entrada.site : c.ficha?.site
    return u && !ehRedeSocial(u) ? u : null
  }
  // @ do Instagram que dá pra saber sem abrir o site: o informado, ou a ficha que aponta direto pro Instagram
  for (const c of todos) {
    if (c.ehVoce && entrada.instagram) c.instagram_usuario = limparUsuario(entrada.instagram)
    else if (c.ficha?.site && /instagram\.com|instagr\.am/i.test(c.ficha.site)) c.instagram_usuario = instagramDoHtml(c.ficha.site)
  }

  aoProgresso('abrindo os sites (o teu e o dos concorrentes) e medindo a velocidade no celular...')
  const t1 = Date.now()
  const anunciosApi = fontes.anunciosDisponivel().catch(() => false)
  // o Instagram de quem já tem @ começa junto com os sites
  const lerIG = async (c: Coletado) => {
    if (!c.instagram_usuario) return
    const r = await fontes.instagram(c.instagram_usuario).catch((e: any) => ({ erro: String(e?.message || e) }))
    if ('erro' in r) { faltou.push(`Instagram ${quem(c)} (@${c.instagram_usuario}): não deu pra ler, ${r.erro}.`); return }
    c.instagram = r
  }
  const igJa = Promise.all(todos.filter(c => c.instagram_usuario).map(lerIG))
  await Promise.all(todos.map(async c => {
    const u = urlSite(c)
    if (!u) return
    const r = await fontes.site(u).catch((e: any) => ({ erro: String(e?.message || e) }))
    if ('erro' in r) { c.site = { url: u, abriu: false, velocidade: null, whatsapp: false, pixel: false, tag_google: false, instagram: null, telefones: [], titulo: null }; faltou.push(`Site ${quem(c)} (${u}): não abriu, ${r.erro}.`); return }
    c.site = r
  }))
  marca('sites', t1)
  await igJa

  aoProgresso('lendo o Instagram de cada um: postagens, curtidas e comentários...')
  const t2 = Date.now()
  const novos = todos.filter(c => !c.instagram_usuario && c.site?.instagram)
  for (const c of novos) c.instagram_usuario = c.site!.instagram
  await Promise.all(novos.map(lerIG))
  marca('instagram', t2)
  for (const c of todos) if (!c.instagram_usuario) faltou.push(`Instagram ${quem(c)}: ${c.ehVoce ? 'não foi informado e não aparece no teu site.' : 'não achamos o @ no site nem na ficha do Google (não inventamos).'}`)
  for (const c of todos) if (!urlSite(c)) faltou.push(`Site ${quem(c)}: ${c.ficha?.site ? 'a ficha do Google aponta pra uma rede social, não pra um site próprio.' : 'nenhum site na ficha do Google' + (c.ehVoce ? ' e nenhum informado.' : '.')}`)

  aoProgresso('olhando os anúncios ativos na Biblioteca de Anúncios da Meta...')
  const t3 = Date.now()
  const api = await anunciosApi
  if (api) {
    await Promise.all(todos.map(async c => { c.anuncios = await fontes.anunciosAtivos(c.nome).catch(() => null) }))
  } else {
    faltou.push('Anúncios: a Meta não libera pela API os anúncios comerciais do Brasil. Deixamos o link da Biblioteca de Anúncios pronto pra ti e pra cada concorrente: abre e vê quantos anúncios cada um tem no ar.')
  }
  marca('anuncios', t3)
  const comFicha = todos.filter(c => c.ficha)
  if (comFicha.length && comFicha.every(c => c.ficha!.fotos === 0)) faltou.push('Fotos do Google: o Google não devolveu as fotos das fichas nesta consulta, então não deu pra comparar fotos (ninguém perdeu ponto por isso).')
  if (comFicha.some(c => c.ficha!.avaliacoes > 0) && comFicha.every(c => !c.ficha!.avaliacoes_texto.length)) faltou.push('O que os clientes dizem: o Google não devolveu o texto das avaliações nesta consulta. As notas e a quantidade de avaliações estão certas, mas não deu pra ler o que os clientes escreveram.')
  if (todos.some(c => c.ficha)) faltou.push('Respostas às avaliações: o Google não informa por fora se o dono respondeu. Por isso listamos as avaliações de nota 3 ou menos como "avaliações que pedem resposta".')
  ms.total_coleta = Date.now() - t0
  return { voce, concorrentes: conc, anuncios_api: api, faltou, ms }
}
