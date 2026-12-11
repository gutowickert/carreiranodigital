// Maia: o ANÚNCIO DO PRÊMIO DA VEZ (07/12, ideia do Guto pra Lotérica do Zart). FASE 1: código + simulação + prévias.
// "As pessoas são imediatistas e a Mega da Virada é só no fim do ano. Um agente olha o site da Caixa sempre, acha o prêmio mais
// atrativo (o mais acumulado e fora da curva) e cria uma imagem pra rodar até 4 h antes do sorteio, ou até a lotérica fechar.
// A imagem tem que ter referência física da lotérica (foto real) pra passar credibilidade." (Guto, 07/12)
//
// O que este arquivo faz:
//   1) ESCOLHA (escolhePremio): pontua cada jogo da Caixa pelo quanto o prêmio estimado está fora do normal DAQUELE jogo
//      (comparado com os últimos 2 anos), pelo tamanho do prêmio e se acumulou. Só sorteios das próximas ~3 dias. Sem Mega da Virada
//      (tem campanha própria). Prefere jogo que tem bolão na lista do dia da Amanda. Devolve o top 3 com nota e o porquê.
//   2) JANELA (janelaDoAnuncio): do momento da escolha até o MENOR entre (sorteio - 4 h) e o último horário em que a lotérica está
//      aberta antes disso (horário do cadastro). Tudo em horário de Brasília (-03:00).
//   3) IMAGENS (geraImagens): 2 layouts (A = fachada, B = equipe no balcão) x 2 formatos (1080x1350 feed, 1080x1920 stories/reels),
//      com FOTO REAL da loja, cor oficial do jogo, "Acumulou", prêmio estimado, dia do sorteio, "Bolões na Lotérica do Zart, Estrela",
//      18+ e o logo. Mesmo desenho dos stories (fonte Poppins virada em contorno, lib/maia/stories.ts).
//   4) TEXTOS (textosDoAnuncio): 2 opções neutras em "você" + título + link do /bolao com utm.
//   5) PUBLICAÇÃO (publicaPremio): campanha separada "MAIA · Zart · Prêmio da vez" (Vendas), conjunto com a MESMA segmentação da
//      campanha atual (lida da Meta), só Facebook e Instagram, mesmo evento do pixel, início/fim da janela; sobe as imagens, cria os 2
//      anúncios e pausa o prêmio anterior. Com "seco" (padrão) só devolve o que faria, sem chamar a Meta.
//   6) ROTINA (rotinaPremioDaVez): cron 8h e 14h de Brasília. Só roda com meta.premio_da_vez.ligado = true (DESLIGADO por padrão).
//      Antes de publicar, manda as imagens pro WhatsApp da operação com "Pode rodar" / "Agora não" (igual aos stories).
//
// Configuração no negócio (meta.premio_da_vez), tudo opcional:
//   ligado (false)            liga a rotina
//   seco (true)               true = só simula a publicação (não chama a Meta). Pra valer: false E MAIA_META_REAL=1
//   aprovacao (true)          manda pra aprovar no WhatsApp antes de publicar
//   verba_dia (15)            verba do conjunto do prêmio da vez (R$/dia)
//   campanha_base             campanha de onde copia a segmentação (padrão: a campanha ativa da Maia do negócio)
//   fotos                     [{ caminho, layout: 'fachada' | 'balcao', posicao? }] no armazenamento da Maia
//   jogos                     lista de jogos (api da Caixa) que a lotérica vende por bolão; jogo fora dela fica de fora
//   excluir                   jogos pra nunca anunciar
//   dias (3)                  quantos dias pra frente olha os sorteios
//   min_horas (3)             a janela tem que ter pelo menos isso de anúncio rodando
//   hora_sorteio              { "0": 11, "padrao": 21 } (dia da semana 0=domingo → hora de Brasília)
//
// 11/12 (Guto: "vamos tentar em vídeo"): com modo = 'video' a rotina NÃO gera mais as imagens (fachada/equipe com texto em cima).
// Ela sugere ao Guto, uma vez por dia às 8h, o prêmio fora do comum com sorteio entre 44 h e ~4 dias; se ele topar, a lotérica
// confirma o bolão e grava um vídeo curto com o roteiro. Tudo isso mora em lib/maia/premio-video.ts (configuração lá no topo).
import sharp from 'sharp'
import { maiaDb as db } from './db'
import { concursosCaixa, corDoJogo, texto, logoDataUri, type Concurso } from './stories'

// ---------------------------------------------------------------- datas (Brasília é -03:00 o ano todo desde 2019)
const H = 3600e3
const SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']
const dataBR = (d: Date) => new Date(d.getTime() - 3 * H).toISOString().slice(0, 10)            // AAAA-MM-DD em Brasília
const diaSemanaBR = (d: Date) => new Date(d.getTime() - 3 * H).getUTCDay()
const emBR = (dataISO: string, minutos: number) => new Date(`${dataISO}T${String(Math.floor(minutos / 60)).padStart(2, '0')}:${String(minutos % 60).padStart(2, '0')}:00-03:00`)
export const isoBR = (d: Date) => new Date(d.getTime() - 3 * H).toISOString().slice(0, 19) + '-03:00'
const deCaixa = (s: string) => { const [d, m, a] = String(s || '').split('/'); return a && m && d ? `${a}-${m.padStart(2, '0')}-${d.padStart(2, '0')}` : '' }
const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`
const semAcento = (s: any) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const soLetras = (s: any) => semAcento(s).replace(/[^a-z0-9+]/g, '')

// "R$ 18,3 milhões", "R$ 1,1 milhão", "R$ 123 milhões", "R$ 900 mil"
export function valorCurto(v: number) {
  if (v >= 1e9) return 'R$ ' + (v / 1e9).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + (v < 2e9 ? ' bilhão' : ' bilhões')
  if (v >= 1e6) return 'R$ ' + (v / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: v >= 1e8 ? 0 : 1 }) + (v < 2e6 ? ' milhão' : ' milhões')
  if (v >= 1e3) return 'R$ ' + Math.round(v / 1e3) + ' mil'
  return 'R$ ' + Math.round(v)
}

const cfg = (neg: any) => (neg?.meta?.premio_da_vez || {}) as Record<string, any>
export const cfgPremio = cfg
export const modoVideo = (neg: any) => cfg(neg).modo === 'video'
export const premioLigado = (neg: any) => cfg(neg).ligado === true

// ---------------------------------------------------------------- 1) a base de cada jogo (o "normal" do prêmio)
// De onde vem: o histórico completo de cada jogo no espelho público loteriascaixa-api (os mesmos dados da Caixa; a Caixa dá 403
// pra servidor de nuvem). Pega o "prêmio estimado do próximo concurso" de todos os concursos dos últimos 2 anos e calcula a
// MEDIANA (o prêmio típico) e em que posição o prêmio de hoje fica (percentil: 0,99 = maior que 99% dos últimos 2 anos).
// Se o espelho não responder, usa as BASES fixas abaixo: são as medianas calculadas assim em 07/12/2026 (dez/2024 a dez/2026).
const ESPELHO = 'https://loteriascaixa-api.herokuapp.com/api/'
export const BASES: Record<string, number> = {
  megasena: 40_000_000, quina: 6_600_000, lotofacil: 2_000_000, maismilionaria: 65_000_000,
  timemania: 11_500_000, duplasena: 2_800_000, diadesorte: 600_000, lotomania: 3_500_000,
}
type Historico = { valores: number[]; fonte: 'espelho' | 'fixa'; concursos: number }
let cacheHist: { em: number; dados: Record<string, Historico> } | null = null
export async function historicoDosJogos(apis: string[], agora = new Date()): Promise<Record<string, Historico>> {
  if (cacheHist && Date.now() - cacheHist.em < 12 * H && apis.every(a => cacheHist!.dados[a])) return cacheHist.dados
  const limite = new Date(agora.getTime() - 730 * 86400e3).toISOString().slice(0, 10)
  const dados: Record<string, Historico> = {}
  await Promise.all(apis.map(async api => {
    try {
      const r = await fetch(ESPELHO + api, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(40000), cache: 'no-store' })
      if (!r.ok) throw new Error('HTTP ' + r.status)
      const j: any[] = await r.json()
      const valores = j.filter(c => deCaixa(c?.data) >= limite).map(c => Number(c?.valorEstimadoProximoConcurso || 0)).filter(v => v > 0).sort((a, b) => a - b)
      if (valores.length < 30) throw new Error('histórico curto')
      dados[api] = { valores, fonte: 'espelho', concursos: valores.length }
    } catch {
      dados[api] = { valores: BASES[api] ? [BASES[api]] : [], fonte: 'fixa', concursos: 0 }
    }
  }))
  cacheHist = { em: Date.now(), dados: { ...(cacheHist?.dados || {}), ...dados } }
  return cacheHist.dados
}
const mediana = (xs: number[]) => xs.length ? xs[Math.floor(xs.length / 2)] : 0
// percentil: que fração dos prêmios dos últimos 2 anos fica abaixo do de hoje. Sem histórico, estima pela razão com a base fixa
const percentil = (h: Historico, v: number) => h.fonte === 'espelho' ? h.valores.filter(x => x < v).length / h.valores.length
  : Math.max(0, Math.min(0.99, 0.5 + Math.log2(Math.max(0.01, v / (mediana(h.valores) || v))) / 4))

// ---------------------------------------------------------------- 2) a hora do sorteio e a janela do anúncio
// Hora dos sorteios da Caixa (a API não traz a hora): desde 03/11/2025 às 21h de Brasília; desde 19/07/2026 os sorteios de sábado
// passaram pro DOMINGO às 11h (fontes: olhardigital.com.br 29/10/2025, band.com.br e opovo.com.br 07/2026). Confere com os dados de
// hoje: os últimos concursos são de domingo, 06/12. Dá pra corrigir sem mexer no código em meta.premio_da_vez.hora_sorteio.
export function horaDoSorteio(neg: any, dataISO: string): number {
  const h = cfg(neg).hora_sorteio || {}
  const dia = new Date(dataISO + 'T12:00:00Z').getUTCDay()
  return Number(h[String(dia)] ?? h.padrao ?? (dia === 0 ? 11 : 21))
}
// as faixas em que a lotérica abre num dia da semana, lidas do cadastro ("segunda a sexta, das 8h45 às 18h; sábado, das 8h45 às
// 12h; domingo fechado"). Mesmo jeito do lotericaAberta (boloes.ts). null = não deu pra ler o horário
export function faixasDoDia(neg: any, diaSemana: number): [number, number][] | null {
  const txt = semAcento(String(neg?.contexto?.horario || ''))
  const hm = String.raw`(\d{1,2})h(\d{2})?\s*(?:as|a|ate|-)\s*(\d{1,2})h(\d{2})?`
  const faixas = (inicio: string) => {
    const t = txt.match(new RegExp(inicio + String.raw`[^;.]*`))?.[0]
    if (!t || /fechad/.test(t)) return []
    return [...t.matchAll(new RegExp(hm, 'g'))].map(m => [+m[1] * 60 + (+m[2] || 0), +m[3] * 60 + (+m[4] || 0)] as [number, number])
  }
  const semana = faixas('segunda a sexta')
  if (!semana.length) return null
  if (diaSemana === 0) return faixas('domingo')
  if (diaSemana === 6) return faixas('sabado')
  return semana
}
// o último momento em que a lotérica está aberta até `limite` (olha até 4 dias pra trás). null = não deu pra saber
export function ultimoAbertoAte(neg: any, limite: Date): Date | null {
  for (let n = 0; n <= 4; n++) {
    const d = new Date(limite.getTime() - n * 86400e3), iso = dataBR(d)
    const fs = faixasDoDia(neg, diaSemanaBR(d))
    if (fs === null) return null
    let melhor: Date | null = null
    for (const [a, b] of fs) {
      const abre = emBR(iso, a), fecha = emBR(iso, b)
      if (abre >= limite) continue
      const fim = fecha < limite ? fecha : limite
      if (!melhor || fim > melhor) melhor = fim
    }
    if (melhor) return melhor
  }
  return null
}
export type Janela = { inicio: string; fim: string; sorteio: string; motivo: string; horas: number }
export function janelaDoAnuncio(neg: any, dataSorteioISO: string, agora = new Date()): Janela {
  const sorteio = emBR(dataSorteioISO, horaDoSorteio(neg, dataSorteioISO) * 60)
  const menos4 = new Date(sorteio.getTime() - 4 * H)
  const fechou = ultimoAbertoAte(neg, menos4)
  const fim = fechou && fechou < menos4 ? fechou : menos4
  const motivo = !fechou ? '4 h antes do sorteio (o horário da loja não está no cadastro)'
    : fechou < menos4 ? `a lotérica fecha antes (${SEMANA[diaSemanaBR(fechou)]} às ${isoBR(fechou).slice(11, 16)})` : '4 h antes do sorteio (a lotérica ainda está aberta)'
  // começa 15 min depois da escolha (tempo de a Meta revisar)
  const inicio = new Date(Math.ceil((agora.getTime() + 15 * 60e3) / (15 * 60e3)) * 15 * 60e3)
  return { inicio: isoBR(inicio), fim: isoBR(fim), sorteio: isoBR(sorteio), motivo, horas: Math.round((fim.getTime() - inicio.getTime()) / H * 10) / 10 }
}

// ---------------------------------------------------------------- 3) a escolha
export type Candidato = {
  api: string; nome: string; cor: string; concurso: number; dataSorteio: string; acumulado: boolean; estimado: number
  mediana: number; razao: number; percentil: number; baseFonte: 'espelho' | 'fixa'; nota: number; porque: string
  bolaoHoje: boolean | null; jaFezBolao: boolean | null; janela: Janela
}
const ehVirada = (c: Concurso, dataISO: string) => /virada/i.test(c.nome) || (c.api === 'megasena' && /-12-31$|-01-01$/.test(dataISO))

// os jogos dos bolões de hoje (lista da Amanda) e dos últimos 30 dias
async function boloesDoNegocio(neg: any, agora: Date) {
  const evs = await db.lista('eventos', { negocio_id: neg.id, tipo: 'boloes_do_dia' }, { ordem: 'criado_em', desc: true, limite: 300 }).catch(() => [] as any[])
  const hoje = dataBR(agora), desde = dataBR(new Date(agora.getTime() - 30 * 86400e3))
  const jogos = (es: any[]) => new Set(es.flatMap((e: any) => (e.detalhe?.itens || []).filter((i: any) => !i.esgotado).map((i: any) => soLetras(i.jogo))))
  const deHoje = evs.filter((e: any) => e.detalhe?.data === hoje)
  return { temListaHoje: deHoje.length > 0, hoje: jogos(deHoje), mes: jogos(evs.filter((e: any) => String(e.detalhe?.data || '') >= desde)) }
}

// 11/12: opc.video = a escolha do modo vídeo (premio-video.ts): só os jogos com 2 a 4 dias entre sorteios (os diários não dão
// tempo de gravar), o sorteio entre min_horas (44) e `dias` (4) à frente, sem olhar a lista de bolões de hoje (quem confirma o
// bolão é a lotérica, antes de gravar) e sem a regra de horas de anúncio (o prazo do vídeo é calculado lá)
export const JOGOS_VIDEO = ['megasena', 'maismilionaria', 'timemania', 'duplasena']
export async function escolhePremio(neg: any, agora = new Date(), opc: { concursos?: Concurso[]; video?: boolean } = {}) {
  const c0 = cfg(neg), dias = Number(c0.dias || (opc.video ? 4 : 3)), minHoras = Number(c0.min_horas || (opc.video ? 44 : 3))
  const concursos = opc.concursos || await concursosCaixa()
  if (!concursos.length) throw new Error('o site da Caixa não respondeu')
  const hist = await historicoDosJogos(concursos.map(c => c.api), agora)
  const bol = await boloesDoNegocio(neg, agora)
  const fora: { jogo: string; motivo: string }[] = [], avisos: string[] = []
  const cands: Candidato[] = []
  for (const c of concursos) {
    const dataISO = deCaixa(c.dataProximoConcurso)
    if (!dataISO || !c.valorEstimadoProximoConcurso) { fora.push({ jogo: c.nome, motivo: 'sem próximo concurso' }); continue }
    if (ehVirada(c, dataISO)) { fora.push({ jogo: c.nome, motivo: 'Mega da Virada tem campanha própria' }); continue }
    if (Array.isArray(c0.excluir) && c0.excluir.includes(c.api)) { fora.push({ jogo: c.nome, motivo: 'excluído no cadastro' }); continue }
    if (opc.video && !JOGOS_VIDEO.includes(c.api)) { fora.push({ jogo: c.nome, motivo: 'sorteio todo dia: não dá tempo de gravar e rodar o vídeo' }); continue }
    if (Array.isArray(c0.jogos) && c0.jogos.length && !c0.jogos.includes(c.api)) { fora.push({ jogo: c.nome, motivo: opc.video ? 'jogo fora da lista do modo vídeo (cadastro)' : 'a lotérica não vende bolão desse jogo (cadastro)' }); continue }
    const janela = janelaDoAnuncio(neg, dataISO, agora)
    const sorteio = new Date(janela.sorteio)
    // 07/12: o espelho às vezes está 1 concurso atrasado (mostra o prêmio de um sorteio que já passou). Sorteio no passado = fora
    if (sorteio <= agora) { fora.push({ jogo: c.nome, motivo: 'o sorteio desse concurso já passou (dado atrasado)' }); continue }
    if (sorteio.getTime() - agora.getTime() > dias * 86400e3 + 12 * H) { fora.push({ jogo: c.nome, motivo: `sorteio depois de ${dias} dias` }); continue }
    if (opc.video) {
      const ate = Math.round((sorteio.getTime() - agora.getTime()) / H)
      if (ate < minHoras) { fora.push({ jogo: c.nome, motivo: `sorteio daqui a ${ate} h (o vídeo precisa de pelo menos ${minHoras} h)` }); continue }
      if (janela.horas <= 0) { fora.push({ jogo: c.nome, motivo: 'a lotérica já fecha antes do sorteio' }); continue }
    } else if (janela.horas < minHoras) { fora.push({ jogo: c.nome, motivo: `sobra pouco tempo de anúncio (${janela.horas} h)` }); continue }
    const h = hist[c.api] || { valores: [], fonte: 'fixa' as const, concursos: 0 }
    const med = mediana(h.valores) || c.valorEstimadoProximoConcurso
    const razao = c.valorEstimadoProximoConcurso / med, pct = percentil(h, c.valorEstimadoProximoConcurso)
    const so = soLetras(c.nome)
    // no modo vídeo a lista de HOJE não vale (o sorteio é daqui a 2 a 4 dias): quem confirma o bolão é a lotérica
    const bolaoHoje = bol.temListaHoje && !opc.video ? bol.hoje.has(so) : null
    const jaFezBolao = bol.mes.size ? bol.mes.has(so) : null
    // 07/12 (Guto: "confirme que tem os bolões anunciados"): com so_com_bolao, só anuncia jogo que está na lista de bolões de hoje
    if (c0.so_com_bolao && !opc.video && bolaoHoje !== true) { fora.push({ jogo: c.nome, motivo: bolaoHoje === null ? 'a lista de bolões de hoje ainda não chegou' : 'não tem bolão desse jogo na lista de hoje' }); continue }
    // A NOTA (0 a 10). Pesos escolhidos em 07/12 (ajustáveis):
    //   5 pontos: fora da curva = percentil do prêmio de hoje nos últimos 2 anos daquele jogo
    //   3 pontos: tamanho do prêmio (R$ 1 milhão = 0, R$ 100 milhões ou mais = 3, em escala de log): prêmio grande chama mais
    //   2 pontos: quantas vezes o normal (até 5x)
    //   +0,5 se acumulou; +0,7 se tem bolão desse jogo na lista de hoje; -1 se a lista de hoje chegou e não tem esse jogo
    let nota = 5 * pct + 3 * Math.max(0, Math.min(1, Math.log10(c.valorEstimadoProximoConcurso / 1e6) / 2)) + 2 * Math.min(razao, 5) / 5 + (c.acumulado ? 0.5 : 0)
    if (bolaoHoje === true) nota += 0.7
    if (bolaoHoje === false) nota -= 1
    nota = Math.round(Math.max(0, Math.min(10, nota)) * 10) / 10
    const quando = `${SEMANA[new Date(dataISO + 'T12:00:00Z').getUTCDay()]}, ${ddmm(dataISO)}, ${janela.sorteio.slice(11, 13)}h`
    const porque = `${c.nome}${c.acumulado ? ' acumulada' : ''} com prêmio estimado de ${valorCurto(c.valorEstimadoProximoConcurso)}, ${razao >= 1 ? razao.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' vezes o normal' : 'abaixo do normal'} do jogo (${valorCurto(med)})${h.fonte === 'espelho' ? ` e maior que ${Math.round(pct * 100)}% dos prêmios dos últimos 2 anos` : ''}; sorteio ${quando}.`
    cands.push({ api: c.api, nome: c.nome, cor: c.cor, concurso: c.numeroProximo || c.numero + 1, dataSorteio: dataISO, acumulado: c.acumulado, estimado: c.valorEstimadoProximoConcurso,
      mediana: med, razao: Math.round(razao * 100) / 100, percentil: Math.round(pct * 100) / 100, baseFonte: h.fonte, nota, porque, bolaoHoje, jaFezBolao, janela })
  }
  cands.sort((a, b) => b.nota - a.nota || b.estimado - a.estimado)
  const top = cands.slice(0, 3)
  // avisos pra Amanda (só devolve; não manda nada na Fase 1)
  const p = top[0]
  if (p) {
    if (!bol.temListaHoje) avisos.push(`Amanda: a lista de bolões de hoje ainda não chegou. O prêmio da vez é ${p.nome} (${valorCurto(p.estimado)}, sorteio ${ddmm(p.dataSorteio)}): tem bolão dele hoje?`)
    else if (p.bolaoHoje === false) avisos.push(`Amanda: o prêmio da vez é ${p.nome} (${valorCurto(p.estimado)}, sorteio ${ddmm(p.dataSorteio)}) e não tem bolão dele na lista de hoje. Dá pra montar um? Se não der, o anúncio leva pros bolões que tiver.`)
    if (p.jaFezBolao === false) avisos.push(`Nos últimos 30 dias a loja não mandou nenhum bolão de ${p.nome}: confirmar se vende bolão desse jogo (se não vender, pôr em meta.premio_da_vez.excluir).`)
  }
  const hists = Object.fromEntries(Object.entries(hist).map(([k, v]) => [k, { fonte: v.fonte, concursos: v.concursos, mediana: mediana(v.valores) }]))
  return { agora: isoBR(agora), top, todos: cands, fora, avisos, listaHoje: bol.temListaHoje, bases: hists }
}

// ---------------------------------------------------------------- 4) os textos
const PROIBIDO = /\bganh\w*|mud\w* (de |a |sua )?vida|\bchances?\b|\bcerteza\b|mais sai|garantid\w*|aumenta/i
export function linkDoAnuncio(neg: any, c: Pick<Candidato, 'api' | 'concurso'> & { dataSorteio?: string }) {
  const base = String(neg?.meta?.anuncio?.site || 'https://lotericadozart.com.br/bolao/').split('?')[0]
  // 07/12 (Guto): ?premio=<jogo>-<concurso> faz o site /bolao montar a mensagem do WhatsApp com o código #PREMIO-<JOGO>-<CONCURSO>,
  // e a Maia reconhece de qual anúncio a pessoa veio (lib/maia/premio-codigo.ts). &sorteio=DD-MM entra na mensagem
  const sorteio = c.dataSorteio ? `&sorteio=${c.dataSorteio.slice(8, 10)}-${c.dataSorteio.slice(5, 7)}` : ''
  return `${base}?premio=${c.api}-${c.concurso}${sorteio}&utm_source=meta&utm_medium=pago&utm_campaign=premio-da-vez&utm_content=${c.api}-${c.concurso}`
}
// "hoje" só quando o anúncio inteiro roda no dia do sorteio; senão o dia da semana (o anúncio de véspera continua certo no dia)
function quandoTexto(c: Candidato) {
  const d = c.dataSorteio
  const mesmoDia = c.janela.inicio.slice(0, 10) === d && c.janela.fim.slice(0, 10) === d
  return mesmoDia ? `hoje, ${SEMANA[new Date(d + 'T12:00:00Z').getUTCDay()]}, ${ddmm(d)}` : `${SEMANA[new Date(d + 'T12:00:00Z').getUTCDay()]}, ${ddmm(d)}`
}
export function textosDoAnuncio(neg: any, c: Candidato) {
  const local = `${neg?.nome || 'Lotérica do Zart'}, em ${neg?.cidade || 'Estrela'}`
  const v = valorCurto(c.estimado), q = quandoTexto(c)
  const opcoes = [
    `${c.acumulado ? `A ${c.nome} acumulou e está` : `A ${c.nome} está`} com prêmio estimado de ${v} para o sorteio de ${q}. Na ${local}, você participa com uma cota de bolão. Confira os bolões disponíveis. Somente para maiores de 18 anos.`,
    `${c.nome}: prêmio estimado de ${v}, sorteio ${q}. Confira os bolões da ${local}, e escolha a sua cota. Somente para maiores de 18 anos.`,
  ]
  const titulo = c.acumulado ? `${c.nome} acumulada: ${v}` : `${c.nome}: prêmio estimado de ${v}`
  const descricao = `Bolões na ${local}`
  for (const t of [...opcoes, titulo, descricao]) if (PROIBIDO.test(t)) throw new Error('texto com palavra proibida: ' + t)
  return { opcoes, titulo, descricao, link: linkDoAnuncio(neg, c), cta: 'LEARN_MORE' }
}

// ---------------------------------------------------------------- 5) as imagens
// Foto: SEMPRE foto real da loja (fachada, balcão, equipe). Nada de foto de IA, nada de nota de dinheiro (derruba o anúncio).
export type Foto = { buf: Buffer; layout: 'fachada' | 'balcao'; posicao?: string }
export type Formato = 'feed' | 'stories'
const TAM: Record<Formato, [number, number]> = { feed: [1080, 1350], stories: [1080, 1920] }
const AZUL = '#0b1f5c', LARANJA = '#ff6a00', CINZA = '#5a6275'
async function recorta(buf: Buffer, w: number, h: number, posicao = 'centre') {
  const b = await sharp(buf).rotate().resize(w, h, { fit: 'cover', position: posicao as any }).jpeg({ quality: 86 }).toBuffer()
  return 'data:image/jpeg;base64,' + b.toString('base64')
}
async function paraPng(svg: string, w: number, h: number) {
  return sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${svg}</svg>`)).png().toBuffer()
}
async function seloIdade(cx: number, cy: number, r = 50) {
  return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${AZUL}" stroke="#ffffff" stroke-width="5"/>` + await texto('18+', cx, cy + r * 0.27, r * 0.74, '#ffffff', 'extrabold', 'meio')
}
// o bloco do prêmio: [Acumulou] / NOME DO JOGO / prêmio estimado / R$ X / sorteio dia, dd/mm. Devolve a altura usada
async function blocoPremio(c: Candidato, x: number, y: number, w: number, k: ReturnType<typeof corDoJogo>, escala = 1) {
  let s = '', yy = y
  if (c.acumulado) {
    const pw = 330 * escala, ph = 66 * escala
    s += `<rect x="${x + w / 2 - pw / 2}" y="${yy}" width="${pw}" height="${ph}" rx="${ph / 2}" fill="#ffffff"/>` + await texto('ACUMULOU', x + w / 2, yy + ph * 0.7, 40 * escala, k.forte || k.fundo, 'extrabold', 'meio', pw - 30)
    yy += ph + 22 * escala
  }
  yy += 92 * escala; s += await texto(c.nome.toUpperCase(), x + w / 2, yy, 100 * escala, k.tinta, 'extrabold', 'meio', w - 60)
  yy += 62 * escala; s += await texto('prêmio estimado', x + w / 2, yy, 42 * escala, k.tinta, 'semibold', 'meio', w - 60)
  yy += 128 * escala; s += await texto(valorCurto(c.estimado), x + w / 2, yy, 128 * escala, k.tinta, 'extrabold', 'meio', w - 50)
  yy += 76 * escala; s += await texto(`sorteio ${quandoTexto(c)}`, x + w / 2, yy, 46 * escala, k.tinta, 'semibold', 'meio', w - 60)
  return { s, altura: yy - y + 30 * escala }
}

// Layout A (fachada): a foto da fachada em cima, o painel na cor do jogo embaixo e a faixa branca com "Bolões na Lotérica do Zart"
async function layoutFachada(neg: any, c: Candidato, foto: Foto, logo: string | null, f: Formato) {
  const [W, Hh] = TAM[f], k = corDoJogo(c.nome, neg)
  const fotoH = f === 'feed' ? 760 : 980, painelY = fotoH - 50, faixaY = f === 'feed' ? 1210 : 1500
  let s = `<rect width="${W}" height="${Hh}" fill="${k.fundo}"/>`
  s += `<image href="${await recorta(foto.buf, W, fotoH, foto.posicao || 'centre')}" x="0" y="0" width="${W}" height="${fotoH}" preserveAspectRatio="xMidYMid slice"/>`
  const topo = f === 'feed' ? 40 : 200   // nos stories o topo fica debaixo da barra do Instagram
  if (logo) s += `<rect x="40" y="${topo}" width="360" height="120" rx="26" fill="${AZUL}" fill-opacity="0.92"/><image href="${logo.replace(/^escuro:/, '')}" x="60" y="${topo + 14}" width="320" height="92" preserveAspectRatio="xMidYMid meet"/>`
  s += await seloIdade(W - 95, topo + 60)
  s += `<path d="M0 ${painelY + 50} Q0 ${painelY} 50 ${painelY} H${W - 50} Q${W} ${painelY} ${W} ${painelY + 50} V${Hh} H0 Z" fill="${k.fundo}"/>`
  const espaco = faixaY - painelY
  const b0 = await blocoPremio(c, 0, 0, W, k, f === 'feed' ? 0.86 : 1)
  const b = await blocoPremio(c, 0, painelY + Math.max(20, (espaco - b0.altura) / 2), W, k, f === 'feed' ? 0.86 : 1)
  s += b.s
  s += `<rect x="0" y="${faixaY}" width="${W}" height="${Hh - faixaY}" fill="#ffffff"/>`
  s += await texto(`Bolões na ${neg?.nome || 'Lotérica do Zart'}, ${neg?.cidade || 'Estrela'}`, W / 2, faixaY + 72, 48, AZUL, 'extrabold', 'meio', W - 80)
  s += await texto('Proibido para menores de 18 anos.', W / 2, faixaY + 122, 30, CINZA, 'semibold', 'meio', W - 80)
  return paraPng(s, W, Hh)
}
// Layout B (balcão): a foto da equipe atrás do balcão ocupando a peça, logo em cima, o cartão na cor do jogo e o selo laranja
async function layoutBalcao(neg: any, c: Candidato, foto: Foto, logo: string | null, f: Formato) {
  const [W, Hh] = TAM[f], k = corDoJogo(c.nome, neg)
  // nos stories a foto começa abaixo da faixa do logo (senão o logo cobre o rosto de quem está na foto)
  const fotoY = f === 'feed' ? 0 : 330, fotoH = f === 'feed' ? Hh : 1000
  let s = `<defs><linearGradient id="cima" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${AZUL}" stop-opacity="0.95"/><stop offset="1" stop-color="${AZUL}" stop-opacity="0"/></linearGradient>`
  s += `<linearGradient id="baixo" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${AZUL}" stop-opacity="0"/><stop offset="1" stop-color="${AZUL}" stop-opacity="0.96"/></linearGradient></defs>`
  s += `<rect width="${W}" height="${Hh}" fill="${AZUL}"/>`
  s += `<image href="${await recorta(foto.buf, W, fotoH, foto.posicao || 'north')}" x="0" y="${fotoY}" width="${W}" height="${fotoH}" preserveAspectRatio="xMidYMid slice"/>`
  const topo = f === 'feed' ? 0 : 140
  s += `<rect x="0" y="0" width="${W}" height="${f === 'feed' ? 260 : fotoY + 120}" fill="url(#cima)"/>`
  if (logo) s += `<image href="${logo.replace(/^escuro:/, '')}" x="${W / 2 - 230}" y="${topo + 30}" width="460" height="140" preserveAspectRatio="xMidYMid meet"/>`
  s += await seloIdade(W - 90, topo + 95, 46)
  const cartaoY = f === 'feed' ? 740 : 1130, rodapeY = f === 'feed' ? 1170 : 1520
  s += `<rect x="0" y="${cartaoY - 260}" width="${W}" height="${fotoY + fotoH - cartaoY + 260}" fill="url(#baixo)"/>`
  const b0 = await blocoPremio(c, 60, 0, W - 120, k, 0.78)
  s += `<rect x="60" y="${cartaoY}" width="${W - 120}" height="${b0.altura + 40}" rx="36" fill="${k.fundo}"${k.borda ? ` stroke="${k.borda}" stroke-width="5"` : ' stroke="#ffffff" stroke-width="4"'}/>`
  s += (await blocoPremio(c, 60, cartaoY + 26, W - 120, k, 0.78)).s
  const py = Math.min(Hh - 175, Math.max(rodapeY, cartaoY + b0.altura + 64))
  s += `<rect x="90" y="${py}" width="${W - 180}" height="92" rx="46" fill="${LARANJA}"/>`
  s += await texto(`Bolões na ${neg?.nome || 'Lotérica do Zart'}, ${neg?.cidade || 'Estrela'}`, W / 2, py + 61, 40, '#ffffff', 'bold', 'meio', W - 240)
  s += await texto('Proibido para menores de 18 anos.', W / 2, py + 136, 30, '#ffffff', 'semibold', 'meio', W - 120)
  return paraPng(s, W, Hh)
}
export type Imagem = { layout: 'A' | 'B'; formato: Formato; png: Buffer }
export async function geraImagens(neg: any, c: Candidato, fotos: Foto[], opc: { logo?: string | null } = {}): Promise<Imagem[]> {
  const fachada = fotos.find(f => f.layout === 'fachada'), balcao = fotos.find(f => f.layout === 'balcao')
  if (!fachada && !balcao) throw new Error('sem foto real da loja (meta.premio_da_vez.fotos): o anúncio não sai sem ela')
  const logo = opc.logo !== undefined ? opc.logo : await logoDataUri(neg)
  const out: Imagem[] = []
  for (const formato of ['feed', 'stories'] as Formato[]) {
    if (fachada) out.push({ layout: 'A', formato, png: await layoutFachada(neg, c, fachada, logo, formato) })
    if (balcao) out.push({ layout: 'B', formato, png: await layoutBalcao(neg, c, balcao, logo, formato) })
  }
  return out
}
// as fotos guardadas no armazenamento da Maia (meta.premio_da_vez.fotos)
export async function fotosDoNegocio(neg: any): Promise<Foto[]> {
  const lista: any[] = Array.isArray(cfg(neg).fotos) ? cfg(neg).fotos : []
  const out: Foto[] = []
  for (const f of lista) { try { out.push({ buf: await db.baixa(f.caminho), layout: f.layout === 'balcao' ? 'balcao' : 'fachada', posicao: f.posicao }) } catch { /* foto sumiu: segue com as outras */ } }
  return out
}

// ---------------------------------------------------------------- 6) a publicação na Meta (seco = só diz o que faria)
const NOME_CAMPANHA = (neg: any) => `MAIA · ${String(neg?.nome || '').replace(/^Lotérica do /, '') || 'Zart'} · Prêmio da vez`
const CAMPANHA_BASE_PADRAO = '120251505286900484'   // a campanha de Vendas de 04/12 (Zart), de onde vem a segmentação
// a segmentação da campanha atual, só com Facebook e Instagram (regra desde 17/11: nada de Audience Network, Messenger, Threads)
export function segmentacaoSoFbIg(t: any) {
  const x = { ...(t || {}) }
  delete x.audience_network_positions; delete x.messenger_positions; delete x.threads_positions
  x.publisher_platforms = ['facebook', 'instagram']
  if (Array.isArray(x.facebook_positions)) x.facebook_positions = x.facebook_positions.filter((p: string) => p !== 'marketplace' || true)
  x.age_min = Math.max(18, Number(x.age_min || 18))
  return x
}
type ImagemGuardada = { layout: 'A' | 'B'; formato: Formato; caminho?: string; png?: Buffer }
// 11/12: opc.video = o vídeo gravado pela lotérica (modo vídeo, premio-video.ts): sai UM anúncio com o vídeo (9x16, legendado
// pela oficina) no lugar dos 2 de imagem. Mesma campanha, mesmo público, mesmo fim (4 h antes do sorteio), mesmo link ?premio=
export async function publicaPremio(neg: any, c: Candidato, imagens: ImagemGuardada[], opc: { seco?: boolean; verba_dia?: number; por?: string; video?: { caminho: string; legendado?: boolean } } = {}) {
  const { escreveMeta: post, leMeta: get, contaAct, metaReal, capaDoVideo } = await import('./meta')
  const { verbaAcimaDoTeto } = await import('./limites')
  const c0 = cfg(neg)
  const seco = opc.seco ?? c0.seco !== false
  const conta = neg?.meta?.ad_account_id, pagina = neg?.meta?.page_id, pixel = String(neg?.meta?.pixel_site || '')
  if (!conta || !pagina) throw new Error('falta a conta de anúncio ou a página do negócio')
  const verba = Number(opc.verba_dia || c0.verba_dia || 15)
  const acima = verbaAcimaDoTeto(neg, verba)
  if (acima) throw new Error(acima)
  const t = textosDoAnuncio(neg, c)
  const nomeCamp = NOME_CAMPANHA(neg), nomeConj = `Prêmio da vez · ${c.nome} ${c.concurso}`
  const base = String(c0.campanha_base || (await db.lista('campanhas', { negocio_id: neg.id, status: 'ativa' }).catch(() => [] as any[])).find((x: any) => !x.publico?.premio_da_vez)?.meta_campaign_id || CAMPANHA_BASE_PADRAO)
  const anteriores = (await db.lista('campanhas', { negocio_id: neg.id }).catch(() => [] as any[])).filter((x: any) => x.publico?.premio_da_vez && x.status === 'ativa' && x.publico.premio_da_vez.chave !== `${c.api}-${c.concurso}`)
  const campExistente = (await db.lista('campanhas', { negocio_id: neg.id }).catch(() => [] as any[])).find((x: any) => x.publico?.premio_da_vez && x.meta_campaign_id)?.meta_campaign_id || c0.campanha_meta_id || null
  // os 2 anúncios: layout A com o texto 1 e layout B com o texto 2 (vira um teste A/B natural). Cada anúncio leva a imagem do feed
  // E a dos stories/reels, separadas por posicionamento (asset_customization_rules)
  const anuncios = (['A', 'B'] as const).map((l, i) => ({ layout: l, texto: t.opcoes[i] || t.opcoes[0], feed: imagens.find(m => m.layout === l && m.formato === 'feed'), stories: imagens.find(m => m.layout === l && m.formato === 'stories') })).filter(a => a.feed && a.stories)
  const conjunto = (camp: string, targeting: any, promoted: any, otimiza: string) => ({
    name: nomeConj, campaign_id: camp, status: 'ACTIVE', daily_budget: Math.round(verba * 100), billing_event: 'IMPRESSIONS',
    destination_type: 'WEBSITE', bid_strategy: 'LOWEST_COST_WITHOUT_CAP', optimization_goal: otimiza, promoted_object: promoted,
    start_time: c.janela.inicio, end_time: c.janela.fim, targeting,
  })
  const criativo = (nome: string, texto: string, hFeed: string, hStories: string) => ({
    name: nome,
    object_story_spec: { page_id: pagina, ...(neg?.meta?.ig_id ? { instagram_user_id: String(neg.meta.ig_id) } : {}) },   // 07/12: a Meta exige o Instagram no anúncio
    asset_feed_spec: {
      images: [{ hash: hFeed, adlabels: [{ name: 'feed' }] }, { hash: hStories, adlabels: [{ name: 'vertical' }] }],
      bodies: [{ text: texto }], titles: [{ text: t.titulo }], descriptions: [{ text: t.descricao }],
      link_urls: [{ website_url: t.link }], call_to_action_types: [t.cta], ad_formats: ['SINGLE_IMAGE'], optimization_type: 'PLACEMENT',
      asset_customization_rules: [
        { customization_spec: { publisher_platforms: ['facebook', 'instagram'], facebook_positions: ['feed', 'video_feeds', 'search', 'profile_feed'], instagram_positions: ['stream', 'explore', 'explore_home', 'profile_feed'] }, image_label: { name: 'feed' }, priority: 1 },
        { customization_spec: { publisher_platforms: ['facebook', 'instagram'], facebook_positions: ['story', 'facebook_reels'], instagram_positions: ['story', 'reels'] }, image_label: { name: 'vertical' }, priority: 2 },
      ],
    },
  })

  // o anúncio em vídeo (modo vídeo): o texto 1, o título, a descrição e o link do /bolao com ?premio=<jogo>-<concurso>
  const criativoVideo = (nome: string, video_id: string, capa: string | null) => ({
    name: nome,
    object_story_spec: {
      page_id: pagina, ...(neg?.meta?.ig_id ? { instagram_user_id: String(neg.meta.ig_id) } : {}),
      video_data: { video_id, ...(capa ? { image_url: capa } : {}), message: t.opcoes[0], title: t.titulo, link_description: t.descricao, call_to_action: { type: t.cta, value: { link: t.link } } },
    },
  })

  if (seco) {
    // FASE 1: não chama a Meta (nem pra ler). Devolve o passo a passo com o que seria enviado
    const tgt = '(copiada do conjunto ativo da campanha ' + base + ', com publisher_platforms = facebook e instagram)'
    if (opc.video) {
      return {
        seco: true, meta_real: metaReal(), conta, verba_dia: verba, video: opc.video.caminho,
        passos: [
          `1. Ler o conjunto ativo da campanha ${base} (segmentação, pixel e evento otimizado)`,
          campExistente ? `2. Usar a campanha ${campExistente}` : `2. Criar a campanha "${nomeCamp}" (objetivo OUTCOME_SALES, ativa, sem categoria especial)`,
          `3. Criar o conjunto "${nomeConj}" com R$ ${verba}/dia, de ${c.janela.inicio} até ${c.janela.fim} (4 h antes do sorteio ou quando a loja fecha), só Facebook e Instagram`,
          `4. Subir o vídeo ${opc.video.legendado === false ? '(como veio, SEM legenda)' : '(9x16, legenda palavra por palavra e selo 18+)'} e criar 1 anúncio com ele`,
          ...anteriores.map((a: any) => `5. Pausar o conjunto do prêmio anterior: ${a.nome} (${a.meta_adset_id})`),
          `6. Registrar em maia_campanhas (publico.premio_da_vez) e no evento premio_da_vez_publicado`,
        ],
        campanha: campExistente ? { usa: campExistente } : { name: nomeCamp, objective: 'OUTCOME_SALES', status: 'ACTIVE', special_ad_categories: [], is_adset_budget_sharing_enabled: false },
        conjunto: conjunto(campExistente || '<campanha nova>', tgt, /^\d{6,}$/.test(pixel) ? { pixel_id: pixel, custom_event_type: '(o mesmo do conjunto base; hoje INITIATED_CHECKOUT)' } : '(o mesmo do conjunto base)', '(o mesmo do conjunto base; hoje OFFSITE_CONVERSIONS)'),
        anuncios: [{ nome: `${nomeConj} · vídeo`, ...criativoVideo(`${nomeConj} · vídeo`, '<id do vídeo na Meta>', '<capa: a miniatura que a Meta gera>') }],
        pausar: anteriores.map((a: any) => a.meta_adset_id),
      }
    }
    return {
      seco: true, meta_real: metaReal(), conta, verba_dia: verba,
      passos: [
        `1. Ler o conjunto ativo da campanha ${base} (segmentação, pixel e evento otimizado)`,
        campExistente ? `2. Usar a campanha ${campExistente}` : `2. Criar a campanha "${nomeCamp}" (objetivo OUTCOME_SALES, ativa, sem categoria especial)`,
        `3. Criar o conjunto "${nomeConj}" com R$ ${verba}/dia, de ${c.janela.inicio} até ${c.janela.fim}`,
        `4. Subir ${anuncios.length * 2} imagens e criar ${anuncios.length} anúncios (layout A e B, cada um com a versão do feed e a dos stories)`,
        ...anteriores.map((a: any) => `5. Pausar o conjunto do prêmio anterior: ${a.nome} (${a.meta_adset_id})`),
        `6. Registrar em maia_campanhas (publico.premio_da_vez) e no evento premio_da_vez_publicado`,
      ],
      campanha: campExistente ? { usa: campExistente } : { name: nomeCamp, objective: 'OUTCOME_SALES', status: 'ACTIVE', special_ad_categories: [], is_adset_budget_sharing_enabled: false },
      conjunto: conjunto(campExistente || '<campanha nova>', tgt, /^\d{6,}$/.test(pixel) ? { pixel_id: pixel, custom_event_type: '(o mesmo do conjunto base; hoje INITIATED_CHECKOUT)' } : '(o mesmo do conjunto base)', '(o mesmo do conjunto base; hoje OFFSITE_CONVERSIONS)'),
      anuncios: anuncios.map(a => ({ nome: `${nomeConj} · layout ${a.layout}`, texto: a.texto, titulo: t.titulo, descricao: t.descricao, link: t.link, imagens: [a.feed!.caminho || 'feed', a.stories!.caminho || 'stories'] })),
      pausar: anteriores.map((a: any) => a.meta_adset_id),
    }
  }

  // ---- de verdade (só com seco = false; sem MAIA_META_REAL=1 o post de meta.ts ainda simula)
  const conjs: any = await get(`${base}/adsets`, { fields: 'id,name,status,effective_status,targeting,promoted_object,optimization_goal,billing_event,destination_type', limit: '25' })
  const b = (conjs.data || []).find((x: any) => x.effective_status === 'ACTIVE') || (conjs.data || [])[0]
  if (!b?.targeting) throw new Error('não consegui ler a segmentação da campanha base ' + base)
  const targeting = segmentacaoSoFbIg(b.targeting)
  // 07/12: uma rodada que falhou no meio já criou a campanha na Meta: reaproveita pelo nome em vez de criar outra
  const campMeta = campExistente ? null : ((await get(`${contaAct(conta)}/campaigns`, { fields: 'id,name,effective_status', limit: '50' }).catch(() => ({ data: [] }))).data || []).find((x: any) => x.name === nomeCamp && !['DELETED', 'ARCHIVED'].includes(x.effective_status))?.id
  const camp = campExistente || campMeta || (await post(`${contaAct(conta)}/campaigns`, { name: nomeCamp, objective: 'OUTCOME_SALES', status: 'ACTIVE', special_ad_categories: [], is_adset_budget_sharing_enabled: false })).id
  const conj = await post(`${contaAct(conta)}/adsets`, conjunto(camp, targeting, b.promoted_object, b.optimization_goal || 'OFFSITE_CONVERSIONS'))
  const adIds: string[] = []
  try {
    if (opc.video) {
      // o vídeo vai pelo link assinado (a Meta baixa); a capa é a miniatura que a Meta gera (até ~90 s), senão a foto da fachada
      const v: any = await post(`${contaAct(conta)}/advideos`, { file_url: await db.link(opc.video.caminho, 2 * 86400), name: nomeConj })
      let capa = await capaDoVideo(opc.video.caminho, v.id)
      if (!capa && metaReal()) {
        const f = (Array.isArray(c0.fotos) ? c0.fotos : []).find((x: any) => x?.layout === 'fachada') || (c0.fotos || [])[0]
        capa = f?.caminho ? await db.link(f.caminho, 2 * 86400) : null
        if (!capa) throw new Error('a Meta não gerou a capa do vídeo e não tem foto da loja pra usar de capa')
      }
      const cr = await post(`${contaAct(conta)}/adcreatives`, criativoVideo(`${nomeConj} · vídeo`, v.id, capa))
      const ad = await post(`${contaAct(conta)}/ads`, { name: `${nomeConj} · vídeo`, adset_id: conj.id, creative: { creative_id: cr.id }, status: 'ACTIVE' })
      adIds.push(ad.id)
    }
    for (const a of opc.video ? [] : anuncios) {
      const hash = async (m: ImagemGuardada) => {
        const buf = m.png || (m.caminho ? await db.baixa(m.caminho) : null)
        if (!buf) throw new Error('imagem sumiu: ' + (m.caminho || a.layout))
        const r: any = await post(`${contaAct(conta)}/adimages`, { bytes: buf.toString('base64') })
        return r.images ? (Object.values(r.images)[0] as any)?.hash : 'sim_hash'
      }
      const cr = await post(`${contaAct(conta)}/adcreatives`, criativo(`${nomeConj} · ${a.layout}`, a.texto, await hash(a.feed!), await hash(a.stories!)))
      const ad = await post(`${contaAct(conta)}/ads`, { name: `${nomeConj} · layout ${a.layout}`, adset_id: conj.id, creative: { creative_id: cr.id }, status: 'ACTIVE' })
      adIds.push(ad.id)
    }
  } catch (e) { await post(conj.id, { status: 'PAUSED' }).catch(() => null); throw e }   // deu erro no meio: o conjunto não fica rodando sem anúncio certo
  // o prêmio mudou: pausa o anterior
  for (const a of anteriores) {
    await post(a.meta_adset_id, { status: 'PAUSED' }).catch(() => null)
    await db.atualiza('campanhas', { id: a.id }, { status: 'pausada' }).catch(() => null)
  }
  const linha = await db.insere('campanhas', {
    negocio_id: neg.id, nome: `${nomeCamp} · ${c.nome} ${c.concurso}`, status: 'ativa', verba_dia: verba,
    publico: { premio_da_vez: { chave: `${c.api}-${c.concurso}`, jogo: c.nome, concurso: c.concurso, estimado: c.estimado, sorteio: c.janela.sorteio, inicio: c.janela.inicio, fim: c.janela.fim, nota: c.nota, ...(opc.video ? { video: opc.video.caminho } : {}) }, site: t.link, base },
    peca_ids: [], meta_campaign_id: camp, meta_adset_id: conj.id, meta_ad_ids: adIds, simulada: !metaReal(),
  })
  await db.evento('premio_da_vez_publicado', neg.id, { campanha: linha.id, chave: `${c.api}-${c.concurso}`, pausados: anteriores.map((a: any) => a.id), por: opc.por || 'rotina', simulada: !metaReal() })
  return { seco: false, campanha: linha, meta_campaign_id: camp, meta_adset_id: conj.id, ads: adIds, pausados: anteriores.length }
}

// ---------------------------------------------------------------- 7) aprovação no WhatsApp (mesmo jeito dos stories) e rotina
export async function pedeAprovacaoPremio(neg: any, ev: any) {
  const { conversaDaOperacao, mandaImagem, mandaBotoes } = await import('./canal')
  const cv = await conversaDaOperacao(neg)
  const d = ev.detalhe
  for (const im of (d.imagens || []).filter((m: any) => m.formato === 'feed')) await mandaImagem(cv, (await db.link(im.caminho, 3 * 86400))!, '')
  await mandaBotoes(cv, `Anúncio do prêmio da vez: ${d.jogo} ${valorCurto(d.estimado)}, sorteio ${ddmm(d.dataSorteio)}. Roda de ${d.janela.inicio.slice(8, 10)}/${d.janela.inicio.slice(5, 7)} ${d.janela.inicio.slice(11, 16)} até ${d.janela.fim.slice(8, 10)}/${d.janela.fim.slice(5, 7)} ${d.janela.fim.slice(11, 16)}, R$ ${d.verba_dia}/dia. Vocês têm bolão desse jogo pra vender? Se tiver, posso pôr no ar?`,
    [{ id: `premio:${ev.id}:sim`, titulo: 'Tem, pode rodar' }, { id: `premio:${ev.id}:nao`, titulo: 'Não tem' }])
  return { pediu: true, evento: ev.id }
}
export async function respostaPremio(neg: any, cv: any, evento_id: string, sim: boolean) {
  const { mandaTexto, avisaEquipe } = await import('./canal')
  const ev = await db.um('eventos', { id: evento_id, tipo: 'premio_da_vez' })
  if (!ev || ev.negocio_id !== neg.id) return null
  if (ev.detalhe?.status !== 'aguardando') { await mandaTexto(cv, 'Esse anúncio já foi resolvido (ou foi trocado por um prêmio mais novo).'); return { ja: true } }
  if (!sim) { await db.atualiza('eventos', { id: ev.id }, { detalhe: { ...ev.detalhe, status: 'descartado' } }); await mandaTexto(cv, 'Tá bem, esse não vai pro ar.'); return { descartado: true } }
  try {
    const r: any = await publicaPremio(neg, ev.detalhe.candidato, ev.detalhe.imagens, { por: 'aprovado_whatsapp' })
    await db.atualiza('eventos', { id: ev.id }, { detalhe: { ...ev.detalhe, status: r.seco ? 'simulado' : 'no_ar', publicacao: r.seco ? { passos: r.passos } : { campanha: r.campanha?.id } } })
    await mandaTexto(cv, r.seco ? 'Aprovado. O teste ainda está em simulação: nada foi pro ar.' : 'No ar. Roda até o horário combinado e para sozinho.')
    return r
  } catch (e: any) {
    await mandaTexto(cv, 'Não consegui subir agora. A equipe já foi avisada e resolve.')
    await avisaEquipe('prêmio da vez não subiu', `${neg.nome}: ${String(e?.message || e).slice(0, 200)}`, neg.id).catch(() => null)
    return { erro: String(e?.message || e) }
  }
}

// 07/12: baixa a verba da campanha base (a da Virada) quando o prêmio da vez entra, pra dividir a verba do cliente.
// Vê onde está a verba (na campanha ou no único conjunto ativo) e põe meta.premio_da_vez.verba_base. Marca verba_base_feita pra não repetir.
async function baixaVerbaBase(neg: any) {
  const { escreveMeta: post, leMeta: get, metaReal } = await import('./meta')
  const c0 = cfg(neg), alvo = Number(c0.verba_base || 0)
  if (!alvo || c0.verba_base_feita || !metaReal()) return null
  const base = String(c0.campanha_base || CAMPANHA_BASE_PADRAO)
  const camp: any = await get(base, { fields: 'daily_budget,status' })
  let feito: any
  if (Number(camp.daily_budget) > 0) {
    await post(base, { daily_budget: Math.round(alvo * 100) })
    feito = { onde: 'campanha', de: Number(camp.daily_budget) / 100 }
  } else {
    const conjs: any = await get(`${base}/adsets`, { fields: 'id,daily_budget,effective_status', limit: '25' })
    const ativos = (conjs.data || []).filter((x: any) => x.effective_status === 'ACTIVE' && Number(x.daily_budget) > 0)
    if (ativos.length !== 1) throw new Error(`campanha base com ${ativos.length} conjuntos ativos com verba: não mexo sozinha`)
    await post(ativos[0].id, { daily_budget: Math.round(alvo * 100) })
    feito = { onde: 'conjunto ' + ativos[0].id, de: Number(ativos[0].daily_budget) / 100 }
  }
  const n: any = (await db.um('negocios', { id: neg.id })) || neg
  await db.atualiza('negocios', { id: neg.id }, { meta: { ...n.meta, premio_da_vez: { ...(n.meta?.premio_da_vez || {}), verba_base_feita: new Date().toISOString() } } })
  // 07/12 (Guto: "tá marcando errado na Maia o tráfego"): a verba nova vale também no cadastro da campanha, senão o painel segue mostrando a antiga
  await db.atualiza('campanhas', { negocio_id: neg.id, meta_campaign_id: base }, { verba_dia: alvo }).catch(() => null)
  await db.evento('premio_da_vez_verba_base', neg.id, { ...feito, para: alvo, campanha: base })
  return feito
}

// a rotina (cron 8h e 14h de Brasília): escolhe, e se o prêmio da vez mudou, gera as imagens e pede a aprovação (ou publica)
// 11/12: o cron também roda às 18h de Brasília (21 UTC) só pra fechar os prazos do modo vídeo; o modo imagem segue nos horários de antes
const HORAS_MODO_IMAGEM = [8, 10, 11, 14]
export async function rotinaPremioDaVez(agora = new Date(), opc: { negocio_id?: string; previa?: boolean } = {}) {
  const negs = (await db.lista('negocios')).filter((n: any) => (opc.negocio_id ? n.id === opc.negocio_id : premioLigado(n)) && !['cancelado', 'pausado'].includes(n.status))
  const feitos: any[] = []
  let concursos: Concurso[] | null = null
  const horaBR = new Date(agora.getTime() - 3 * H).getUTCHours()
  for (const neg of negs) {
    try {
      // 11/12 (Guto: "vamos tentar em vídeo"): modo vídeo = sugestão pro Guto às 8h e o resto pelo WhatsApp (premio-video.ts)
      if (modoVideo(neg)) {
        const { rotinaVideo } = await import('./premio-video')
        feitos.push(await rotinaVideo(neg, agora, { previa: opc.previa || !premioLigado(neg) }))
        continue
      }
      if (!opc.negocio_id && !opc.previa && !HORAS_MODO_IMAGEM.includes(horaBR)) { feitos.push({ negocio: neg.id, fora_do_horario: horaBR }); continue }
      concursos = concursos || await concursosCaixa()
      // 07/12 (Guto: "quero que tu baixe a verba"): a campanha base cai pra meta.premio_da_vez.verba_base (R$/dia), uma vez só
      if (premioLigado(neg) && !opc.previa) await baixaVerbaBase(neg).catch((e: any) => db.evento('premio_da_vez_erro', neg.id, { erro: 'verba base: ' + String(e?.message || e).slice(0, 300) }))
      const esc = await escolhePremio(neg, agora, { concursos })
      const p = esc.top[0]
      if (!p) { feitos.push({ negocio: neg.id, nada: true, fora: esc.fora }); continue }
      const textos = textosDoAnuncio(neg, p)
      if (opc.previa || !premioLigado(neg)) { feitos.push({ negocio: neg.id, previa: true, ...esc, textos }); continue }
      const chave = `${p.api}-${p.concurso}`
      const atuais = (await db.lista('eventos', { negocio_id: neg.id, tipo: 'premio_da_vez' }, { ordem: 'criado_em', desc: true, limite: 20 })).filter((e: any) => ['aguardando', 'no_ar', 'simulado'].includes(e.detalhe?.status))
      if (atuais.some((e: any) => e.detalhe?.chave === chave)) { feitos.push({ negocio: neg.id, mantem: chave, avisos: esc.avisos }); continue }
      for (const e of atuais.filter((e: any) => e.detalhe?.status === 'aguardando')) await db.atualiza('eventos', { id: e.id }, { detalhe: { ...e.detalhe, status: 'substituido' } })
      const imgs = await geraImagens(neg, p, await fotosDoNegocio(neg))
      const data = dataBR(agora), imagens: ImagemGuardada[] = []
      for (const im of imgs) {
        const caminho = `${neg.id}/premio-da-vez/${data}-${chave}-${im.layout}-${im.formato}.png`
        await db.sobe(caminho, im.png, 'image/png'); imagens.push({ layout: im.layout, formato: im.formato, caminho })
      }
      const detalhe = { status: 'aguardando', chave, jogo: p.nome, estimado: p.estimado, dataSorteio: p.dataSorteio, janela: p.janela, verba_dia: Number(cfg(neg).verba_dia || 15), candidato: p, imagens, textos, top: esc.top.map(c => ({ jogo: c.nome, nota: c.nota, porque: c.porque })), avisos: esc.avisos }
      const ev: any = await db.evento('premio_da_vez', neg.id, detalhe)
      // 07/12: erro na publicação automática marca o evento como 'erro' (senão ficava 'aguardando' e a rotina nunca tentava de novo)
      let r: any
      if (cfg(neg).aprovacao === false) {
        try { r = await publicaPremio(neg, p, imagens, { por: 'rotina' }); await db.atualiza('eventos', { id: ev.id }, { detalhe: { ...detalhe, status: r.seco ? 'simulado' : 'no_ar' } }) }
        catch (e) { await db.atualiza('eventos', { id: ev.id }, { detalhe: { ...detalhe, status: 'erro' } }); throw e }
      } else r = await pedeAprovacaoPremio(neg, { ...ev, detalhe })
      // os avisos pra Amanda (bolão do jogo) só vão no resultado na Fase 1; não manda nada pra ela
      feitos.push({ negocio: neg.id, novo: chave, evento: ev?.id, r, avisos: esc.avisos })
    } catch (e: any) {
      await db.evento('premio_da_vez_erro', neg.id, { erro: String(e?.message || e).slice(0, 400) })
      feitos.push({ negocio: neg.id, erro: String(e?.message || e).slice(0, 200) })
    }
  }
  return feitos
}
