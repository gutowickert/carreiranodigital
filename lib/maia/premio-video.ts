// Maia: o PRÊMIO DA VEZ EM VÍDEO (11/12). Pedido do Guto: "vamos tentar em vídeo... sugerimos pra lotérica e pedimos pro Rodrigo
// gravar. Manda todo dia pra mim e eu decido se entregamos a possibilidade pras lotéricas; nesse momento a lotérica tem que receber
// a sugestão e, se ela disser sim, o que gravar. O roteiro tem que ser simples, vida real, Rodrigo mostrando o prêmio fora do comum
// e chamando pra comprar no WhatsApp."
//
// Por que só 4 jogos: a Caixa só publica o prêmio estimado do próximo concurso depois do sorteio anterior (à noite). A antecedência
// possível é o intervalo entre sorteios: Mega-Sena, +Milionária, Timemania e Dupla Sena dão 2 a 4 dias; Lotofácil, Quina e Dia de
// Sorte são diárias e não dão tempo de gravar (ficam de fora). Mega da Virada também (tem campanha própria). As imagens com foto da
// fachada/equipe e texto em cima NÃO são geradas neste modo (o Guto não gostou).
//
// O caminho (um evento 'premio_video' por sugestão, com o status em detalhe.status):
//   'guto'    8h: a rotina escolhe o melhor prêmio FORA DO COMUM (corte abaixo) com sorteio entre 44 h e ~4 dias e manda pro
//             WhatsApp do Guto (número da Maia, avisaGutoMaia). Uma mensagem por lotérica. "1 sugere pra lotérica / 2 não"
//   'loja'    Guto respondeu 1: a sugestão vai pra lotérica (o mesmo canal do pedeAprovacaoPremio: a conversa da operação), com
//             "Vai ter bolão de <jogo> pra esse sorteio? 1 sim, quero anunciar / 2 não" (e os botões)
//   'video'   a lotérica disse 1: vai o ROTEIRO e o prazo do vídeo (calculado pra sobrar 36 h de anúncio; se não der, o limite real)
//   'oficina' o vídeo chegou: vira uma peça + tarefa da oficina (maia-oficina, que tem ffmpeg: 9x16, legenda palavra por palavra,
//             selo 18+). A Vercel não roda ffmpeg. Se a oficina não devolver, o Guto pode responder 3 e sobe o vídeo como veio
//   'no_ar' / 'simulado'   a oficina devolveu: publicaPremio cria o conjunto na campanha do prêmio da vez (mesmo público, só FB e
//             IG, fim 4 h antes do sorteio ou quando a loja fecha, link ?premio=<jogo>-<concurso>) e avisa "anúncio no ar até X"
//   'recusado_guto' | 'sem_bolao' | 'expirado' | 'erro'
// Ninguém respondeu até o prazo do vídeo: cancela e avisa o Guto (conferePrazos, em toda rodada do cron, inclusive a das 18h).
//
// Configuração em meta.premio_da_vez (além do ligado/seco/verba/campanha_base de sempre; quem grava é scripts/_premio-video-liga.mjs):
//   modo: 'video'          liga este fluxo (sem isso, segue o modo imagem de antes)
//   jogos                  os jogos permitidos (padrão: os 4 acima; os diários nunca entram)
//   corte                  { razao: 2, percentil: 0.85 } = o que conta como FORA DO COMUM (ver CORTE)
//   verba_dia (15)         R$/dia do conjunto
//   min_horas (44)         o sorteio tem que estar a pelo menos isso de distância às 8h
//   dias (4)               e no máximo isso (+12 h de folga)
//   min_anuncio (12)       se não der pra rodar 36 h, o vídeo ainda vale se sobrar pelo menos isso de anúncio
import { maiaDb as db } from './db'
import { escolhePremio, ultimoAbertoAte, valorCurto, isoBR, cfgPremio, textosDoAnuncio, publicaPremio, janelaDoAnuncio, type Candidato } from './premio-da-vez'
import { concursosCaixa, type Concurso } from './stories'

const H = 3600e3
const SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']
const TIPO = 'premio_video'
const ESPERANDO = ['guto', 'loja', 'video', 'oficina']
const br = (d: Date) => new Date(d.getTime() - 3 * H)
const dataBR = (d: Date) => br(d).toISOString().slice(0, 10)
// "sábado, 12/12, às 12h" / "sexta, 11/12, às 17h30"
export function quandoBR(iso: string | Date) {
  const d = typeof iso === 'string' ? new Date(iso) : iso, b = br(d)
  const hm = `${b.getUTCHours()}h${b.getUTCMinutes() ? String(b.getUTCMinutes()).padStart(2, '0') : ''}`
  return `${SEMANA[b.getUTCDay()]}, ${String(b.getUTCDate()).padStart(2, '0')}/${String(b.getUTCMonth() + 1).padStart(2, '0')}, às ${hm}`
}
const vezes = (r: number) => r.toLocaleString('pt-BR', { maximumFractionDigits: 1 })
// o relógio (o teste simulado troca, pra rodar o fluxo como se fosse 8h; em produção é a hora de agora)
let relogio = () => Date.now()
export const usaRelogio = (f: (() => number) | null) => { relogio = f || (() => Date.now()) }
const fim8 = (x: any) => String(x || '').replace(/\D/g, '').slice(-8)

// ---------------------------------------------------------------- configuração e o CORTE
// CORTE (11/12): "fora do comum" = o prêmio estimado é pelo menos o DOBRO do prêmio típico daquele jogo (a mediana dos últimos 2
// anos, que já existe em premio-da-vez.ts) E maior que 85% dos prêmios dos últimos 2 anos. Medido em 11/12 com o histórico do
// espelho da Caixa: o dobro acontece em ~19% dos concursos da Mega, ~11% da +Milionária e ~27% da Timemania e da Dupla Sena; com os
// 85% junto, fica em ~1 a cada 7 a 10 concursos de cada jogo: dá uma sugestão por semana ou menos, e só quando o prêmio chama
// atenção de verdade. A NOTA de 0 a 10 continua decidindo entre dois que passam do corte (ela mistura tamanho e raridade, e sozinha
// deixaria passar a Mega "normal" de R$ 60 milhões, que tem nota alta só pelo tamanho). Sem o histórico (espelho fora do ar, base
// fixa) vale só a razão.
export type ConfigVideo = { jogos: string[] | null; corte: { razao: number; percentil: number }; verba_dia: number; min_horas: number; dias: number; min_anuncio: number }
export function configVideo(neg: any): ConfigVideo {
  const c = cfgPremio(neg)
  return {
    jogos: Array.isArray(c.jogos) && c.jogos.length ? c.jogos : null,
    corte: { razao: Number(c.corte?.razao ?? 2), percentil: Number(c.corte?.percentil ?? 0.85) },
    verba_dia: Number(c.verba_dia || 15), min_horas: Number(c.min_horas || 44), dias: Number(c.dias || 4), min_anuncio: Number(c.min_anuncio || 12),
  }
}
export function passaNoCorte(c: Candidato, k: ConfigVideo['corte']) {
  if (c.razao < k.razao) return `${vezes(c.razao)}x o normal (o corte é ${vezes(k.razao)}x)`
  if (c.baseFonte === 'espelho' && c.percentil < k.percentil) return `maior que só ${Math.round(c.percentil * 100)}% dos prêmios dos últimos 2 anos (o corte é ${Math.round(k.percentil * 100)}%)`
  return null
}

// ---------------------------------------------------------------- o prazo do vídeo
// O anúncio para no fim da janela (4 h antes do sorteio ou quando a loja fecha, janelaDoAnuncio). Entre o vídeo chegar e o anúncio
// rodar vai ~1 h (oficina + revisão da Meta). O prazo ideal deixa 36 h de anúncio; ele cai no último horário em que a loja está
// aberta (ninguém grava com a loja fechada). Se o ideal já passou (ou fica a menos de 3 h), vale o horário-limite REAL: o último
// que ainda deixa `min_anuncio` horas de anúncio. Nem isso: o prêmio fica de fora.
const MARGEM = 1 * H, PRA_GRAVAR = 3 * H
export type Prazo = { prazo: string; ideal: boolean; prazo_ideal: string; horas_anuncio: number }
export function prazoDoVideo(neg: any, c: Candidato, agora: Date, k: ConfigVideo): Prazo | null {
  const fim = new Date(c.janela.fim)
  const noAberto = (d: Date) => ultimoAbertoAte(neg, d) || d
  const ideal = noAberto(new Date(fim.getTime() - 36 * H - MARGEM))
  const real = noAberto(new Date(fim.getTime() - k.min_anuncio * H - MARGEM))
  const usa = ideal.getTime() >= agora.getTime() + PRA_GRAVAR ? ideal : real.getTime() >= agora.getTime() + PRA_GRAVAR ? real : null
  if (!usa) return null
  return { prazo: isoBR(usa), ideal: usa === ideal, prazo_ideal: isoBR(ideal), horas_anuncio: Math.floor((fim.getTime() - usa.getTime() - MARGEM) / H) }
}

// ---------------------------------------------------------------- a escolha
export async function escolheVideo(neg: any, agora = new Date(), opc: { concursos?: Concurso[] } = {}) {
  const k = configVideo(neg)
  const esc = await escolhePremio(neg, agora, { concursos: opc.concursos, video: true })
  const abaixo: { jogo: string; nota: number; motivo: string }[] = []
  for (const c of esc.todos) {
    const ruim = passaNoCorte(c, k.corte)
    if (ruim) { abaixo.push({ jogo: c.nome, nota: c.nota, motivo: ruim }); continue }
    const pz = prazoDoVideo(neg, c, agora, k)
    if (!pz) { abaixo.push({ jogo: c.nome, nota: c.nota, motivo: `não sobra tempo pra gravar e rodar pelo menos ${k.min_anuncio} h de anúncio (a loja para em ${quandoBR(c.janela.fim)})` }); continue }
    return { escolhido: c, prazo: pz, config: k, abaixo, fora: esc.fora, todos: esc.todos }
  }
  return { escolhido: null as Candidato | null, prazo: null as Prazo | null, config: k, abaixo, fora: esc.fora, todos: esc.todos }
}

// ---------------------------------------------------------------- o valor e o dia "como se fala"
const UN = ['zero', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze', 'treze', 'quatorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove']
const DEZ = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa']
const CEM = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos']
export function ate999(n: number): string {
  if (n === 100) return 'cem'
  const c = Math.floor(n / 100), r = n % 100, p: string[] = []
  if (c) p.push(CEM[c])
  if (r) p.push(r < 20 ? UN[r] : DEZ[Math.floor(r / 10)] + (r % 10 ? ' e ' + UN[r % 10] : ''))
  return p.join(' e ') || 'zero'
}
const milhoes = (m: number) => (m === 1 ? 'um milhão' : `${ate999(m)} milhões`)
// arredondado como se fala: R$ 35.512.000 → "trinta e cinco milhões e meio"; R$ 2,83 mi → "dois milhões e oitocentos mil";
// R$ 124,3 mi → "cento e vinte e quatro milhões"; R$ 612 mil → "seiscentos e dez mil"
export function valorFalado(v: number): string {
  if (v >= 1e9) {
    const d = Math.round(v / 1e8), b = Math.floor(d / 10), r = d % 10
    return `${b === 1 ? 'um bilhão' : ate999(b) + ' bilhões'}${r === 5 ? ' e meio' : r ? ' e ' + ate999(r * 100) + ' milhões' : ''}`
  }
  if (v >= 1e8) return milhoes(Math.round(v / 1e6))
  if (v >= 1e7) { const m2 = Math.round(v / 5e5); return milhoes(Math.floor(m2 / 2)) + (m2 % 2 ? ' e meio' : '') }
  if (v >= 1e6) {
    const n = Math.round(v / 1e5), m = Math.floor(n / 10), r = n % 10
    return milhoes(m) + (r === 5 ? ' e meio' : r ? ` e ${ate999(r * 100)} mil` : '')
  }
  const k = Math.max(10, Math.round(v / 1e4) * 10)
  return `${ate999(k)} mil`
}
// "domingo, dia 13" (sem "amanhã": o anúncio roda por mais de um dia)
export const diaFalado = (dataISO: string) => `${SEMANA[new Date(dataISO + 'T12:00:00Z').getUTCDay()]}, dia ${Number(dataISO.slice(8, 10))}`
const NOME_FALADO: Record<string, string> = { megasena: 'Mega-Sena', maismilionaria: 'Mais Milionária', timemania: 'Timemania', duplasena: 'Dupla Sena' }

// ---------------------------------------------------------------- as 3 mensagens
const PROIBIDO = /\bganh\w*|mud\w* (de |a |sua )?vida|\bchances?\b|\bcerteza\b|mais sai|garantid\w*|aumenta|[úu]ltima chance|corre\b|corram\b|s[óo] hoje/i
const primeiroNome = (s: any) => String(s || '').trim().split(/\s+/)[0] || ''
const quemGrava = (neg: any) => primeiroNome(neg?.dono_nome) || 'quem atende'

export type Sugestao = {
  status: string; chave: string; api: string; jogo: string; concurso: number; estimado: number; mediana: number; razao: number; percentil: number
  dataSorteio: string; sorteio: string; janela: Candidato['janela']; prazo: Prazo; verba_dia: number; nota: number; acumulado: boolean
  candidato: Candidato; seco: boolean; wamid_guto?: string | null; historico: { em: string; o: string }[]; [k: string]: any
}

export function mensagemGuto(neg: any, d: Sugestao, varias = false) {
  const loja = neg?.nome || 'Lotérica'
  const prazo = d.prazo.ideal
    ? `Vídeo até ${quandoBR(d.prazo.prazo)} (sobra ~${d.prazo.horas_anuncio} h de anúncio).`
    : `Pra 36 h de anúncio o vídeo teria que chegar até ${quandoBR(d.prazo.prazo_ideal)}: não dá. Limite real: ${quandoBR(d.prazo.prazo)} (~${d.prazo.horas_anuncio} h de anúncio).`
  // as 300 primeiras letras vão no modelo quando a janela de 24 h do Guto está fechada: o essencial e o 1/2 vêm primeiro
  return `${loja}: ${d.jogo}${d.acumulado ? ' acumulada' : ''}, ${valorCurto(d.estimado)} (${vezes(d.razao)}x o normal, que é ${valorCurto(d.mediana)}). Sorteio ${quandoBR(d.sorteio)}.
1 sugere pra lotérica / 2 não${varias ? ' (responde em cima desta mensagem: hoje tem mais de uma lotérica)' : ''}

Anúncio em vídeo rodaria até ${quandoBR(d.janela.fim)} (${/fecha/.test(d.janela.motivo) ? 'a loja fecha' : '4 h antes do sorteio'}), R$ ${d.verba_dia}/dia.
${prazo}${d.seco ? '\n(teste: a publicação na Meta está em simulação neste negócio)' : ''}`
}

export function mensagemLoja(neg: any, d: Sugestao) {
  const nome = primeiroNome(neg?.meta?.operacao?.nome || neg?.dono_nome)
  return `${nome ? `Oi, ${nome}! ` : ''}Sugestão de anúncio em vídeo: a ${d.jogo} ${d.acumulado ? 'acumulou e está em' : 'está em'} ${valorCurto(d.estimado)}, ${vezes(d.razao)} vezes o que ela costuma pagar. O sorteio é ${quandoBR(d.sorteio)}.
A ideia é um vídeo curto, gravado aí no balcão, mostrando o prêmio e chamando pro bolão pelo WhatsApp. O anúncio roda até ${quandoBR(d.janela.fim)}, com R$ ${d.verba_dia} por dia.

Vai ter bolão de ${d.jogo} pra esse sorteio?
1 sim, quero anunciar
2 não`
}

export function falasDoRoteiro(neg: any, d: Pick<Sugestao, 'api' | 'jogo' | 'estimado' | 'dataSorteio' | 'acumulado'>) {
  const jogo = NOME_FALADO[d.api] || d.jogo
  const falas = [
    d.acumulado ? `A ${jogo} acumulou: tá em ${valorFalado(d.estimado)}, e o sorteio é ${diaFalado(d.dataSorteio)}.` : `A ${jogo} tá em ${valorFalado(d.estimado)}, e o sorteio é ${diaFalado(d.dataSorteio)}.`,
    'É bem mais do que ela costuma pagar.',
    `Tem bolão aqui na ${neg?.nome || 'lotérica'} e você compra pelo WhatsApp, sem sair de casa. É só clicar no botão.`,
  ]
  for (const f of falas) if (PROIBIDO.test(f)) throw new Error('roteiro com palavra proibida: ' + f)
  return falas
}
export function mensagemRoteiro(neg: any, d: Sugestao) {
  const falas = falasDoRoteiro(neg, d)
  const quem = quemGrava(neg)
  const prazo = d.prazo.ideal
    ? `Me manda o vídeo aqui até ${quandoBR(d.prazo.prazo)}, que eu coloco a legenda e o selo de 18 anos e ponho no ar. Ele roda até ${quandoBR(d.janela.fim)}.`
    : `Me manda o vídeo aqui até ${quandoBR(d.prazo.prazo)}: é o último horário que ainda dá umas ${d.prazo.horas_anuncio} h de anúncio (roda até ${quandoBR(d.janela.fim)}). Eu coloco a legenda e o selo de 18 anos e ponho no ar.`
  return `Combinado! Segue o roteiro do vídeo.

COMO GRAVAR
- Celular em pé, no balcão da loja, com a luz de frente (de frente pra janela ou pra luz, nunca de costas).
- De 15 a 25 segundos.
- ${quem === 'quem atende' ? 'Quem atende' : `O ${quem} (ou quem estiver atendendo)`} segurando o bilhete ou o volante da ${d.jogo}.

O QUE FALAR (do seu jeito, não precisa decorar)
1. "${falas[0]}"
2. "${falas[1]}"
3. "${falas[2]}"

${prazo}`
}

// ---------------------------------------------------------------- envio pro Guto (número da Maia, igual aos avisos de ligação)
async function avisaGuto(titulo: string, texto: string) {
  const { avisaGutoMaia } = await import('./ligacao-rick')
  return avisaGutoMaia(titulo, texto).catch((e: any) => ({ ok: false, erro: String(e?.message || e), wamid: null as string | null }))
}
async function salva(ev: any, d: Partial<Sugestao>, o: string) {
  const detalhe = { ...ev.detalhe, ...d, historico: [...(ev.detalhe?.historico || []), { em: new Date(relogio()).toISOString(), o }] }
  await db.atualiza('eventos', { id: ev.id }, { detalhe })
  ev.detalhe = detalhe
  return ev
}

// ---------------------------------------------------------------- 1) a rotina das 8h (e a conferência dos prazos em toda rodada)
export async function rotinaVideo(neg: any, agora = new Date(), opc: { previa?: boolean; concursos?: Concurso[]; forca?: boolean } = {}) {
  const prazos = opc.previa ? [] : await conferePrazos(agora, neg.id).catch(() => [])
  const hora = br(agora).getUTCHours()
  if (!opc.previa && !opc.forca && (hora < 7 || hora >= 10)) return { negocio: neg.id, video: true, so_prazos: prazos }
  const evs = await db.lista('eventos', { negocio_id: neg.id, tipo: TIPO }, { ordem: 'criado_em', desc: true, limite: 30 }).catch(() => [] as any[])
  if (!opc.previa && evs.some((e: any) => dataBR(new Date(e.criado_em)) === dataBR(agora))) return { negocio: neg.id, video: true, ja_sugeriu_hoje: true, prazos }
  const esc = await escolheVideo(neg, agora, { concursos: opc.concursos || await concursosCaixa() })
  const c = esc.escolhido
  if (!c || !esc.prazo) return { negocio: neg.id, video: true, nada: true, motivo: 'nenhum prêmio fora do comum com tempo pra gravar', abaixo: esc.abaixo, fora: esc.fora, prazos }
  const chave = `${c.api}-${c.concurso}`
  if (!opc.previa && evs.some((e: any) => e.detalhe?.chave === chave)) return { negocio: neg.id, video: true, ja_sugerido: chave, prazos }
  const seco = cfgPremio(neg).seco !== false || process.env.MAIA_META_REAL !== '1'
  const d: Sugestao = {
    status: 'guto', chave, api: c.api, jogo: c.nome, concurso: c.concurso, estimado: c.estimado, mediana: c.mediana, razao: c.razao, percentil: c.percentil,
    dataSorteio: c.dataSorteio, sorteio: c.janela.sorteio, janela: c.janela, prazo: esc.prazo, verba_dia: esc.config.verba_dia, nota: c.nota, acumulado: c.acumulado,
    candidato: c, seco, historico: [],
  }
  // quantas lotéricas recebem sugestão hoje (com mais de uma, o Guto responde em cima da mensagem certa)
  const hoje = (await db.lista('eventos', { tipo: TIPO }, { ordem: 'criado_em', desc: true, limite: 20 }).catch(() => [] as any[])).filter((e: any) => dataBR(new Date(e.criado_em)) === dataBR(agora) && e.detalhe?.status === 'guto')
  const msgs = { guto: mensagemGuto(neg, d, hoje.length > 0), loja: mensagemLoja(neg, d), roteiro: mensagemRoteiro(neg, d) }
  if (opc.previa) return { negocio: neg.id, video: true, previa: true, sugestao: d, mensagens: msgs, textos_anuncio: textosDoAnuncio(neg, c), abaixo: esc.abaixo, fora: esc.fora }
  const ev: any = await db.insere('eventos', { tipo: TIPO, negocio_id: neg.id, detalhe: { ...d, historico: [{ em: agora.toISOString(), o: 'sugestão pro Guto' }] } })
  const r: any = await avisaGuto('prêmio da vez em vídeo', msgs.guto)
  await salva(ev, { wamid_guto: r?.wamid || null, aviso_guto: { ok: !!r?.ok, janela: r?.janela ?? null } }, r?.ok ? 'mandado pro Guto' : 'o aviso pro Guto falhou')
  return { negocio: neg.id, video: true, sugerido: chave, evento: ev.id, mensagens: msgs, prazos }
}

// ---------------------------------------------------------------- 2) a resposta do Guto (1 / 2 / 3), no número da Maia
// Chamada pelo webhook do número da Maia quando quem escreveu é o Guto. Devolve true se a mensagem era pra cá.
async function ehGuto(telefone: string) {
  const { whatsGuto } = await import('./ligacao-rick')
  const g = await whatsGuto().catch(() => null)
  return !!g && fim8(g) === fim8(telefone)
}
export async function respostaDoGuto(m: { from?: string; context?: { id?: string } | null }, texto: string, opc: { pula_fone?: boolean } = {}) {
  const t = String(texto || '').trim().toLowerCase()
  const n = /^([123])(\s|$|[.!,])/.exec(t)?.[1]
  if (!n) return false
  if (!opc.pula_fone && !(await ehGuto(m.from || ''))) return false
  const evs = (await db.lista('eventos', { tipo: TIPO }, { ordem: 'criado_em', desc: true, limite: 40 }).catch(() => [] as any[]))
  const status = n === '3' ? 'oficina' : 'guto'
  const pend = evs.filter((e: any) => e.detalhe?.status === status)
  if (!pend.length) return false
  const ctx = m.context?.id
  const ev = (ctx && pend.find((e: any) => e.detalhe?.wamid_guto === ctx)) || (pend.length === 1 ? pend[0] : null)
  if (!ev) {
    const negs = await Promise.all(pend.map((e: any) => db.um('negocios', { id: e.negocio_id })))
    await avisaGuto('prêmio da vez em vídeo', `Tem ${pend.length} sugestões esperando (${negs.map((x: any, i: number) => `${x?.nome || '?'}: ${pend[i].detalhe.jogo}`).join('; ')}). Responde ${n} em cima da mensagem da lotérica que tu queres.`)
    return true
  }
  const neg = await db.um('negocios', { id: ev.negocio_id })
  if (!neg) return false
  if (n === '3') { await publicaSemLegenda(neg, ev); return true }
  if (n === '2') {
    await salva(ev, { status: 'recusado_guto' }, 'o Guto disse não')
    await avisaGuto('prêmio da vez em vídeo', `Ok, a ${ev.detalhe.jogo} não vai pra ${neg.nome}.`)
    return true
  }
  if (relogio() > Date.parse(ev.detalhe.prazo.prazo) - 2 * H) {
    await salva(ev, { status: 'expirado' }, 'o Guto respondeu 1 tarde demais')
    await avisaGuto('prêmio da vez em vídeo', `${neg.nome}: já não dá tempo (o vídeo teria que chegar até ${quandoBR(ev.detalhe.prazo.prazo)}). Cancelei essa.`)
    return true
  }
  await mandaPraLoja(neg, ev)
  await avisaGuto('prêmio da vez em vídeo', `Mandei pra ${neg.nome}. Te aviso quando responderem.`)
  return true
}
export async function mandaPraLoja(neg: any, ev: any) {
  const { conversaDaOperacao, mandaBotoes } = await import('./canal')
  const cv = await conversaDaOperacao(neg)
  await mandaBotoes(cv, mensagemLoja(neg, ev.detalhe), [{ id: `premiov:${ev.id}:sim`, titulo: 'Sim, quero anunciar' }, { id: `premiov:${ev.id}:nao`, titulo: 'Não' }])
  await salva(ev, { status: 'loja', loja_conversa: cv.id }, 'sugestão mandada pra lotérica')
}

// ---------------------------------------------------------------- 3) a resposta da lotérica (botão ou "1"/"2") e o roteiro
// do dono.ts: o botão premiov:<evento>:sim|nao, ou um "1"/"2" escrito com uma sugestão esperando a lotérica
export async function respostaLoja(neg: any, cv: any, evento_id: string | null, sim: boolean) {
  const { mandaTexto } = await import('./canal')
  const evs = evento_id ? [await db.um('eventos', { id: evento_id, tipo: TIPO })] : (await db.lista('eventos', { negocio_id: neg.id, tipo: TIPO }, { ordem: 'criado_em', desc: true, limite: 10 })).filter((e: any) => e.detalhe?.status === 'loja')
  const ev = evs[0]
  if (!ev || ev.negocio_id !== neg.id) return null
  const d = ev.detalhe
  if (d.status !== 'loja') { if (evento_id) await mandaTexto(cv, 'Esse anúncio já foi resolvido.'); return evento_id ? { ja: true } : null }
  if (!sim) {
    await salva(ev, { status: 'sem_bolao' }, 'a lotérica disse que não vai ter bolão')
    await mandaTexto(cv, `Tá bem, sem bolão de ${d.jogo} esse anúncio não vai. Quando aparecer outro prêmio fora do comum eu aviso.`)
    await avisaGuto('prêmio da vez em vídeo', `${neg.nome} respondeu 2: não vai ter bolão de ${d.jogo}. Não vai.`)
    return { sem_bolao: true }
  }
  if (relogio() > Date.parse(d.prazo.prazo)) {
    await salva(ev, { status: 'expirado' }, 'a lotérica disse sim depois do prazo')
    await mandaTexto(cv, `Que pena, já passou do horário pra gravar (era até ${quandoBR(d.prazo.prazo)}). Fica pro próximo prêmio fora do comum.`)
    await avisaGuto('prêmio da vez em vídeo', `${neg.nome} disse sim, mas depois do prazo do vídeo. Cancelei.`)
    return { expirado: true }
  }
  await salva(ev, { status: 'video', loja_conversa: cv.id }, 'a lotérica disse sim: roteiro mandado')
  await mandaTexto(cv, mensagemRoteiro(neg, d))
  await avisaGuto('prêmio da vez em vídeo', `${neg.nome} vai ter bolão de ${d.jogo}. Mandei o roteiro; o vídeo tem que chegar até ${quandoBR(d.prazo.prazo)}.`)
  return { roteiro: true }
}

// ---------------------------------------------------------------- 4) o vídeo chegou → oficina (9x16, legenda, selo 18+)
// do dono.ts: um vídeo da lotérica com uma sugestão esperando o vídeo. Devolve null se não tinha nada esperando.
export async function videoDaLoja(neg: any, cv: any, midia: { id: string; path: string; mime?: string }) {
  const ev = (await db.lista('eventos', { negocio_id: neg.id, tipo: TIPO }, { ordem: 'criado_em', desc: true, limite: 10 }).catch(() => [] as any[])).find((e: any) => e.detalhe?.status === 'video')
  if (!ev) return null
  const { mandaTexto } = await import('./canal')
  const d = ev.detalhe, k = configVideo(neg)
  // chegou atrasado: ainda vale se sobra o mínimo de anúncio (a hora exata do prazo tem folga de 1 h pra quem mandou às 18h05)
  const sobra = (Date.parse(d.janela.fim) - relogio() - MARGEM) / H
  if (sobra < k.min_anuncio) {
    await salva(ev, { status: 'expirado', midia_id: midia.id }, 'o vídeo chegou tarde demais')
    await mandaTexto(cv, `Recebi o vídeo, mas já não dá tempo de rodar o anúncio antes do sorteio (era até ${quandoBR(d.prazo.prazo)}). Fica guardado aqui; no próximo prêmio fora do comum eu aviso antes.`)
    await avisaGuto('prêmio da vez em vídeo', `${neg.nome} mandou o vídeo da ${d.jogo} tarde demais (sobrariam ${Math.max(0, Math.floor(sobra))} h de anúncio). Não subi.`)
    return { tarde: true }
  }
  const t = textosDoAnuncio(neg, d.candidato)
  const peca: any = await db.insere('pecas', { negocio_id: neg.id, tipo: 'anuncio_video', status: 'gerando', titulo: `Prêmio da vez · ${d.jogo} ${d.concurso}`,
    gancho: d.acumulado ? `${d.jogo} acumulou: ${valorCurto(d.estimado)}` : `${d.jogo}: ${valorCurto(d.estimado)}`, texto: t.opcoes[0], cta: 'Bolão pelo WhatsApp', midia_ids: [midia.id] })
  // a oficina já faz o vídeo vertical com legenda no tempo da fala e o cartão final; 'premio' acrescenta o selo 18+
  const tarefa: any = await db.insere('tarefas', { negocio_id: neg.id, tipo: 'video', peca_id: peca.id, dados: { midia_id: midia.id, variante: 'premio', premio_evento: ev.id, selo: '18+' } })
  await salva(ev, { status: 'oficina', midia_id: midia.id, video_original: midia.path, peca_id: peca.id, tarefa_id: tarefa.id }, 'vídeo chegou: na oficina')
  await mandaTexto(cv, 'Recebi o vídeo! Agora eu coloco a legenda e o selo de 18 anos e te aviso quando o anúncio estiver no ar.')
  const link = await db.link(midia.path, 2 * 86400).catch(() => null)
  await avisaGuto('prêmio da vez em vídeo', `${neg.nome} mandou o vídeo da ${d.jogo}${link && /^https?:/.test(link) ? `: ${link}` : ''}. Foi pra oficina (9x16, legenda e selo 18+); quando voltar, sobe sozinho. Se a oficina travar, responde 3 que eu subo o vídeo como veio (sem legenda).`)
  return { oficina: tarefa.id, peca: peca.id }
}

// a oficina devolveu o vídeo pronto (pecas.oficinaEntregou → aqui) ou falhou de vez
export async function videoPronto(tarefa: any, caminho: string) {
  const ev = await db.um('eventos', { id: tarefa.dados?.premio_evento, tipo: TIPO })
  if (!ev) return null
  const neg = await db.um('negocios', { id: ev.negocio_id })
  if (!neg) return null
  await db.atualiza('pecas', { id: tarefa.peca_id }, { arquivo_path: caminho, status: 'aprovada' }).catch(() => null)
  if (ev.detalhe?.status !== 'oficina') return { ja: ev.detalhe?.status }
  return publicaVideo(neg, ev, { caminho, legendado: true })
}
export async function oficinaFalhou(tarefa: any, erro: string) {
  const ev = await db.um('eventos', { id: tarefa.dados?.premio_evento, tipo: TIPO })
  if (!ev || ev.detalhe?.status !== 'oficina') return
  const neg = await db.um('negocios', { id: ev.negocio_id })
  await avisaGuto('prêmio da vez em vídeo', `A oficina não conseguiu legendar o vídeo da ${neg?.nome || ''} (${String(erro).slice(0, 120)}). Responde 3 pra eu subir o vídeo como veio, sem legenda.`)
}
async function publicaSemLegenda(neg: any, ev: any) {
  const caminho = ev.detalhe?.video_original
  if (!caminho) { await avisaGuto('prêmio da vez em vídeo', `Não achei o vídeo original da ${neg.nome}.`); return }
  if (ev.detalhe?.tarefa_id) await db.atualiza('tarefas', { id: ev.detalhe.tarefa_id }, { status: 'erro', resultado: { erro: 'o Guto mandou subir sem legenda' } }).catch(() => null)
  await publicaVideo(neg, ev, { caminho, legendado: false })
}

// ---------------------------------------------------------------- 5) a publicação (publicaPremio com o vídeo) e o aviso
export async function publicaVideo(neg: any, ev: any, v: { caminho: string; legendado: boolean }, opc: { seco?: boolean } = {}) {
  const { mandaTexto, conversaDaOperacao } = await import('./canal')
  const d = ev.detalhe
  // a janela começa agora (+15 min de revisão da Meta) e termina como foi calculada às 8h
  const c: Candidato = { ...d.candidato, janela: janelaDoAnuncio(neg, d.dataSorteio, new Date(relogio())) }
  try {
    const r: any = await publicaPremio(neg, c, [], { video: v, verba_dia: d.verba_dia, por: 'premio_video', ...(opc.seco !== undefined ? { seco: opc.seco } : {}) })
    await salva(ev, { status: r.seco ? 'simulado' : 'no_ar', video_final: v.caminho, legendado: v.legendado, publicacao: r.seco ? { passos: r.passos } : { campanha: r.campanha?.id, adset: r.meta_adset_id, ads: r.ads } }, r.seco ? 'publicação simulada' : 'no ar')
    const ate = quandoBR(c.janela.fim)
    const cv = d.loja_conversa ? (await db.um('conversas', { id: d.loja_conversa })) || await conversaDaOperacao(neg) : await conversaDaOperacao(neg)
    await mandaTexto(cv, r.seco ? `O vídeo ficou pronto. (Ainda estamos em teste: o anúncio não foi pro ar.)` : `Anúncio da ${d.jogo} no ar! Roda até ${ate} e para sozinho.`)
    await avisaGuto('prêmio da vez em vídeo', `${neg.nome}: anúncio ${r.seco ? 'SIMULADO (seco), não foi pra Meta,' : 'no ar'} até ${ate}. ${d.jogo} ${valorCurto(d.estimado)}, R$ ${d.verba_dia}/dia${v.legendado ? '' : ', vídeo sem legenda'}.`)
    return r
  } catch (e: any) {
    await salva(ev, { status: 'erro', erro: String(e?.message || e).slice(0, 300) }, 'a publicação falhou')
    await avisaGuto('prêmio da vez em vídeo', `${neg.nome}: o anúncio da ${d.jogo} NÃO subiu (${String(e?.message || e).slice(0, 160)}).`)
    return { erro: String(e?.message || e) }
  }
}

// ---------------------------------------------------------------- 6) os prazos: ninguém respondeu → cancela e avisa o Guto
export async function conferePrazos(agora = new Date(), negocio_id?: string) {
  const evs = (await db.lista('eventos', negocio_id ? { negocio_id, tipo: TIPO } : { tipo: TIPO }, { ordem: 'criado_em', desc: true, limite: 60 }).catch(() => [] as any[]))
    .filter((e: any) => ESPERANDO.includes(e.detalhe?.status))
  const feitos: any[] = []
  for (const ev of evs) {
    const d = ev.detalhe
    const passou = d.status === 'oficina' ? agora.getTime() > Date.parse(d.janela.fim) - configVideoMin(d) * H : agora.getTime() > Date.parse(d.prazo.prazo)
    if (!passou) continue
    const neg = await db.um('negocios', { id: ev.negocio_id })
    const quem = d.status === 'guto' ? 'tu não respondeste' : d.status === 'loja' ? `${neg?.nome || 'a lotérica'} não respondeu` : d.status === 'video' ? 'o vídeo não chegou' : 'a oficina não devolveu o vídeo a tempo'
    await salva(ev, { status: 'expirado', expirou_em: d.status }, 'passou do prazo: ' + quem)
    if (d.status === 'video' && neg) {
      const { mandaTexto, conversaDaOperacao } = await import('./canal')
      const cv = d.loja_conversa ? (await db.um('conversas', { id: d.loja_conversa })) || await conversaDaOperacao(neg) : await conversaDaOperacao(neg)
      await mandaTexto(cv, `Passou o horário do vídeo da ${d.jogo}, então esse anúncio não vai. Sem problema: no próximo prêmio fora do comum eu aviso de novo.`).catch(() => null)
    }
    await avisaGuto('prêmio da vez em vídeo', `${neg?.nome || '?'}: cancelei o vídeo da ${d.jogo} (${quem} até ${quandoBR(d.status === 'oficina' ? d.janela.fim : d.prazo.prazo)}).`)
    feitos.push({ evento: ev.id, de: d.status })
  }
  return feitos
}
const configVideoMin = (d: any) => Number(d?.min_anuncio || 6)
