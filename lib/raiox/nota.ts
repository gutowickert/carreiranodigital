// Raio-X do Negócio: a NOTA. Fórmula fixa, igual pra ti e pros 3 concorrentes (é isso que dá o ranking).
// Cada área vale de 0 a 10: soma dos pontos de cada regra (0 a 1) vezes o peso, dividido pelo peso total das regras que deu pra ver.
// Área sem dado = nota null (nunca inventada). Nota geral = média das áreas com dado, com 1 casa.
// Cada regra vira uma linha de "por que essa nota" (regra, ok, valor). Os números saem daqui, nunca da IA.
import type { Area, Negocio, NotaArea } from './tipos'
import type { Coletado, Postagem } from './coleta'
import { semAcento, cidadeSemUF, ehRedeSocial } from './coleta'

const DIA = 86_400_000
export const num1 = (x: number) => (Math.round(x * 10) / 10).toLocaleString('pt-BR', { maximumFractionDigits: 1 })
export const inteiro = (x: number) => Math.round(x).toLocaleString('pt-BR')
const clamp = (x: number) => Math.max(0, Math.min(1, x))
export function mediana(xs: number[]): number | null {
  const a = xs.filter(x => Number.isFinite(x)).sort((p, q) => p - q)
  if (!a.length) return null
  const m = Math.floor(a.length / 2)
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2
}

// ---------------------------------------------------------------- números do Instagram (das últimas 18 postagens)
export const engajDe = (p: Postagem) => (p.curtidas ?? 0) + (p.comentarios ?? 0)
export function resumoIG(postagens: Postagem[], agora = Date.now()) {
  const datas = postagens.map(p => (p.data ? Date.parse(p.data) : NaN)).filter(n => !isNaN(n))
  const ultima = datas.length ? Math.max(...datas) : null
  const comCurtida = postagens.filter(p => p.curtidas != null)
  const base = comCurtida.length ? comCurtida : postagens
  return {
    posts_30d: datas.filter(d => agora - d <= 30 * DIA).length,
    dias_ultimo: ultima == null ? null : Math.floor((agora - ultima) / DIA),
    engaj_medio: base.length ? Math.round(base.reduce((s, p) => s + engajDe(p), 0) / base.length) : 0,
    videos_ult9: postagens.slice(0, 9).filter(p => p.tipo === 'VIDEO' || p.tipo === 'REELS').length,
    curtidas_ocultas: postagens.length > 0 && !comCurtida.length,
  }
}

// ---------------------------------------------------------------- regras
type Regra = { regra: string; peso: number; pontos: number | null; valor: string }   // pontos null = não deu pra ver (fica fora da conta)
function fecha(area: Area, regras: Regra[]): NotaArea {
  const vistas = regras.filter(r => r.pontos != null)
  const pesoTotal = vistas.reduce((s, r) => s + r.peso, 0)
  const nota = pesoTotal ? Math.round((vistas.reduce((s, r) => s + r.peso * (r.pontos as number), 0) / pesoTotal) * 100) / 10 : null
  return { area, nota, porque: regras.map(r => ({ regra: r.regra, ok: r.pontos != null && r.pontos >= 0.7, valor: r.valor, peso: r.peso, pontos: r.pontos == null ? null : Math.round(r.pontos * 100) / 100 })) }
}
const semDado = (area: Area, regra: string, valor: string): NotaArea => ({ area, nota: null, porque: [{ regra, ok: false, valor, peso: 0, pontos: null }] })

const TEM_WPP = /wa\.me|api\.whatsapp|whatsapp|zap|\(?\d{2}\)?\s?9?\d{4}[-\s]?\d{4}/i
const CHAMADA = /whats|zap|agend|marqu|reserv|chama|clique|link|pe[cç]a|pedido|or[cç]amento|ligue|fale|contato|delivery|encomend|direct|dm|compre|visite|venha|atendimento/i

export function notaGoogle(c: Coletado, outros: Coletado[]): NotaArea {
  const f = c.ficha
  if (!f) return semDado('google', 'Ficha no Google Maps', 'não achamos a ficha')
  const medOutros = mediana(outros.filter(o => o.ficha).map(o => o.ficha!.avaliacoes))
  const r: Regra[] = [
    { regra: 'Nota média no Google (o ideal é 4,7 ou mais)', peso: 3, pontos: f.nota == null ? 0 : clamp((f.nota - 3.5) / 1.2), valor: f.nota == null ? 'sem nota' : `${num1(f.nota)} de 5` },
    medOutros
      ? { regra: `Número de avaliações comparado aos outros (meio da turma: ${inteiro(medOutros)})`, peso: 3, pontos: clamp(f.avaliacoes / medOutros), valor: `${inteiro(f.avaliacoes)} avaliações` }
      : { regra: 'Número de avaliações (meta: 100 ou mais)', peso: 3, pontos: clamp(f.avaliacoes / 100), valor: `${inteiro(f.avaliacoes)} avaliações` },
    // se o Google não devolveu foto pra NINGUÉM da turma, é a fonte que não mostrou: não pune ninguém
    [c, ...outros].some(o => (o.ficha?.fotos ?? 0) > 0)
      ? { regra: 'Tem fotos na ficha', peso: 1, pontos: f.fotos > 0 ? 1 : 0, valor: f.fotos > 0 ? 'tem fotos' : 'sem fotos' }
      : { regra: 'Tem fotos na ficha', peso: 1, pontos: null, valor: 'não deu pra ver' },
    { regra: 'Tem horário de funcionamento', peso: 1, pontos: f.horarios?.length ? 1 : 0, valor: f.horarios?.length ? 'tem horário' : 'sem horário' },
    { regra: 'Tem site na ficha', peso: 1, pontos: !f.site ? 0 : ehRedeSocial(f.site) ? 0.5 : 1, valor: !f.site ? 'sem site' : ehRedeSocial(f.site) ? 'só link de rede social' : 'tem site' },
  ]
  return fecha('google', r)
}

export function notaInstagram(c: Coletado, outros: Coletado[], cidade: string, agora = Date.now()): NotaArea {
  const ig = c.instagram
  if (!ig) return semDado('instagram', 'Instagram profissional', c.instagram_usuario ? `@${c.instagram_usuario} não abriu (conta pessoal ou inexistente)` : 'não achamos o @')
  const s = resumoIG(ig.postagens, agora)
  const engOutros = mediana(outros.filter(o => o.instagram && o.instagram.postagens.length).map(o => resumoIG(o.instagram!.postagens, agora).engaj_medio))
  const bio = semAcento(ig.bio || '')
  const cid = semAcento(cidadeSemUF(cidade))
  const temCidade = !!cid && bio.includes(cid)
  const temChamada = CHAMADA.test(bio)
  const r: Regra[] = [
    { regra: 'Postagens nos últimos 30 dias (meta: 8 ou mais)', peso: 3, pontos: clamp(s.posts_30d / 8), valor: `${s.posts_30d} postagens` + (ig.postagens.length >= 18 && s.posts_30d >= 18 ? ' (contamos até 18)' : '') },
    { regra: 'Dias desde a última postagem (bom: até 7)', peso: 2, pontos: s.dias_ultimo == null ? 0 : s.dias_ultimo <= 7 ? 1 : s.dias_ultimo <= 14 ? 0.6 : s.dias_ultimo <= 30 ? 0.3 : 0, valor: s.dias_ultimo == null ? 'nenhuma postagem' : s.dias_ultimo === 0 ? 'postou hoje' : `${s.dias_ultimo} dias` },
    s.curtidas_ocultas
      ? { regra: 'Curtidas e comentários por postagem', peso: 2, pontos: null, valor: 'curtidas escondidas no perfil' }
      : engOutros
        ? { regra: `Curtidas + comentários por postagem, comparado aos outros (meio da turma: ${inteiro(engOutros)})`, peso: 2, pontos: clamp(s.engaj_medio / engOutros), valor: `${inteiro(s.engaj_medio)} por postagem` }
        : { regra: 'Curtidas + comentários por postagem (meta: 1% dos seguidores)', peso: 2, pontos: ig.seguidores ? clamp(s.engaj_medio / (ig.seguidores * 0.01)) : 0, valor: `${inteiro(s.engaj_medio)} por postagem` },
    { regra: 'Tem vídeo entre as últimas 9 postagens', peso: 1, pontos: s.videos_ult9 > 0 ? 1 : 0, valor: `${s.videos_ult9} vídeo(s)` },
    { regra: 'Bio com a cidade e uma chamada (ex.: "agende pelo WhatsApp")', peso: 1, pontos: (temCidade ? 0.5 : 0) + (temChamada ? 0.5 : 0), valor: temCidade && temChamada ? 'tem as duas' : temCidade ? 'tem a cidade, falta a chamada' : temChamada ? 'tem chamada, falta a cidade' : 'falta as duas' },
    { regra: 'Link na bio', peso: 1, pontos: ig.site ? 1 : 0, valor: ig.site ? 'tem link' : 'sem link' },
  ]
  return fecha('instagram', r)
}

export function notaSite(c: Coletado): NotaArea {
  const s = c.site
  if (!s) return semDado('site', 'Site próprio', c.ficha?.site ? 'a ficha aponta só pra rede social' : 'não tem site na ficha do Google')
  const r: Regra[] = [
    { regra: 'O site abre', peso: 3, pontos: s.abriu ? 1 : 0, valor: s.abriu ? 'abriu' : 'não abriu' },
    { regra: 'Velocidade no celular (nota do Google, bom: 50 ou mais)', peso: 2, pontos: s.velocidade == null ? null : clamp(s.velocidade / 70), valor: s.velocidade == null ? 'não deu pra medir' : `${s.velocidade} de 100` },
    { regra: 'Botão de WhatsApp', peso: 2, pontos: s.whatsapp ? 1 : 0, valor: s.whatsapp ? 'tem' : 'não tem' },
    { regra: 'Pixel da Meta (pra anunciar no Instagram e Facebook)', peso: 1, pontos: s.pixel ? 1 : 0, valor: s.pixel ? 'tem' : 'não tem' },
    { regra: 'Tag do Google (pra medir as visitas)', peso: 1, pontos: s.tag_google ? 1 : 0, valor: s.tag_google ? 'tem' : 'não tem' },
  ]
  return fecha('site', r)
}

export function notaAtendimento(c: Coletado): NotaArea {
  const f = c.ficha, ig = c.instagram, s = c.site
  if (!f && !ig && !s) return semDado('atendimento', 'Contato visível por fora', 'sem Google, Instagram e site pra conferir')
  const wppBio = ig ? TEM_WPP.test(ig.bio || '') || /wa\.me|whatsapp/i.test(ig.site || '') : null
  const linkDireto = (s?.whatsapp ?? false) || (ig ? /wa\.me|api\.whatsapp/i.test(ig.site || '') || /wa\.me|api\.whatsapp/i.test(ig.bio || '') : false) || /wa\.me|api\.whatsapp/i.test(f?.site || '')
  const r: Regra[] = [
    { regra: 'Telefone na ficha do Google', peso: 2, pontos: f ? (f.telefone ? 1 : 0) : null, valor: !f ? 'sem ficha' : f.telefone ? f.telefone : 'sem telefone' },
    { regra: 'WhatsApp ou telefone no Instagram', peso: 1, pontos: wppBio == null ? null : wppBio ? 1 : 0, valor: wppBio == null ? 'sem Instagram pra ver' : wppBio ? 'tem' : 'não tem' },
    { regra: 'Link direto de WhatsApp (no site, na bio ou na ficha)', peso: 2, pontos: linkDireto ? 1 : 0, valor: linkDireto ? 'tem' : s || ig ? 'não tem' : 'não tem (sem site e sem Instagram achado, e a ficha não traz link de WhatsApp)' },
  ]
  return fecha('atendimento', r)
}

export function notaAnuncios(c: Coletado, api: boolean): NotaArea {
  if (!api || c.anuncios == null) return semDado('anuncios', 'Anúncios ativos na Meta', 'a Meta não mostra pela API: confere no link da Biblioteca de Anúncios')
  const n = c.anuncios
  return fecha('anuncios', [{ regra: 'Anúncios ativos no Instagram e Facebook (bom: 3 ou mais)', peso: 1, pontos: n === 0 ? 0 : n < 3 ? 0.6 : n < 6 ? 0.8 : 1, valor: `${n} anúncio(s) no ar` }])
}

// ---------------------------------------------------------------- monta o Negocio do contrato
export function montarNegocio(c: Coletado, outros: Coletado[], cidade: string, api: boolean, agora = Date.now()): Negocio {
  const areas = [notaGoogle(c, outros), notaInstagram(c, outros, cidade, agora), notaSite(c), notaAtendimento(c), notaAnuncios(c, api)]
  const com = areas.filter(a => a.nota != null).map(a => a.nota as number)
  const ig = c.instagram ? resumoIG(c.instagram.postagens, agora) : null
  return {
    nome: c.nome, ehVoce: c.ehVoce,
    nota_geral: com.length ? Math.round((com.reduce((s, x) => s + x, 0) / com.length) * 10) / 10 : null,
    areas,
    google: c.ficha ? { nota: c.ficha.nota, avaliacoes: c.ficha.avaliacoes, fotos: c.ficha.fotos, tem_horario: !!c.ficha.horarios?.length, site: c.ficha.site, maps: c.ficha.maps, telefone: c.ficha.telefone } : undefined,
    instagram: c.instagram && ig ? { usuario: c.instagram.usuario, seguidores: c.instagram.seguidores, posts_30d: ig.posts_30d, dias_ultimo: ig.dias_ultimo, engaj_medio: ig.engaj_medio, videos_ult9: ig.videos_ult9, bio: c.instagram.bio } : null,
    site: c.site ? { url: c.site.url, abre: c.site.abriu, velocidade_celular: c.site.velocidade, whatsapp: c.site.whatsapp, pixel: c.site.pixel, tag_google: c.site.tag_google } : null,
    anuncios: { ativos: api ? c.anuncios : null, link_biblioteca: c.link_biblioteca },
  }
}

// posição da pessoa entre os 4 (1 = melhor). Empate divide a posição. Sem nota geral = null.
export function posicao(voce: Negocio, conc: Negocio[]): number | null {
  if (voce.nota_geral == null) return null
  return 1 + conc.filter(c => c.nota_geral != null && (c.nota_geral as number) > (voce.nota_geral as number)).length
}

export function premissas(api: boolean): string[] {
  return [
    'A nota de cada área vai de 0 a 10. Cada regra tem um peso; a nota é a soma do que cada regra cumpriu, dividida pelo total de pesos. Quem cumpre tudo tira 10.',
    'A nota geral é a média das áreas que deu pra ver. Área sem dado não entra na média e não vira zero.',
    'Os 3 concorrentes são os negócios do mesmo ramo que o Google mostra quando alguém procura o ramo na tua cidade: entre os de nota 4 ou mais, os que têm mais avaliações. Filiais da mesma marca contam uma vez só.',
    'Os concorrentes recebem a mesma nota, pela mesma fórmula. É isso que dá a tua posição.',
    'Google: nota média (peso 3, cheia a partir de 4,7), avaliações comparadas ao meio da turma dos outros (peso 3), fotos, horário e site (peso 1 cada).',
    'Instagram (só contas profissionais, últimas 18 postagens): postagens nos últimos 30 dias (peso 3, meta 8), dias desde a última (peso 2), curtidas + comentários por postagem comparados aos outros (peso 2), vídeo nas últimas 9, bio com cidade e chamada, link na bio (peso 1 cada).',
    'Site: abre (peso 3), velocidade no celular pela nota do Google (peso 2, cheia a partir de 70), botão de WhatsApp (peso 2), pixel da Meta e tag do Google (peso 1 cada).',
    'Atendimento (só o que dá pra ver de fora): telefone no Google (peso 2), WhatsApp ou telefone no Instagram (peso 1), link direto de WhatsApp no site, na bio ou na ficha (peso 2).',
    api ? 'Anúncios: quantos anúncios ativos cada um tem na Biblioteca de Anúncios da Meta.' : 'Anúncios: a Meta não mostra pela API os anúncios comerciais do Brasil, então essa área ficou sem nota. Os links prontos da Biblioteca de Anúncios estão no relatório.',
    'Os números são todos de fora (Google, Instagram, site), lidos no dia em que o raio-x foi feito. Nada foi estimado pela IA: ela só escreveu os textos a partir desses números.',
  ]
}
