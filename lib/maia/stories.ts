// Maia: os stories diários da lotérica (28/11, pedido do Guto pra Lotérica do Zart).
// Hoje a menina da equipe pede pro Claude buscar os resultados no site da Caixa e posta à mão. Agora a Maia faz sozinha, 3 stories por dia:
//   1) resultados: os sorteios do último dia que teve sorteio (site da Caixa)
//   2) próximos sorteios: os próximos concursos com o prêmio estimado (site da Caixa)
//   3) bolão do dia: a lista que a equipe manda pra Maia toda manhã (lib/maia/boloes.ts chama bolaoDoDiaChegou)
// Como sai: a Maia gera as imagens (1080x1920, texto desenhado com a fonte Poppins: no servidor não tem fonte instalada) e manda pro
// dono no WhatsApp com os botões "Postar" / "Agora não". Postar publica como story no Instagram do negócio. Com meta.stories.direto = true
// publica sem perguntar. Só roda com meta.stories.ligado = true (desligado por padrão) e o Instagram ligado (meta.page_id + meta.ig_id).
// Se quiserem mais stories, a equipe faz à mão (Guto, 28/11).
// 08/12: com meta.stories.manha_direto = true o lote da manhã (dado da Caixa) sai sem perguntar e a operação recebe um aviso curto;
// os stories do bolão do dia vão num pedido só ("Postar tudo" / "Agora não"). Os números de cada story publicado (alcance, toques,
// saídas, respostas) são lidos do Instagram antes de ele sumir (24 h): lib/maia/stories-numeros.ts.
import fs from 'node:fs'
import path from 'node:path'
import { maiaDb as db } from './db'

const CAIXA = 'https://servicebus2.caixa.gov.br/portaldeloterias/api/'
export const JOGOS: [string, string, string][] = [['megasena', 'Mega-Sena', '#209869'], ['quina', 'Quina', '#260085'], ['lotofacil', 'Lotofácil', '#930089'],
  ['maismilionaria', '+Milionária', '#2e3078'], ['timemania', 'Timemania', '#049645'], ['duplasena', 'Dupla Sena', '#a61324'],
  ['diadesorte', 'Dia de Sorte', '#cb852b'], ['lotomania', 'Lotomania', '#f78100']]
const horaBR = (d = new Date()) => (d.getUTCHours() + 21) % 24
export const hojeBR = (d = new Date()) => new Date(d.getTime() - 3 * 3600e3).toISOString().slice(0, 10)
const dia = (s: string) => { const [d, m, a] = s.split('/'); return new Date(Date.UTC(+a, +m - 1, +d, 12)) }
const SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']
const reais = (v: number) => v >= 1e9 ? 'R$ ' + (v / 1e9).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + (v < 2e9 ? ' bilhão' : ' bilhões') : v >= 1e6 ? 'R$ ' + (v / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + (v < 2e6 ? ' milhão' : ' milhões') : 'R$ ' + Number(v || 0).toLocaleString('pt-BR', Number.isInteger(Number(v)) ? { maximumFractionDigits: 0 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export const storiesLigado = (neg: any) => neg?.meta?.stories?.ligado === true
// 08/12 (Guto, as duas lotéricas): o lote da MANHÃ (resultados + próximos sorteios, dado da Caixa) sai direto, sem botão, e a Maia
// avisa a operação depois ("Postei os stories da manhã: N imagens."). Só o lote da manhã: o do bolão continua pedindo o "Postar".
// meta.stories.manha_direto = true liga (meta.stories.direto = true continua valendo pra tudo, como antes)
export const manhaDireto = (neg: any) => neg?.meta?.stories?.manha_direto === true

// ---------- os dados da Caixa ----------
// 01/12: mais campos da API (conferidos numa chamada real): a faixa 1 (ganhadores e prêmio), o 2º sorteio da Dupla Sena, o mês da
// sorte / time do coração (vem cheio de \u0000 quando o jogo não tem) e os trevos da +Milionária. Campo que não veio fica de fora.
export type Concurso = { api: string; nome: string; cor: string; numero: number; dataApuracao: string; listaDezenas: string[]; acumulado: boolean; dataProximoConcurso: string; valorEstimadoProximoConcurso: number
  numeroProximo?: number; ganhadores1?: number; premio1?: number; segundoSorteio?: string[]; mesOuTime?: string; trevos?: string[] }
const limpa = (s: any) => String(s || '').replace(/\u0000/g, '').replace(/\s+/g, ' ').replace(/\s*\/\s*/g, '/').trim()
const leConcurso = (api: string, nome: string, cor: string, j: any): Concurso | null => {
  if (!j?.numero || !Array.isArray(j.listaDezenas)) return null
  const f1 = (j.listaRateioPremio || []).find((f: any) => f?.faixa === 1)
  return { api, nome, cor, numero: j.numero, dataApuracao: j.dataApuracao, listaDezenas: j.listaDezenas, acumulado: !!j.acumulado, dataProximoConcurso: j.dataProximoConcurso, valorEstimadoProximoConcurso: Number(j.valorEstimadoProximoConcurso || 0),
    numeroProximo: Number(j.numeroConcursoProximo) || j.numero + 1,
    ...(f1 && typeof f1.numeroDeGanhadores === 'number' ? { ganhadores1: f1.numeroDeGanhadores, premio1: Number(f1.valorPremio || 0) } : {}),
    ...(Array.isArray(j.listaDezenasSegundoSorteio) && j.listaDezenasSegundoSorteio.length ? { segundoSorteio: j.listaDezenasSegundoSorteio } : {}),
    ...(limpa(j.nomeTimeCoracaoMesSorte) ? { mesOuTime: limpa(j.nomeTimeCoracaoMesSorte) } : {}),
    ...(Array.isArray(j.trevosSorteados) && j.trevosSorteados.length ? { trevos: j.trevosSorteados.map(String) } : {}) }
}
// 01/12: do servidor da Vercel (EUA) a Caixa não respondia (de um PC no Brasil responde em 0,5 s) e os stories das 8h nunca saíram.
// Agora: cabeçalhos de navegador, 2 tentativas com tempo limite, e se ainda faltar jogo, pede pra rota /api/maia/caixa, que roda
// em São Paulo (preferredRegion gru1). `direto` = só a Caixa (é o que a própria rota usa). O motivo da falha fica em ultimaFalhaCaixa.
export let ultimaFalhaCaixa = ''
export let fonteCaixa: 'caixa' | 'espelho' = 'caixa'
const ESPELHO = 'https://loteriascaixa-api.herokuapp.com/api/'
export const CAIXA_PC = 'sistema/caixa-concursos.json'
const GUIDI = 'https://api.guidi.dev.br/loteria/'
// o JSON do espelho no formato da API da Caixa (o que leConcurso entende)
function doEspelhoPraCaixa(api: string, j: any) {
  if (!j?.concurso || !Array.isArray(j.dezenas)) return null
  const dupla = api === 'duplasena' && j.dezenas.length >= 12
  return {
    numero: j.concurso, dataApuracao: j.data, acumulado: !!j.acumulou,
    listaDezenas: dupla ? j.dezenas.slice(0, 6) : j.dezenas,
    listaDezenasSegundoSorteio: dupla ? j.dezenas.slice(6, 12) : null,
    dataProximoConcurso: j.dataProximoConcurso, valorEstimadoProximoConcurso: j.valorEstimadoProximoConcurso, numeroConcursoProximo: j.proximoConcurso,
    listaRateioPremio: (j.premiacoes || []).map((p: any) => ({ faixa: p.faixa, numeroDeGanhadores: p.ganhadores, valorPremio: p.valorPremio })),
    nomeTimeCoracaoMesSorte: j.timeCoracao || j.mesSorte || '',
    trevosSorteados: Array.isArray(j.trevos) && j.trevos.length ? j.trevos : null,
  }
}
const NAVEGADOR = { Accept: 'application/json, text/plain, */*', 'Accept-Language': 'pt-BR,pt;q=0.9', 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36', Referer: 'https://loterias.caixa.gov.br/', Origin: 'https://loterias.caixa.gov.br' }
export async function concursosCaixa(opc: { direto?: boolean } = {}): Promise<Concurso[]> {
  const out: Concurso[] = [], falhas: string[] = []
  await Promise.all(JOGOS.map(async ([api, nome, cor]) => {
    for (let t = 1; t <= 2; t++) {
      try {
        const r = await fetch(CAIXA + api, { headers: NAVEGADOR, signal: AbortSignal.timeout(t === 1 ? 8000 : 12000), cache: 'no-store' })
        if (!r.ok) throw new Error('HTTP ' + r.status)
        const c = leConcurso(api, nome, cor, await r.json())
        if (c) { out.push(c); return }
        throw new Error('resposta sem concurso')
      } catch (e: any) { if (t === 2) falhas.push(`${api}: ${String(e?.name === 'TimeoutError' ? 'demorou' : e?.message || e).slice(0, 60)}`) }   // um jogo fora do ar não derruba os outros
    }
  }))
  let lista = JOGOS.map(([api]) => out.find(o => o.api === api)).filter(Boolean) as Concurso[]
  ultimaFalhaCaixa = falhas.length ? falhas.join('; ') : ''
  // 14/12: só no teste local (MAIA_LOCAL, fora da Vercel), finge que a Caixa só respondeu estes jogos (ex.: "megasena,timemania")
  if (process.env.MAIA_LOCAL === '1' && !process.env.VERCEL && process.env.MAIA_TESTE_CAIXA_SO) {
    const so = process.env.MAIA_TESTE_CAIXA_SO.split(',')
    return lista.filter(c => so.includes(c.api))
  }
  // 10/12 (Zart: Lotofácil das 8h sem o prêmio): na nuvem a Caixa E a guidi dão 403, e o herokuapp parou em 08/12. Do PC do Guto a
  // Caixa responde: scripts/caixa-do-pc.mts busca de hora em hora e guarda em sistema/caixa-concursos.json. Aqui entra a cópia do PC
  // pro jogo que faltou, só se ainda está em dia (o próximo sorteio não passou) e tem no máximo 36 h
  if (!opc.direto && lista.length < JOGOS.length) {
    try {
      const pc = JSON.parse((await db.baixa(CAIXA_PC)).toString('utf8'))
      if (Date.now() - Date.parse(pc.em) < 36 * 3600e3 && Array.isArray(pc.concursos)) {
        const emDiaPc = (c: Concurso) => !!c?.dataProximoConcurso && dia(c.dataProximoConcurso).toISOString().slice(0, 10) >= hojeBR()
        const doPc = (pc.concursos as Concurso[]).filter(c => emDiaPc(c) && !lista.some(o => o.api === c.api))
        if (doPc.length) {
          lista = JOGOS.map(([api]) => lista.find(o => o.api === api) || doPc.find(o => o.api === api)).filter(Boolean) as Concurso[]
          ultimaFalhaCaixa += ` | cópia do PC (${String(pc.em).slice(0, 16)}): ${doPc.length} jogo(s)`
        }
      }
    } catch (e: any) { ultimaFalhaCaixa += ' | cópia do PC: ' + String(e?.message || e).slice(0, 60) }
  }
  // 01/12: a Caixa dá 403 pra QUALQUER servidor de nuvem (Vercel nos EUA e também o Supabase em São Paulo: testado). Do PC no
  // Brasil responde. Reserva: o espelho público loteriascaixa-api (mesmos dados da Caixa, atualizado depois de cada sorteio),
  // convertido pro formato da Caixa e lido pelo mesmo leConcurso. Só entra no jogo que faltou.
  if (!opc.direto && lista.length < JOGOS.length) {
    const faltam = JOGOS.filter(([api]) => !lista.some(c => c.api === api))
    const doEspelho: Concurso[] = [], falhasE: string[] = []
    // 08/12 (Zart: arte da Quina com o prêmio de 06/12 e a da Lotofácil sem prêmio): o espelho herokuapp parou em 04/12. Agora a 1ª
    // reserva é a api.guidi.dev.br (devolve o JSON da própria Caixa, em dia: conferido 08/12 em todos os jogos); o herokuapp fica de 2ª.
    // E concurso com o próximo sorteio já no passado é dado velho: fica de fora (melhor sem prêmio do que com o prêmio errado)
    const emDia = (c: Concurso | null) => !!c && !!c.dataProximoConcurso && dia(c.dataProximoConcurso).toISOString().slice(0, 10) >= hojeBR()
    // um jogo de cada vez, com 1,1 s entre eles: a guidi aceita uns 5 pedidos a cada poucos segundos e devolve 429 no resto
    for (const [k, [api, nome, cor]] of faltam.entries()) await (async () => {
      if (k) await new Promise(r => setTimeout(r, 1100))
      for (const [url, conv] of [[GUIDI + api + '/ultimo', (j: any) => j], [ESPELHO + api + '/latest', (j: any) => doEspelhoPraCaixa(api, j)]] as [string, (j: any) => any][]) {
        for (let t = 1; t <= 2; t++) {
          try {
            const r = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(t === 1 ? 10000 : 15000), cache: 'no-store' })
            if (!r.ok) throw new Error('HTTP ' + r.status)
            const c = leConcurso(api, nome, cor, conv(await r.json()))
            if (!c) throw new Error('resposta sem concurso')
            if (!emDia(c)) { falhasE.push(`${api}: ${url.includes('guidi') ? 'guidi' : 'herokuapp'} parado em ${c.dataApuracao}`); break }
            doEspelho.push(c); return
          } catch (e: any) {
            if (t === 2) falhasE.push(`${api}: ${String(e?.name === 'TimeoutError' ? 'demorou' : e?.message || e).slice(0, 60)}`)
            else await new Promise(r => setTimeout(r, 3000))
          }
        }
      }
    })()
    if (doEspelho.length) lista = JOGOS.map(([api]) => lista.find(o => o.api === api) || doEspelho.find(o => o.api === api)).filter(Boolean) as Concurso[]
    ultimaFalhaCaixa = (ultimaFalhaCaixa ? 'Caixa: ' + ultimaFalhaCaixa : '') + (doEspelho.length ? ` | espelho: ${doEspelho.length} jogo(s)` : '') + (falhasE.length ? ' | espelho falhou: ' + falhasE.join('; ') : '')
    fonteCaixa = doEspelho.length ? 'espelho' : 'caixa'
  } else fonteCaixa = 'caixa'
  return lista
}

// 28/11: os próximos sorteios no atendimento da lotérica (cache de 1 h: a Caixa muda o prêmio só depois de cada sorteio).
// Sem isso a Maia perguntava ao dono o prêmio estimado da Mega. Sempre "prêmio estimado", nunca promessa
let cacheCaixa: { em: number; txt: string } | null = null
export async function blocoCaixa(): Promise<string> {
  if (cacheCaixa && Date.now() - cacheCaixa.em < 3600e3) return cacheCaixa.txt
  const cs = await concursosCaixa().catch(() => [] as Concurso[])
  if (!cs.length) return ''
  const prox = cs.filter(c => c.dataProximoConcurso).sort((a, b) => +dia(a.dataProximoConcurso) - +dia(b.dataProximoConcurso))
  const txt = `\nPRÓXIMOS SORTEIOS (site da Caixa; é o prêmio ESTIMADO pela Caixa, nunca promessa de ganho; não pergunta isso ao dono):\n${prox.map(c => `- ${c.nome}: concurso ${c.numero + 1}, ${SEMANA[dia(c.dataProximoConcurso).getUTCDay()]} ${c.dataProximoConcurso.slice(0, 5)}, prêmio estimado ${reais(c.valorEstimadoProximoConcurso)}${c.acumulado ? ' (acumulado)' : ''}`).join('\n')}\nÚLTIMO RESULTADO de cada jogo (só se o cliente perguntar o resultado; conferir a cota DELE é com a equipe): ${cs.map(c => `${c.nome} ${c.numero} (${c.dataApuracao.slice(0, 5)}): ${c.listaDezenas.join(' ')}`).join(' | ')}`
  cacheCaixa = { em: Date.now(), txt }
  return txt
}

// ---------- o desenho (texto vira contorno com a Poppins: não depende de fonte instalada no servidor) ----------
// 07/12: texto e logoDataUri exportados pro anúncio do prêmio da vez (lib/maia/premio-da-vez.ts), que usa o mesmo desenho
let fontes: Record<string, any> | null = null
async function fonte(peso: 'semibold' | 'bold' | 'extrabold') {
  if (!fontes) {
    const opentype: any = (await import('opentype.js')).default || (await import('opentype.js'))
    const dir = path.join(process.cwd(), 'lib/maia/fontes')
    const abre = (f: string) => { const b = fs.readFileSync(path.join(dir, f)); return opentype.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)) }
    fontes = { semibold: abre('Poppins-SemiBold.ttf'), bold: abre('Poppins-Bold.ttf'), extrabold: abre('Poppins-ExtraBold.ttf') }
  }
  return fontes[peso]
}
export async function texto(t: string, x: number, y: number, tam: number, cor: string, peso: 'semibold' | 'bold' | 'extrabold' = 'bold', alinha: 'inicio' | 'meio' | 'fim' = 'inicio', larguraMax = 0) {
  const f = await fonte(peso)
  let w = f.getAdvanceWidth(t, tam)
  if (larguraMax && w > larguraMax) { tam = tam * larguraMax / w; w = larguraMax }
  const x0 = alinha === 'meio' ? x - w / 2 : alinha === 'fim' ? x - w : x
  return `<path d="${f.getPath(t, x0, y, tam).toPathData(1)}" fill="${cor}"/>`
}

// 28/11 (Guto: "o padrão de story branco não é o que eles usam, legal seria usar cada jogo na sua cor oficial da Loterias Caixa"):
// fundo azul-marinho da marca (o mesmo das artes do Instagram deles), selo 18+, cada jogo num cartão na cor oficial da Caixa e o
// rodapé branco com o botão laranja do WhatsApp, como nos posts do @lotericadozart. Cores conferidas no CSS de loterias.caixa.gov.br
// (28/11): Mega #209869, Lotofácil #930089, Quina #260085, +Milionária #2E3078, Timemania verde #049645 com amarelo #FFF600,
// Lotomania #F78100. Dupla Sena #A61324 (o site usa #BF194E nas bolinhas), Dia de Sorte #CB852B e Super Sete #A8CF45 pela marca dos jogos.
type Cor = { fundo: string; tinta: string; bola: string; num: string; borda?: string; forte?: string }   // forte: a cor do jogo em cima do branco, quando a oficial é clara demais
const cor = (fundo: string, extra: Partial<Cor> = {}): Cor => ({ fundo, tinta: '#ffffff', bola: fundo, num: '#ffffff', ...extra })
const CORES: [RegExp, Cor][] = [
  [/virada/, cor('#209869', { tinta: '#f5c64f', borda: '#d9a93a' })],
  [/mega/, cor('#209869')],
  [/lotofacil/, cor('#930089')],
  [/quina/, cor('#260085')],
  [/milionaria/, cor('#2e3078')],
  [/timemania/, cor('#049645', { tinta: '#fff600', bola: '#fff600', num: '#049645', borda: '#049645' })],
  [/dupla/, cor('#a61324')],
  [/dia de sorte|diadesorte/, cor('#cb852b')],
  [/lotomania/, cor('#f78100')],
  [/super ?sete/, cor('#a8cf45', { tinta: '#1f3300', bola: '#a8cf45', num: '#1f3300', forte: '#4f7a0a' })],
]
const semAcento = (s: string) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
export const corDoJogo = (nome: string, neg?: any): Cor => CORES.find(([re]) => re.test(semAcento(nome)))?.[1] || cor(neg?.marca?.cores?.secundaria || LARANJA_PADRAO)

const AZUL_PADRAO = '#0b1f5c', LARANJA_PADRAO = '#ff6a00', CINZA = '#5a6275', AZUL_CLARO = '#c9d4f7'
const TOPO_AREA = 450, FIM_AREA = 1600   // onde vão os cartões (entre o título e o rodapé)
// 10/12 (Guto, Lotérica Resolve: "tá diferente da outra? diferencia por favor, talvez usando branco de fundo com um toque azul"):
// meta.stories.tema = 'claro' desenha o fundo BRANCO, faixa fina e título na cor primária da marca, um traço da cor secundária
// embaixo do título e o rodapé numa faixa da cor primária. Os cartões dos jogos seguem nas cores oficiais da Caixa. Sem a chave,
// o padrão de sempre (azul-marinho), que é o da outra lotérica.
export const temaClaro = (neg: any) => neg?.meta?.stories?.tema === 'claro'
const BORDA_CLARA = '#dfe5f1'
async function moldura(neg: any, titulo: string, sub: string, logo: string | null) {
  const azul = neg?.marca?.cores?.primaria || AZUL_PADRAO
  if (temaClaro(neg)) {
    const laranja = neg?.marca?.cores?.secundaria || LARANJA_PADRAO
    let c = `<rect width="1080" height="1920" fill="#ffffff"/><rect width="1080" height="22" fill="${azul}"/>`
    c += `<circle cx="1010" cy="-40" r="240" fill="${azul}" fill-opacity="0.07"/><circle cx="40" cy="1480" r="280" fill="${azul}" fill-opacity="0.045"/>`
    if (logo) c += `<image href="${logo.replace(/^escuro:/, '')}" x="250" y="70" width="580" height="190" preserveAspectRatio="xMidYMid meet"/>`
    else c += await texto(String(neg?.nome || ''), 540, 200, 70, azul, 'extrabold', 'meio', 720)
    c += `<circle cx="978" cy="118" r="48" fill="none" stroke="${azul}" stroke-width="5"/>` + await texto('18+', 978, 131, 36, azul, 'extrabold', 'meio')
    c += await texto(titulo, 540, 345, 84, azul, 'extrabold', 'meio', 900)
    c += `<rect x="490" y="368" width="100" height="8" rx="4" fill="${laranja}"/>`
    c += await texto(sub, 540, 424, 36, CINZA, 'semibold', 'meio', 900)
    return c
  }
  let s = `<defs><radialGradient id="fundo" cx="50%" cy="38%" r="75%"><stop offset="0" stop-color="#1c3aa6"/><stop offset="1" stop-color="${azul}"/></radialGradient></defs>`
  s += `<rect width="1080" height="1920" fill="url(#fundo)"/>`
  if (logo) {
    // logo feito pra fundo escuro vai direto; logo comum vai numa plaquinha branca (como nos reels deles)
    if (/^escuro:/.test(logo)) s += `<image href="${logo.slice(7)}" x="250" y="70" width="580" height="190" preserveAspectRatio="xMidYMid meet"/>`
    else s += `<rect x="290" y="70" width="500" height="190" rx="36" fill="#ffffff"/><image href="${logo}" x="320" y="85" width="440" height="160" preserveAspectRatio="xMidYMid meet"/>`
  } else s += await texto(String(neg?.nome || ''), 540, 200, 70, '#ffffff', 'extrabold', 'meio', 720)
  s += `<circle cx="978" cy="118" r="48" fill="none" stroke="#ffffff" stroke-width="5"/>` + await texto('18+', 978, 131, 36, '#ffffff', 'extrabold', 'meio')
  s += await texto(titulo, 540, 352, 84, '#ffffff', 'extrabold', 'meio', 900)
  s += await texto(sub, 540, 410, 38, AZUL_CLARO, 'semibold', 'meio', 900)
  return s
}
async function rodape(neg: any) {
  const laranja = neg?.marca?.cores?.secundaria || LARANJA_PADRAO, azul = neg?.marca?.cores?.primaria || AZUL_PADRAO
  const zap = String(neg?.meta?.whatsapp_publico || neg?.contexto?.whatsapp_publico || '')
  if (temaClaro(neg)) {
    let c = `<path d="M0 1690 Q0 1640 50 1640 H1030 Q1080 1640 1080 1690 V1920 H0 Z" fill="${azul}"/>`
    c += `<rect x="90" y="1676" width="900" height="112" rx="56" fill="#ffffff"/>`
    c += await texto(zap ? `Bolões no WhatsApp ${zap}` : 'Bolões no nosso WhatsApp', 540, 1747, 44, azul, 'bold', 'meio', 820)
    c += await texto('Proibido para menores de 18 anos. Jogue com responsabilidade.', 540, 1858, 31, '#ffffff', 'semibold', 'meio', 940)
    return c
  }
  let s = `<path d="M0 1690 Q0 1640 50 1640 H1030 Q1080 1640 1080 1690 V1920 H0 Z" fill="#ffffff"/>`
  s += `<rect x="90" y="1676" width="900" height="112" rx="56" fill="${laranja}"/>`
  s += await texto(zap ? `Bolões no WhatsApp ${zap}` : 'Bolões no nosso WhatsApp', 540, 1747, 44, '#ffffff', 'bold', 'meio', 820)
  s += await texto('Proibido para menores de 18 anos. Jogue com responsabilidade.', 540, 1858, 31, azul, 'semibold', 'meio', 940)
  return s
}
export async function logoDataUri(neg: any): Promise<string | null> {
  // 10/12: no tema claro, o logo de fundo claro (marca.logo_path) primeiro
  const claroLogo = temaClaro(neg) ? neg?.marca?.logo_path || neg?.marca?.logo_horizontal || neg?.marca?.logo : null
  const escuro = claroLogo ? null : neg?.marca?.logo_fundo_escuro || neg?.marca?.logo_escuro
  const p = claroLogo || escuro || neg?.marca?.logo_horizontal || neg?.marca?.logo
  if (!p) return null
  try {
    let buf: Buffer
    if (/^https?:/.test(p)) { const r = await fetch(p, { signal: AbortSignal.timeout(20000) }); if (!r.ok) return null; buf = Buffer.from(await r.arrayBuffer()) }
    else buf = await db.baixa(p)
    const sharp = (await import('sharp')).default
    const png = await sharp(buf).resize({ width: 900, height: 300, fit: 'inside', withoutEnlargement: true }).png().toBuffer()
    return (escuro ? 'escuro:' : '') + 'data:image/png;base64,' + png.toString('base64')
  } catch { return null }
}
async function png(svg: string): Promise<Buffer> {
  const sharp = (await import('sharp')).default
  return sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920">${svg}</svg>`)).png().toBuffer()
}
const semAcentoStory = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
const nomeDoBolao = (b: any) => [b.jogo, b.numeros_por_jogo ? b.numeros_por_jogo + ' números' : '', typeof b.preco_cota === 'number' ? 'R$ ' + String(b.preco_cota).replace('.', ',') : ''].filter(Boolean).join(' ')
const valor = (v: any) => (typeof v === 'number' ? reais(v) : String(v || ''))

export async function svgResultados(neg: any, cs: Concurso[], logo: string | null) {
  const ultimo = cs.map(c => c.dataApuracao).sort((a, b) => +dia(b) - +dia(a))[0]
  const res = cs.filter(c => c.dataApuracao === ultimo)
  let s = await moldura(neg, 'Resultados', `Sorteios de ${SEMANA[dia(ultimo).getUTCDay()]}, ${ultimo.slice(0, 5)}`, logo)
  // cartão: à esquerda o nome do jogo na cor dele; à direita as dezenas em bolinhas na cor do jogo. Muitos jogos no dia: tudo encolhe até caber
  const ESQ = 290, DIR = 900 - ESQ - 50, por = (n: number) => (n <= 8 ? n : n <= 16 ? Math.ceil(n / 2) : Math.ceil(n / 3))
  const medidas = (k: number) => res.map(c => {
    const n = c.listaDezenas.length, p = por(n), linhas = Math.ceil(n / p), g = 12 * k
    const d = Math.min(92 * k, (DIR - (p - 1) * g) / p)
    return { c, p, linhas, g, d, h: Math.max(190 * k, linhas * d + (linhas - 1) * g + 52 * k) }
  })
  let k = 1, m = medidas(k), vao = 22
  while (k > 0.5 && m.reduce((t, x) => t + x.h, 0) + vao * (m.length - 1) > FIM_AREA - TOPO_AREA) { k -= 0.04; m = medidas(k); vao = 16 }
  const total = m.reduce((t, x) => t + x.h, 0) + vao * (m.length - 1)
  let y = TOPO_AREA + Math.max(0, (FIM_AREA - TOPO_AREA - total) / 2)
  for (const { c, p, linhas, g, d, h } of m) {
    const k2 = corDoJogo(c.nome)
    s += `<rect x="90" y="${y}" width="900" height="${h}" rx="28" fill="#ffffff"${temaClaro(neg) ? ` stroke="${BORDA_CLARA}" stroke-width="3"` : ''}/>`
    s += `<rect x="90" y="${y}" width="${ESQ}" height="${h}" rx="28" fill="${k2.fundo}"/><rect x="${90 + ESQ - 30}" y="${y}" width="30" height="${h}" fill="${k2.fundo}"/>`
    const meio = y + h / 2, tNome = Math.min(46, h * 0.24)
    s += await texto(c.nome, 90 + ESQ / 2, meio - (c.acumulado ? tNome * 0.25 : 0), tNome, k2.tinta, 'extrabold', 'meio', ESQ - 40)
    s += await texto(`concurso ${c.numero}`, 90 + ESQ / 2, meio + tNome * (c.acumulado ? 0.75 : 1), Math.min(27, h * 0.15), k2.tinta, 'semibold', 'meio', ESQ - 40)
    if (c.acumulado) s += await texto('ACUMULOU', 90 + ESQ / 2, meio + tNome * 1.65, Math.min(26, h * 0.14), k2.tinta, 'extrabold', 'meio', ESQ - 40)
    const n = c.listaDezenas, x0 = 90 + ESQ + 25, alturaBolas = linhas * d + (linhas - 1) * g
    for (let i = 0; i < n.length; i++) {
      const lin = Math.floor(i / p), naLinha = Math.min(p, n.length - lin * p), larg = naLinha * d + (naLinha - 1) * g
      const cx = x0 + (DIR - larg) / 2 + (i % p) * (d + g) + d / 2, cy = y + (h - alturaBolas) / 2 + lin * (d + g) + d / 2
      s += `<circle cx="${cx}" cy="${cy}" r="${d / 2}" fill="${k2.bola}"${k2.borda ? ` stroke="${k2.borda}" stroke-width="3"` : ''}/>` + await texto(n[i], cx, cy + d * 0.165, d * 0.46, k2.num, 'extrabold', 'meio')
    }
    y += h + vao
  }
  return { svg: s + await rodape(neg), data: ultimo, jogos: res.map(c => c.nome) }
}
export async function svgProximos(neg: any, cs: Concurso[], logo: string | null) {
  // 08/12 (regra da loja: nunca falar de sorteio que já passou): concurso com a data do próximo sorteio no passado é dado velho e sai
  const prox = cs.filter(c => c.dataProximoConcurso && dia(c.dataProximoConcurso).toISOString().slice(0, 10) >= hojeBR()).sort((a, b) => +dia(a.dataProximoConcurso) - +dia(b.dataProximoConcurso) || b.valorEstimadoProximoConcurso - a.valorEstimadoProximoConcurso)
  let s = await moldura(neg, 'Próximos sorteios', 'Prêmios estimados pela Caixa', logo)
  const vao = 16, h = Math.min(170, (FIM_AREA - TOPO_AREA - vao * (prox.length - 1)) / Math.max(1, prox.length))
  let y = TOPO_AREA + Math.max(0, (FIM_AREA - TOPO_AREA - (h * prox.length + vao * (prox.length - 1))) / 2)
  for (const c of prox) {
    const d = dia(c.dataProximoConcurso), k = corDoJogo(c.nome)
    s += `<rect x="90" y="${y}" width="900" height="${h}" rx="26" fill="${k.fundo}"${k.borda ? ` stroke="${k.borda}" stroke-width="4"` : ' stroke="#ffffff" stroke-opacity="0.22" stroke-width="2"'}/>`
    s += await texto(c.nome, 130, y + h * 0.47, Math.min(46, h * 0.31), k.tinta, 'extrabold', 'inicio', 400)
    s += await texto(`${SEMANA[d.getUTCDay()]}, ${c.dataProximoConcurso.slice(0, 5)}${c.acumulado ? ' · acumulada' : ''}`, 130, y + h * 0.78, Math.min(28, h * 0.19), k.tinta, 'semibold', 'inicio', 400)
    s += await texto('prêmio estimado', 950, y + h * 0.36, Math.min(24, h * 0.16), k.tinta, 'semibold', 'fim')
    s += await texto(reais(c.valorEstimadoProximoConcurso), 950, y + h * 0.74, Math.min(50, h * 0.33), k.tinta, 'extrabold', 'fim', 420)
    y += h + vao
  }
  return { svg: s + await rodape(neg), jogos: prox.map(c => c.nome) }
}
// um bolão num cartão da cor do jogo, com a cota numa plaquinha branca à direita (usado na lista e embaixo da foto)
async function cartaoBolao(neg: any, b: any, y: number, h: number) {
  const k = corDoJogo(String(b.jogo || ''), neg), f = Math.min(1, h / 220)
  let s = `<rect x="90" y="${y}" width="900" height="${h}" rx="28" fill="${k.fundo}"${k.borda ? ` stroke="${k.borda}" stroke-width="6"` : ' stroke="#ffffff" stroke-opacity="0.22" stroke-width="2"'}/>`
  const linhas: [string, number, 'extrabold' | 'semibold'][] = [[String(b.jogo || 'Bolão'), 50 * f, 'extrabold']]
  if (b.premio_estimado) linhas.push([`prêmio estimado ${valor(b.premio_estimado)}`, 29 * f, 'semibold'])
  const jogo = [b.jogos ? `${b.jogos} ${b.jogos > 1 ? 'jogos' : 'jogo'}` : '', b.numeros_por_jogo ? `${b.jogos ? 'de ' : ''}${b.numeros_por_jogo} números` : '', b.cotas ? `· ${b.cotas} cotas` : ''].filter(Boolean).join(' ')
  if (jogo) linhas.push([jogo, 29 * f, 'semibold'])
  const alt = linhas.reduce((t, [, tam]) => t + tam * 1.3, 0)
  let ty = y + (h - alt) / 2
  for (const [t, tam, peso] of linhas) { ty += tam * 1.3; s += await texto(t, 130, ty - tam * 0.3, tam, k.tinta, peso, 'inicio', b.preco_cota ? 540 : 820) }
  if (b.preco_cota) {
    const bh = Math.min(h - 40, 150), by = y + (h - bh) / 2
    s += `<rect x="710" y="${by}" width="250" height="${bh}" rx="22" fill="#ffffff"/>`
    s += await texto('cota', 835, by + bh * 0.36, 26 * Math.min(1, bh / 150), CINZA, 'semibold', 'meio')
    s += await texto(valor(b.preco_cota), 835, by + bh * 0.78, 54 * Math.min(1, bh / 150), k.forte || k.fundo, 'extrabold', 'meio', 220)
  }
  return s
}
// o bolão do dia: itens de lib/maia/boloes.ts (jogo, sorteio, premio_estimado, numeros_por_jogo, jogos, cotas, preco_cota, esgotado)
export async function svgBolao(neg: any, itens: any[], logo: string | null) {
  const vivos = itens.filter(i => !i.esgotado).slice(0, 6)
  let s = await moldura(neg, vivos.length > 1 ? 'Bolões de hoje' : 'Bolão de hoje', 'Garanta a sua cota', logo)
  const vao = 22, h = Math.min(230, (FIM_AREA - TOPO_AREA - vao * (vivos.length - 1)) / Math.max(1, vivos.length))
  let y = TOPO_AREA + Math.max(0, (FIM_AREA - TOPO_AREA - (h * vivos.length + vao * (vivos.length - 1))) / 2)
  for (const b of vivos) { s += await cartaoBolao(neg, b, y, h); y += h + vao }
  return { svg: s + await rodape(neg), qtd: vivos.length }
}
// 28/11: a foto que a equipe mandou (a ficha/arte do bolão) no meio do story, com moldura na cor do jogo e o cartão do bolão embaixo
export async function svgBolaoFoto(neg: any, foto: { uri: string; w: number; h: number }, itens: any[], logo: string | null, opc: { titulo?: string } = {}) {
  const vivos = itens.filter(i => !i.esgotado).slice(0, 3)
  let s = await moldura(neg, opc.titulo || (vivos.length > 1 ? 'Bolões de hoje' : 'Bolão de hoje'), 'Garanta a sua cota', logo)
  const k = corDoJogo(String(vivos[0]?.jogo || ''), neg)
  // 03/12 (Guto, Zart): o padrão da arte do bolão tem a faixa do PRÊMIO ESTIMADO em cima da foto ("R$ 2 MILHÕES · SORTEIO HOJE, 03/12").
  // Com um bolão só e o prêmio conhecido (da equipe ou da Caixa), a faixa entra e o cartão de baixo não repete o prêmio
  const premio = vivos.length === 1 && vivos[0].premio_estimado ? vivos[0] : null
  let topoFoto = TOPO_AREA
  if (premio) {
    const fy = TOPO_AREA + 10, fh = 230
    s += `<rect x="90" y="${fy}" width="900" height="${fh}" rx="28" fill="${k.fundo}" stroke="#ffffff" stroke-width="5"/>`
    s += `<rect x="330" y="${fy - 30}" width="420" height="62" rx="31" fill="#ffffff"/>` + await texto('PRÊMIO ESTIMADO', 540, fy + 14, 36, k.forte || k.fundo, 'extrabold', 'meio', 380)
    s += await texto(valor(premio.premio_estimado).toUpperCase(), 540, fy + 145, 112, k.tinta, 'extrabold', 'meio', 860)
    const sd = String(premio.sorteio || '').match(/(\d{1,2})\/(\d{1,2})/), hoje = hojeBR().slice(8, 10) + '/' + hojeBR().slice(5, 7)
    if (sd) {
      const dm = sd[1].padStart(2, '0') + '/' + sd[2].padStart(2, '0')
      const anoS = +hojeBR().slice(0, 4) + (+dm.slice(3) < +hojeBR().slice(5, 7) ? 1 : 0)   // 15/12: 01/01 da Virada é do ano que vem
      const ds = dia(`${dm}/${anoS}`)
      s += await texto(dm === hoje ? `SORTEIO HOJE, ${dm}` : `SORTEIO ${SEMANA[ds.getUTCDay()].toUpperCase()}, ${dm}`, 540, fy + 205, 36, k.tinta, 'semibold', 'meio', 800)
    }
    topoFoto = fy + fh + 30
  }
  const hc = vivos.length <= 1 ? 210 : vivos.length === 2 ? 150 : 120, vao = 16
  const blocoCartoes = vivos.length ? hc * vivos.length + vao * (vivos.length - 1) : 0
  const topoCartoes = FIM_AREA - blocoCartoes
  const caixaH = topoCartoes - topoFoto - (vivos.length ? 34 : 0) - 24, borda = 12
  const esc = Math.min((900 - 2 * borda) / foto.w, (caixaH - 2 * borda) / foto.h)
  const w = foto.w * esc, h = foto.h * esc, x = 540 - w / 2, y = topoFoto + 10 + (caixaH - 2 * borda - h) / 2 + borda
  s += `<rect x="${x - borda}" y="${y - borda}" width="${w + 2 * borda}" height="${h + 2 * borda}" rx="34" fill="${vivos.length === 1 ? k.fundo : '#ffffff'}"${k.borda && vivos.length === 1 ? ` stroke="${k.borda}" stroke-width="5"` : vivos.length !== 1 && temaClaro(neg) ? ` stroke="${BORDA_CLARA}" stroke-width="3"` : ''}/>`
  s += `<clipPath id="foto"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="24"/></clipPath><image href="${foto.uri}" x="${x}" y="${y}" width="${w}" height="${h}" clip-path="url(#foto)" preserveAspectRatio="xMidYMid slice"/>`
  let yc = topoCartoes
  for (const b of vivos) { s += await cartaoBolao(neg, premio ? { ...b, premio_estimado: null } : b, yc, hc); yc += hc + vao }
  return { svg: s + await rodape(neg), qtd: vivos.length }
}
// 15/12 (Guto, Zart: "em alguns ela mandou o bolão certinho e em outros sem a moldura"): a foto do bolão que vai na CONVERSA
// sai sempre na moldura da lotérica (a mesma dos stories), também a da Virada. Guarda ao lado do original, com o bolão no nome
// (preço corrigido = imagem nova). Sem o bilhete limpo, devolve null (quem chama decide).
export async function fotoComMoldura(neg: any, caminho: string, itens: any[], opc: { titulo?: string } = {}): Promise<string | null> {
  const vivos = itens.filter(i => !i.esgotado)
  if (!vivos.length) return null
  const chave = vivos.map(i => [i.jogo, i.numeros_por_jogo, i.preco_cota, i.premio_estimado, opc.titulo].join('|')).join('/')
  let hash = 0; for (const ch of chave) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0
  const destino = String(caminho).replace(/\.[a-z0-9]+$/i, '') + '-moldura-' + hash.toString(36) + '.jpg'
  if (await db.baixa(destino).then(b => !!b?.length).catch(() => false)) return destino
  const limpa = await fotoSemCodigo(neg, caminho).catch(() => null)
  const ft = limpa ? await fotoDataUri(limpa).catch(() => null) : null
  if (!ft) return null
  const { svg } = await svgBolaoFoto(neg, ft, vivos, await logoDataUri(neg), opc)
  const sharp = (await import('sharp')).default
  await db.sobe(destino, await sharp(await png(svg)).jpeg({ quality: 88 }).toBuffer(), 'image/jpeg')
  return destino
}
// 01/12 (Lotérica do Zart): a equipe manda ARTE PRONTA (vertical, já com logo, prêmio, preço e o aviso dos 18 anos). Ela vira o
// story do jeito que veio: sem moldura e sem o cartão embaixo (o cartão repetia a arte e chegou a afirmar "cota R$ 25" onde a
// arte dizia "a partir de R$ 25"). Foto comum (o bilhete na mão, a ficha) segue no padrão aprovado em 28/11.
export async function artePronta(caminho: string): Promise<Buffer | null> {
  const sharp = (await import('sharp')).default
  const buf = await db.baixa(caminho)
  const m = await sharp(buf).rotate().metadata()
  const w = (m.orientation && m.orientation >= 5 ? m.height : m.width) || 0, h = (m.orientation && m.orientation >= 5 ? m.width : m.height) || 0
  if (!w || !h || h / w < 1.6) return null
  return sharp(buf).rotate().resize({ width: 1080, height: 1920, fit: 'contain', background: '#0B1F5C' }).png().toBuffer()
}

// 01/12: a foto do RECIBO do bolão sem o código do bilhete e sem o rodapé (sequência longa, código repetido, QR code): a IA acha
// os dois lugares e a foto sai com o código de cima coberto e cortada logo depois de "TOTAL DE N COTAS". Guarda ao lado do
// original ("-limpa.jpg") pra não pagar a IA de novo. Sem certeza dos dois lugares, devolve null (a foto não vai pro story).
export async function fotoSemCodigo(neg: any, caminho: string): Promise<string | null> {
  const destino = String(caminho).replace(/\.[a-z0-9]+$/i, '') + '-limpa.jpg'
  if (await db.baixa(destino).then(b => !!b?.length).catch(() => false)) return destino
  const sharp = (await import('sharp')).default
  const orig = await sharp(await db.baixa(caminho)).rotate().jpeg({ quality: 90 }).toBuffer()
  const meta = await sharp(orig).metadata()
  const W = meta.width || 0, H = meta.height || 0
  if (!W || !H) return null
  const { emJson } = await import('./ia')
  const r: any = await emJson(
    'Tu localizas partes de uma FOTO de um recibo de bolão das Loterias Caixa. Responde só com posições em FRAÇÃO da largura e da altura da foto inteira (0 = esquerda/topo, 1 = direita/baixo). Não inventa: se não enxergar, devolve null.',
    `Na foto, ache:
1) "codigo": o retângulo da linha do CÓDIGO do bilhete que fica logo ABAIXO de "COTA n/n" (letras e números com hífen, ex.: A429-E915E4F004D6828911-9). Só essa linha.
2) "corte": a altura (y) logo ABAIXO da linha "ESTE RECIBO PARTICIPA COM 1 COTA DO TOTAL DE N COTAS" (ou, se ela não aparecer, logo abaixo de "PREÇO TOTAL"). Tudo abaixo disso (sequência longa de números, BOA SORTE, validade, código repetido e QR code) vai sair da foto.
Devolve {"codigo":{"x1":0.1,"y1":0.2,"x2":0.8,"y2":0.24},"corte":0.7}`,
    [{ b64: (await sharp(orig).resize({ width: 1200, height: 1600, fit: 'inside' }).jpeg({ quality: 85 }).toBuffer()).toString('base64'), mime: 'image/jpeg' }],
    { uso: { tipo: 'peca_foto', negocio_id: neg?.id || null } })
  const c = r?.codigo, corte = Number(r?.corte)
  const ok = (v: any) => typeof v === 'number' && v >= 0 && v <= 1
  if (!c || ![c.x1, c.y1, c.x2, c.y2].every(ok) || c.x2 <= c.x1 || c.y2 <= c.y1 || !(corte > 0.35 && corte <= 1) || c.y2 >= corte) return null
  // folga: a IA erra uns pixels; a faixa do código pega um pouco mais pros lados e pra cima/baixo
  const x = Math.max(0, Math.floor((c.x1 - 0.04) * W)), y = Math.max(0, Math.floor((c.y1 - 0.015) * H))
  const w = Math.min(W - x, Math.ceil((c.x2 - c.x1 + 0.08) * W)), h = Math.min(H - y, Math.ceil((c.y2 - c.y1 + 0.03) * H))
  const alto = Math.min(H, Math.ceil((corte + 0.01) * H))
  const tampa = await sharp({ create: { width: w, height: h, channels: 3, background: '#e9eaec' } }).png().toBuffer()
  const buf = await sharp(await sharp(orig).composite([{ input: tampa, left: x, top: y }]).toBuffer())
    .extract({ left: 0, top: 0, width: W, height: Math.max(alto, y + h + 10) }).jpeg({ quality: 90 }).toBuffer()
  await db.sobe(destino, buf, 'image/jpeg')
  return destino
}

// a foto do armazenamento, virada certa (EXIF) e reduzida, pra entrar no SVG
async function fotoDataUri(caminho: string) {
  const sharp = (await import('sharp')).default
  const { data, info } = await sharp(await db.baixa(caminho)).rotate().resize({ width: 1000, height: 1100, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 88 }).toBuffer({ resolveWithObject: true })
  return { uri: 'data:image/jpeg;base64,' + data.toString('base64'), w: info.width, h: info.height }
}

// ---------- gera, guarda e pede a aprovação ----------
type Lote = 'manha' | 'bolao'
// 08/12: cada imagem do lote do bolão leva a CHAVE do que ela mostra (o caminho da foto que a equipe mandou, ou "lista:..." pros
// bolões só em texto). Lote antigo (antes de 08/12, uma imagem por lote) não tem a chave na imagem: vem das fotos/lista do lote
export const chaveDaImg = (ev: any, im: any): string | null => im?.chave || im?.foto || ((ev?.detalhe?.imgs || []).length === 1 ? (ev.detalhe.fotos?.[0] || ev.detalhe.lista || null) : null)
// tudo que um lote do bolão já cobre (as chaves das imagens, as fotos, a lista e as fotos que foram parar na lista)
export const chavesDoLote = (ev: any): string[] => [...new Set([...(ev?.detalhe?.imgs || []).map((im: any) => chaveDaImg(ev, im)), ...(ev?.detalhe?.fotos || []), ...(ev?.detalhe?.fotos_na_lista || []), ev?.detalhe?.lista].filter(Boolean) as string[])]
// opc.prontas: as imagens de um pedido anterior que ainda não foi respondido (chave → imagem). Se o bolão é o mesmo, a imagem é
// reaproveitada (não monta de novo e não manda de novo pra operação: vai marcada ja_mostrada)
export async function geraLote(neg: any, lote: Lote, opc: { itens?: any[]; concursos?: Concurso[]; jaPostadas?: string[]; prontas?: Map<string, any> } = {}) {
  const logo = await logoDataUri(neg)
  const data = hojeBR(), imgs: { tipo: string; caminho: string }[] = []
  const guarda = async (tipo: string, svg: string) => {
    const caminho = `${neg.id}/stories/${data}-${tipo}-${Math.random().toString(36).slice(2, 6)}.png`
    await db.sobe(caminho, await png(svg), 'image/png'); imgs.push({ tipo, caminho })
  }
  if (lote === 'manha') {
    const cs = opc.concursos || await concursosCaixa()
    if (!cs.length) throw new Error('o site da Caixa não respondeu')
    // 16/12 (Resolve): meta.stories.modelo = 'por_jogo': um story por jogo, próximos sorteios claro e a Virada (stories-por-jogo.ts)
    const { modeloPorJogo, artesPorJogo } = await import('./stories-por-jogo')
    if (modeloPorJogo(neg)) {
      for (const a of await artesPorJogo(neg, cs)) {
        const ext = a.tipo === 'virada' || a.tipo.startsWith('fixa') ? 'jpg' : 'png'
        const caminho = `${neg.id}/stories/${data}-${a.tipo}-${Math.random().toString(36).slice(2, 6)}.${ext}`
        await db.sobe(caminho, a.buf, ext === 'jpg' ? 'image/jpeg' : 'image/png'); imgs.push({ tipo: a.tipo, caminho, titulo: a.titulo } as any)
      }
    } else {
      await guarda('resultados', (await svgResultados(neg, cs, logo)).svg)
      await guarda('proximos', (await svgProximos(neg, cs, logo)).svg)
    }
  } else {
    // 08/12 (regra da loja: nunca falar de sorteio que já passou): bolão com a data do sorteio no passado não entra no story
    const { sorteioPassou } = await import('./regras-conteudo')
    const vivos = (opc.itens || []).filter(i => !i.esgotado && !sorteioPassou(i))
    if (!vivos.length) throw new Error('sem bolão do dia pra montar o story')
    // 03/12 (Guto): o prêmio estimado vai na arte. Se a equipe não mandou, vem da Caixa (o próximo concurso do jogo, na data do sorteio
    // do bolão quando ela veio). Caixa fora do ar: a arte sai sem a faixa, como antes
    const semPremio = vivos.filter(i => !i.premio_estimado)
    if (semPremio.length) {
      const so = (t: string) => semAcentoStory(t).replace(/[^a-z0-9+]/g, '')
      const cs: Concurso[] = await Promise.resolve(opc.concursos || concursosCaixa()).catch(() => [])
      for (const i of semPremio) {
        const c = cs.find(c => so(c.nome) === so(String(i.jogo || '')))
        if (!c || !c.valorEstimadoProximoConcurso || !c.dataProximoConcurso) continue
        // 08/12: o recibo traz o número do concurso; o prêmio só entra se for o MESMO concurso que a Caixa diz que é o próximo
        if (Number(i.concurso) && Number(i.concurso) !== (c.numeroProximo || c.numero + 1)) continue
        const sd = String(i.sorteio || '').match(/(\d{1,2})\/(\d{1,2})/)
        if (sd && !c.dataProximoConcurso.startsWith(sd[1].padStart(2, '0') + '/' + sd[2].padStart(2, '0'))) continue
        i.premio_estimado = c.valorEstimadoProximoConcurso
        if (!i.sorteio) i.sorteio = c.dataProximoConcurso.slice(0, 5)
      }
    }
    // 28/11: um story por foto que a equipe mandou (a foto + o cartão do bolão); os bolões que vieram só em texto ficam no story da lista.
    // Foto que já foi postada hoje não volta (a menina manda uma foto por vez: cada uma nova gera só o story dela)
    const fotos = [...new Set(vivos.map(i => i.foto).filter(Boolean))].filter(f => !(opc.jaPostadas || []).includes(f)).slice(0, 6) as string[]
    const naLista: string[] = []
    for (const f of fotos) {
      // 08/12: a mesma foto, com os mesmos bolões, já estava no pedido anterior (ainda sem resposta): reaproveita a imagem
      const titulo = vivos.filter(i => i.foto === f).map(nomeDoBolao).join(' e ')
      const pr = opc.prontas?.get(f)
      if (pr?.caminho && pr.titulo === titulo) { imgs.push({ tipo: pr.tipo, caminho: pr.caminho, foto: f, titulo, chave: f, ja_mostrada: true } as any); continue }
      // 01/12: a foto do BILHETE também é comprida (9:16) e saía crua como se fosse arte. Só é arte pronta quando a descrição da
      // mídia (o que a IA viu ao chegar) fala em arte/divulgação e não em recibo/bilhete
      const md: any = await db.um('midias', { path: f }).catch(() => null)
      const desc = semAcentoStory(String(md?.descricao || ''))
      // 02/12 (Zart): a arte pronta da Amanda mostra o recibo dentro ("Arte da Lotérica do Zart com recibo do bolão...") e saía
      // remontada na moldura da Maia. Arte com a marca, o WhatsApp ou o 18+ é arte pronta mesmo falando em recibo
      const ehArte = /\barte\b|divulga/.test(desc) && (!/recibo|bilhete|comprovante de aposta/.test(desc) || /arte (de anuncio|da |do |pronta)|pronta para anuncio|whatsapp|18\+/.test(desc))
      const arte = ehArte ? await artePronta(f).catch(() => null) : null
      if (arte) {
        const caminho = `${neg.id}/stories/${data}-bolao-arte-${Math.random().toString(36).slice(2, 6)}.png`
        await db.sobe(caminho, arte, 'image/png'); imgs.push({ tipo: 'bolao-arte', caminho, foto: f, titulo, chave: f } as any)
        continue
      }
      // 01/12 (Guto/Amanda): o código do bilhete (em cima, abaixo de "COTA x/y") e o rodapé (sequência longa, código repetido e QR)
      // não podem ir pro Instagram. A foto vai limpa; se a Maia não conseguir achar os dois lugares, o bolão vai pro story da lista
      const limpa = await fotoSemCodigo(neg, f).catch(() => null)
      const ft = limpa ? await fotoDataUri(limpa).catch(() => null) : null
      if (ft) { await guarda('bolao-foto', (await svgBolaoFoto(neg, ft, vivos.filter(i => i.foto === f), logo)).svg); Object.assign(imgs[imgs.length - 1], { foto: f, titulo, chave: f }) }
      else { vivos.forEach(i => { if (i.foto === f) i.foto = null }); naLista.push(f) }   // a foto sumiu: o bolão vai pro story da lista
    }
    const semFoto = vivos.filter(i => !i.foto)
    const lista = semFoto.length ? 'lista:' + semFoto.map(i => i.jogo + i.preco_cota).join('|') : null
    if (lista && !(opc.jaPostadas || []).includes(lista)) {
      const pr = opc.prontas?.get(lista)
      if (pr?.caminho) imgs.push({ tipo: 'bolao', caminho: pr.caminho, titulo: 'lista dos bolões', chave: lista, ja_mostrada: true } as any)
      else { await guarda('bolao', (await svgBolao(neg, semFoto, logo)).svg); Object.assign(imgs[imgs.length - 1], { titulo: 'lista dos bolões', chave: lista }) }
    }
    if (!imgs.length) return null
    // 08/12 (Guto: "64 pedidos em 8 dias"): antes cada story era um pedido (com os próprios botões). Agora TODOS os stories do bolão
    // do dia vão num pedido só, com "Postar tudo" / "Agora não". Bolão que chega depois de aprovado vira um pedido só com ele
    // (os já postados ficam de fora: jaPostadas); o que chega antes da resposta troca o pedido (bolaoDoDiaChegou)
    const comLista = imgs.some((im: any) => im.chave === lista)
    const det = {
      data, lote, imgs, status: 'aguardando', fotos: imgs.map((im: any) => im.foto).filter(Boolean),
      ...(naLista.length ? { fotos_na_lista: naLista } : {}), ...(comLista && lista ? { lista } : {}),
      titulo: imgs.map((im: any) => im.titulo).filter(Boolean).join('; '),
    }
    const ev = await db.evento('story_lote', neg.id, det)
    return { ...ev, detalhe: det }
  }
  const ev = await db.evento('story_lote', neg.id, { data, lote, imgs, status: 'aguardando' })
  return { ...ev, detalhe: { data, lote, imgs, status: 'aguardando' } }
}
const loteDoDia = async (negocio_id: string, lote: Lote, data = hojeBR()) =>
  (await db.lista('eventos', { negocio_id, tipo: 'story_lote' }, { ordem: 'criado_em', desc: true, limite: 20 })).find(e => e.detalhe?.data === data && e.detalhe?.lote === lote) || null

export async function pedeAprovacao(neg: any, ev: any) {
  // 28/12 (Guto, Resolve: "tira a aprovação"): com direto = true, tudo sai sem botão e a operação recebe o aviso do que saiu
  if (neg?.meta?.stories?.direto === true || (ev.detalhe?.lote === 'manha' && manhaDireto(neg))) return postaDireto(neg, ev)
  const { conversaDaOperacao, mandaImagem, mandaBotoes } = await import('./canal')
  const cv = await conversaDaOperacao(neg)
  // 08/12: a imagem que já foi no pedido anterior (trocado por este) não vai de novo: só as novas
  const imgs: any[] = ev.detalhe.imgs || [], novas = imgs.filter(im => !im.ja_mostrada)
  for (const im of novas) await mandaImagem(cv, (await db.link(im.caminho, 3 * 86400))!, '')
  const n = imgs.length, k = novas.length
  const res = imgs.filter((im: any) => /^resultado-/.test(im.tipo)).length
  const qual = ev.detalhe.lote === 'manha' ? (res ? `Os ${n} stories de hoje: ${res} ${res === 1 ? 'resultado' : 'resultados'}, próximos sorteios${imgs.some((im: any) => im.tipo === 'virada') ? ', Mega da Virada' : ''}${imgs.filter((im: any) => /^fixa/.test(im.tipo)).map((im: any) => ', ' + im.titulo).join('')}.` : 'Os stories de hoje: resultados e próximos sorteios.')
    : k < n ? `Chegou mais ${k === 1 ? '1 bolão' : k + ' bolões'}. Com ${n - k === 1 ? 'o de antes' : `os ${n - k} de antes`}, são ${n} stories do bolão esperando.`
    : n > 1 ? `Os ${n} stories do bolão de hoje.` : ev.detalhe.titulo ? `Story do bolão: ${ev.detalhe.titulo}.` : 'O story do bolão de hoje.'
  await mandaBotoes(cv, `${qual} ${n > 1 ? 'Posto todos no Instagram?' : 'Posto no Instagram?'}`, [{ id: `story:${ev.id}:sim`, titulo: n > 1 ? 'Postar tudo' : 'Postar' }, { id: `story:${ev.id}:nao`, titulo: 'Agora não' }])
  return { pediu: true, lote: ev.id, imagens: n, novas: k }
}

// 08/12: o lote da manhã sem botão (meta.stories.manha_direto). Posta e avisa a operação curto. Deu erro: o lote fica 'erro', a
// equipe é avisada e, quando o bolão do dia chegar, a Maia tenta de novo esse mesmo lote (bolaoDoDiaChegou)
async function postaDireto(neg: any, ev: any) {
  const manha = ev.detalhe?.lote === 'manha'
  const { conversaDaOperacao, mandaTexto, avisaEquipe } = await import('./canal')
  try {
    const r: any = await publicaLote(neg, ev.id, manha ? 'direto_manha' : 'direto')
    if (r?.postado) {
      const cv = await conversaDaOperacao(neg)
      await mandaTexto(cv, `Postei os stories ${manha ? 'da manhã' : 'do bolão'}: ${r.postado} ${r.postado === 1 ? 'imagem' : 'imagens'}.`).catch(() => null)
    }
    return { ...r, direto: true }
  } catch (e: any) {
    const erro = String(e?.message || e).slice(0, 300)
    const atual = await db.um('eventos', { id: ev.id }).catch(() => null)
    await db.atualiza('eventos', { id: ev.id }, { detalhe: { ...(atual?.detalhe || ev.detalhe), status: 'erro', erro } }).catch(() => null)
    await avisaEquipe(manha ? 'story da manhã não postou' : 'story do bolão não postou', `${neg.nome}: ${erro}`, neg.id).catch(() => null)
    return { erro, direto: true }
  }
}

export async function publicaLote(neg: any, evento_id: string | number, por: string) {
  const ev = await db.um('eventos', { id: evento_id, tipo: 'story_lote' })
  if (!ev) throw new Error('lote de stories não existe')
  const st = ev.detalhe?.status
  if (st === 'postado' || st === 'repetido') return { ja: true }
  if (st === 'substituido') return { substituido: true }   // chegou foto nova e saiu um lote mais novo
  // 08/12: o "Postar" clicado duas vezes (ou o botão e o "pode postar" escrito juntos): o lote que está saindo não sai de novo
  if (st === 'postando' && Date.now() - Date.parse(ev.detalhe.postando_em || 0) < 5 * 60e3) return { ja: true, postando: true }
  // 08/12 (regra da loja: nunca falar de sorteio que já passou): lote de outro dia não sai (o resultado e o bolão de ontem falam
  // de sorteio que já passou). Fica 'vencido'
  if (ev.detalhe?.data && ev.detalhe.data !== hojeBR()) {
    await db.atualiza('eventos', { id: ev.id }, { detalhe: { ...ev.detalhe, status: 'vencido' } })
    return { vencido: true }
  }
  // 02/12 (Zart): duas montagens rodaram juntas, saíram 2 pedidos da mesma foto e a Amanda aprovou os dois (story repetido no
  // Instagram). 08/12: com o lote do dia num pedido só, olha imagem por imagem: a foto (ou a lista) que já saiu hoje fica de fora
  const imgs: any[] = (ev.detalhe.imgs || []).map((im: any) => ({ ...im }))
  if (ev.detalhe?.lote === 'bolao') {
    const hoje = (await db.lista('eventos', { negocio_id: ev.negocio_id, tipo: 'story_lote' }, { ordem: 'criado_em', desc: true, limite: 60 }))
      .filter((e: any) => String(e.id) !== String(ev.id) && e.detalhe?.data === ev.detalhe.data && e.detalhe?.lote === 'bolao' && ['postado', 'postando'].includes(e.detalhe?.status))
    const saiu = new Set(hoje.flatMap(chavesDoLote))
    for (const im of imgs) { const k = chaveDaImg(ev, im); if (!im.ig_id && k && saiu.has(k)) im.pulada = 'já postada hoje' }
    if (imgs.every(im => im.pulada)) {
      await db.atualiza('eventos', { id: ev.id }, { detalhe: { ...ev.detalhe, status: 'repetido' } })
      return { ja: true }
    }
  }
  const { publicaStoryIG } = await import('./social')
  // imagem por imagem, guardando o id de cada uma: se uma falhar no meio, as que já saíram não saem de novo na próxima tentativa
  const salva = (extra: any) => db.atualiza('eventos', { id: ev.id }, { detalhe: { ...ev.detalhe, imgs, ...extra } })
  await salva({ status: 'postando', postando_em: new Date().toISOString() })
  // 18/12 (Resolve: 7 stories com o Facebook = ~22 s cada; o servidor cortou em 2 min e a Virada e o IPVA ficaram parados o dia todo):
  // passou de 70 s, para entre uma imagem e outra e deixa o lote 'postando' com continuar=true (postando_em recuado, pra poder
  // retomar já). Quem continua: continuaLotesParados (rota da pauta, de hora em hora) ou a ação continuar_stories do painel
  const inicio = Date.now(), antes = imgs.filter(im => im.ig_id).length
  try {
    for (const im of imgs) {
      if (im.ig_id || im.pulada) continue
      if (Date.now() - inicio > 70e3) {
        await salva({ status: 'postando', continuar: true, por_original: ev.detalhe?.por_original || por, postando_em: new Date(Date.now() - 10 * 60e3).toISOString() })
        return { parcial: true, postado: imgs.filter(x => x.ig_id).length - antes, faltam: imgs.filter(x => !x.ig_id && !x.pulada).length, facebook: imgs.filter(x => x.fb_id).length }
      }
      im.ig_id = await publicaStoryIG(neg, (await db.link(im.caminho, 86400))!)
      // 17/12: o mesmo story na página do Facebook (meta.stories.facebook). Erro no Facebook não segura o Instagram: fica anotado
      if (neg?.meta?.stories?.facebook === true && !im.fb_id) {
        try { const { publicaStoryFB } = await import('./social'); im.fb_id = await publicaStoryFB(neg, (await db.link(im.caminho, 86400))!); im.fb_erro = null }
        catch (e: any) { im.fb_erro = String(e?.message || e).slice(0, 300) }
      }
      im.postada_em = new Date().toISOString()
      await salva({ status: 'postando', postando_em: new Date().toISOString() })
    }
  } catch (e) {
    await salva({ status: st === 'erro' ? 'erro' : 'aguardando', erro: String((e as any)?.message || e).slice(0, 300) }).catch(() => null)
    throw e
  }
  const ids = imgs.map(im => im.ig_id).filter(Boolean) as string[]
  await salva({ status: 'postado', ig_ids: ids, por: ev.detalhe?.por_original || por, postado_em: new Date().toISOString(), postando_em: null, erro: null, continuar: null })
  const fbOk = imgs.filter(im => im.fb_id).length, fbErro = imgs.find(im => im.fb_erro)?.fb_erro || null
  if (fbErro) await db.evento('story_fb_erro', ev.negocio_id, { lote: ev.id, erro: fbErro }).catch(() => null)
  return { postado: ids.length, pulados: imgs.filter(im => im.pulada).length, facebook: fbOk, facebook_erro: fbErro }
}

// o clique em "Postar" / "Agora não" (dono.ts chama com o id do botão "story:<evento>:sim|nao")
export async function respostaStory(neg: any, cv: any, evento_id: string, sim: boolean) {
  const { mandaTexto } = await import('./canal')
  const ev = await db.um('eventos', { id: evento_id, tipo: 'story_lote' })
  if (!ev || ev.negocio_id !== neg.id) return null
  if (!sim) {
    await db.atualiza('eventos', { id: ev.id }, { detalhe: { ...ev.detalhe, status: 'descartado' } })
    await mandaTexto(cv, 'Tá bem, não postei esses.'); return { descartado: true }
  }
  try {
    const r: any = await publicaLote(neg, ev.id, 'dono_whatsapp')
    await mandaTexto(cv, r.substituido ? 'Esses foram trocados pelos mais novos (chegou bolão novo). Usa os botões da última mensagem.'
      : r.vencido ? 'Esses stories eram de outro dia, então não postei (o sorteio deles já passou).'
      : r.parcial ? `Postei ${r.postado} ${r.postado === 1 ? 'story' : 'stories'} no Instagram${r.facebook ? ' e no Facebook' : ''}. ${r.faltam === 1 ? 'O outro sai' : `Os outros ${r.faltam} saem`} na próxima hora, e eu aviso quando forem.`
      : r.postando ? 'Já estou postando esses.'
      : r.ja ? 'Esses já estão no Instagram.' : (r.postado > 1 ? `Postado nos stories do Instagram${r.facebook ? ' e do Facebook' : ''}: ${r.postado} stories.` : `Postado nos stories do Instagram${r.facebook ? ' e do Facebook' : ''}.`) + (r.facebook_erro ? ' No Facebook não foi: a equipe já está vendo.' : ''))
    return r
  } catch (e: any) {
    await mandaTexto(cv, 'Não consegui postar agora. A equipe já foi avisada e resolve.')
    const { avisaEquipe } = await import('./canal')
    await avisaEquipe('story não postou', `${neg.nome}: ${String(e?.message || e).slice(0, 200)}`, neg.id).catch(() => null)
    return { erro: String(e?.message || e) }
  }
}

// 18/12: os lotes de hoje que pararam no meio (corte de tempo do servidor): continua de onde parou e avisa a operação no fim
export async function continuaLotesParados(negocio_id?: string) {
  const feitos: any[] = []
  const evs = (await db.lista('eventos', negocio_id ? { negocio_id, tipo: 'story_lote' } : { tipo: 'story_lote' }, { ordem: 'criado_em', desc: true, limite: 200 }))
    .filter((e: any) => e.detalhe?.data === hojeBR() && e.detalhe?.status === 'postando' && Date.now() - Date.parse(e.detalhe?.postando_em || 0) >= 5 * 60e3)
  for (const ev of evs) {
    const neg = await db.um('negocios', { id: ev.negocio_id }).catch(() => null)
    if (!neg) continue
    try {
      const r: any = await publicaLote(neg, ev.id, 'continuacao')
      feitos.push({ negocio: neg.id, lote: ev.id, ...r })
      if (r?.postado && !r.parcial) {
        const { conversaDaOperacao, mandaTexto } = await import('./canal')
        const cv = await conversaDaOperacao(neg).catch(() => null)
        const titulos = (ev.detalhe.imgs || []).filter((im: any) => !im.ig_id && !im.pulada).map((im: any) => im.titulo).filter(Boolean)
        if (cv) await mandaTexto(cv, `Postei também ${titulos.length ? 'os que faltavam: ' + titulos.join(', ') : 'os stories que faltavam'}.`).catch(() => null)
      }
    } catch (e: any) { feitos.push({ negocio: neg.id, lote: ev.id, erro: String(e?.message || e).slice(0, 200) }) }
  }
  return feitos
}

// o lote de stories de hoje que ainda espera o "pode postar" (o mais novo)
export async function storyAguardando(neg: any) {
  const evs = await db.lista('eventos', { negocio_id: neg.id, tipo: 'story_lote' }, { ordem: 'criado_em', desc: true, limite: 20 })
  return evs.find((e: any) => e.detalhe?.data === hojeBR() && e.detalhe?.status === 'aguardando') || null
}

// a equipe mandou os bolões do dia (lib/maia/boloes.ts): monta o story do bolão e pede a aprovação
// 01/12: a Amanda mandou 8 artes de uma vez e saiu um story por arte, ao mesmo tempo (repetidos e faltando bolão). Agora espera
// 30 s: se chegou outro bolão nesse meio tempo, quem monta é a chamada do último, com todos os bolões juntos num lote só
// 08/12 (Guto: "64 pedidos em 8 dias"): UM pedido por lote do dia ("Postar tudo" / "Agora não"):
//   - nada novo desde o último pedido (ou do que já saiu): não monta nem pede de novo (no lugar da trava de 2 min, que também
//     engolia o bolão que chegava logo depois);
//   - pedido anterior ainda sem resposta: é cancelado ('substituido') e o novo leva tudo (as imagens de antes são reaproveitadas
//     e não vão de novo pra operação: só as novas, com "chegou mais 1 bolão");
//   - bolão novo depois do "Postar": o pedido novo leva só ele (o que já saiu fica de fora).
// opc.forcar ("faltou story" da equipe): monta tudo de novo, mesmo sem nada novo, e manda todas as imagens
export async function bolaoDoDiaChegou(neg: any, opc: { forcar?: boolean } = {}) {
  if (!storiesLigado(neg)) return null
  const { boloesDeHoje } = await import('./boloes')
  const b: any = await boloesDeHoje(neg)
  const itens = Array.isArray(b) ? b : b?.itens || []
  if (!itens.length) return null
  const hoje = (await db.lista('eventos', { negocio_id: neg.id, tipo: 'story_lote' }, { ordem: 'criado_em', desc: true, limite: 60 })).filter((e: any) => e.detalhe?.data === hojeBR() && e.detalhe?.lote === 'bolao')
  const postados = hoje.filter((e: any) => ['postado', 'postando'].includes(e.detalhe?.status))
  const esperando = hoje.filter((e: any) => e.detalhe?.status === 'aguardando')
  if (!opc.forcar) {
    const { sorteioPassou } = await import('./regras-conteudo')
    const vivos = itens.filter((i: any) => !i.esgotado && !sorteioPassou(i))
    const cobertas = new Set([...postados, ...esperando].flatMap(chavesDoLote))
    const semFoto = vivos.filter((i: any) => !i.foto)
    const lista = semFoto.length ? 'lista:' + semFoto.map((i: any) => i.jogo + i.preco_cota).join('|') : null
    const novo = vivos.some((i: any) => i.foto && !cobertas.has(i.foto)) || (!!lista && !cobertas.has(lista))
    if (!novo) return { ja_montado: true }
  }
  // o pedido que ainda espera resposta é trocado pelo novo (que já leva tudo de hoje que não saiu)
  const prontas = new Map<string, any>()
  for (const e of esperando) {
    if (!opc.forcar) for (const im of e.detalhe.imgs || []) { const k = chaveDaImg(e, im); if (k && im.caminho) prontas.set(k, { tipo: im.tipo, caminho: im.caminho, titulo: im.titulo || ((e.detalhe.imgs || []).length === 1 ? e.detalhe.titulo : '') }) }
    await db.atualiza('eventos', { id: e.id }, { detalhe: { ...e.detalhe, status: 'substituido' } })
  }
  const jaPostadas = postados.flatMap(chavesDoLote)
  const ev: any = await geraLote(neg, 'bolao', { itens, jaPostadas, prontas })
  if (!ev) return null
  // 02/12 (Zart): 2 fotos chegaram juntas e as duas montagens rodaram ao mesmo tempo (pedidos em dobro). Depois de montar, se outra
  // montagem já criou um pedido com a mesma foto/lista (id menor), este desiste
  {
    const outros = (await db.lista('eventos', { negocio_id: neg.id, tipo: 'story_lote' }, { ordem: 'criado_em', desc: true, limite: 60 }))
      .filter((e: any) => String(e.id) !== String(ev.id) && e.detalhe?.data === hojeBR() && e.detalhe?.lote === 'bolao' && ['aguardando', 'postado', 'postando'].includes(e.detalhe?.status))
    const ks = chavesDoLote(ev)
    if (ks.length && outros.some((o: any) => Number(o.id) < Number(ev.id) && chavesDoLote(o).some(k => ks.includes(k)))) {
      await db.atualiza('eventos', { id: ev.id }, { detalhe: { ...ev.detalhe, status: 'repetido' } })
      return { ja_montado: true }
    }
  }
  let r: any = await pedeAprovacao(neg, ev)
  // 01/12 (Guto): os stories de resultados e próximos sorteios saem JUNTO com os do bolão. Se hoje ainda não tem lote 'manha'
  // esperando resposta ou postado (a rotina das 8h falhou, ou o bolão chegou antes), gera e pede a aprovação agora (ou posta, com
  // manha_direto). 08/12: o lote da manhã que deu erro ao postar direto é tentado de novo (o mesmo lote: o que já saiu não repete)
  try {
    const manhas = (await db.lista('eventos', { negocio_id: neg.id, tipo: 'story_lote' }, { ordem: 'criado_em', desc: true, limite: 60 }))
      .filter((e: any) => e.detalhe?.data === hojeBR() && e.detalhe?.lote === 'manha')
    const hm = manhaHora(neg), agoraHM = new Date(Date.now() - 3 * 3600e3).toISOString().slice(11, 16)
    if (!(hm && agoraHM < hm) && !manhas.some((e: any) => ['aguardando', 'postado', 'postando'].includes(e.detalhe?.status))) {
      const falhou = manhas.find((e: any) => e.detalhe?.status === 'erro')
      r = { ...r, manha: falhou ? await pedeAprovacao(neg, falhou) : await loteManha(neg, 'bolao') }
    }
  } catch { /* o story do resultado nunca atrapalha o do bolão */ }
  return r
}

// todos os stories de hoje que ainda esperam resposta
export async function storiesAguardando(neg: any) {
  const evs = await db.lista('eventos', { negocio_id: neg.id, tipo: 'story_lote' }, { ordem: 'criado_em', desc: true, limite: 40 })
  return evs.filter((e: any) => e.detalhe?.data === hojeBR() && e.detalhe?.status === 'aguardando')
}
// 22/12 (Resolve): a Nilza escreveu "Pode" e "Já pode postar", a Maia só entendia "pode postar" no começo da frase e 11 stories
// ficaram parados o dia todo. true = aprovou, false = não quer, null = não é sobre isso. O "pode"/"sim" sozinho só vale quando a
// última mensagem da Maia foi o pedido do story (senão podia ser resposta de outra pergunta)
export function respostaEscritaDoStory(texto: string, ultimaDaMaia = ''): boolean | null {
  const t = String(texto || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[.,!;]+/g, ' ').replace(/\s+/g, ' ').trim()
  if (!t || t.length > 40 || t.includes('?')) return null
  if (/^(agora nao|nao posta|nao pode postar|nao precisa postar|ainda nao)\b/.test(t)) return false
  if (/\bnao\b/.test(t)) return null
  if (/^((oi|sim|ja|ok|claro|entao|bom dia|boa tarde|os outros|o resto|os demais|maia)\s+)*(podes?\s+|podem\s+)?(ja\s+)?(postar|posta|poste|posto|publica|publicar|publique)\b/.test(t)) return true
  if (/^((sim|ja|claro)\s+)*(pode|podes|podem|sim|pode sim|pode ser|claro|aprovado|liberado|pode mandar)$/.test(t) && /(\[postar|posso postar|posto (todos )?no instagram|esperando o postar|tocar? em postar|botao postar|quando posso postar)/.test(String(ultimaDaMaia || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''))) return true
  return null
}

// "pode postar" / "os outros pode postar" escrito: posta (ou descarta) todos os que esperam, com uma resposta só
export async function respostaTodos(neg: any, cv: any, sim: boolean) {
  const { mandaTexto, avisaEquipe } = await import('./canal')
  const evs = await storiesAguardando(neg)
  if (!evs.length) return null
  let ok = 0, faltam = 0; const erros: string[] = [], inicio = Date.now()
  for (const ev of evs) {
    if (!sim) { await db.atualiza('eventos', { id: ev.id }, { detalhe: { ...ev.detalhe, status: 'descartado' } }); continue }
    // 08/12: um lote agora leva vários stories: conta os stories, não os lotes
    // 22/12: dois lotes juntos passam do limite de 2 min do servidor: o que não couber fica marcado e a rotina de hora em hora continua
    if (Date.now() - inicio > 20e3) {
      faltam += (ev.detalhe.imgs || []).length
      await db.atualiza('eventos', { id: ev.id }, { detalhe: { ...ev.detalhe, status: 'postando', continuar: true, por_original: 'dono_whatsapp', postando_em: new Date(Date.now() - 10 * 60e3).toISOString() } })
      continue
    }
    try { const r: any = await publicaLote(neg, ev.id, 'dono_whatsapp'); faltam += Number(r?.faltam) || 0; if (r?.postado) ok += Number(r.postado) || 1 } catch (e: any) { erros.push(String(e?.message || e).slice(0, 120)) }
  }
  if (!sim) await mandaTexto(cv, evs.length > 1 ? `Tá bem, não postei esses ${evs.length}.` : 'Tá bem, não postei esse.')
  else {
    await mandaTexto(cv, erros.length ? `Postei ${ok} de ${evs.length}. Os outros não foram: a equipe já foi avisada.` : `Postado nos stories do Instagram: ${ok} ${ok === 1 ? 'story' : 'stories'}.${faltam ? (faltam === 1 ? ' O outro sai' : ` Os outros ${faltam} saem`) + ' na próxima hora, e eu aviso quando forem.' : ''}`)
    if (erros.length) await avisaEquipe('story não postou', `${neg.nome}: ${erros[0]}`, neg.id).catch(() => null)
  }
  return { postados: ok, total: evs.length }
}

// "faltou story": monta de novo com TODOS os bolões de hoje (também os que já saíram num lote incompleto que ainda espera)
export async function refazStoriesBolao(neg: any) {
  if (!storiesLigado(neg)) return null
  const r = await bolaoDoDiaChegou(neg, { forcar: true })   // 08/12: refaz mesmo sem bolão novo
  if (r && neg?.meta?.stories?.direto === true) return r.erro ? { erro: 'não consegui postar o story agora; a equipe já foi avisada' } : { ok: true, postei_direto_sem_pedir_aprovacao: true }
  return r ? { ok: true, mandei_pra_aprovar: true } : null
}

// 07/12 (Guto: "excluir os stories passados pra não deixar muito lixo"): as artes geradas ficam em
// <negocio>/stories/AAAA-MM-DD-....png. Apaga as de antes de (hoje - dias). As fotos que a equipe mandou (pasta midias) ficam,
// e o registro do story no banco também
export async function limpaStoriesAntigos(neg: any, relogio = new Date(), dias = 2) {
  const corte = hojeBR(new Date(relogio.getTime() - dias * 86400e3))
  const n = await db.apagaArquivosDaPasta(`${neg.id}/stories`, nome => /^\d{4}-\d{2}-\d{2}/.test(nome) && nome.slice(0, 10) < corte)
  if (n) await db.evento('stories_limpos', neg.id, { antes_de: corte, arquivos: n })
  return n
}

// a rotina de hora em hora (rotina.ts): às 8h (Brasília) os resultados e os próximos sorteios, 1 vez por dia
// 14/12 (relatório da Amanda, Zart: em 10/12 e 12/12 o story de resultados saiu só com Mega-Sena e Timemania): a Caixa bloqueia
// o servidor e a reserva às vezes falha. Story pela metade NÃO sai: com jogo faltando, tenta de novo às 9h e às 10h; às 11h, se
// ainda faltar, não posta e avisa a operação e a equipe (uma vez)
// 16/12 (Guto, Resolve: "precisa passar pela aprovação do Vitor, envie a aprovação às 8h50 todo dia"): meta.stories.manha_hora
// ('08:50') tira o negócio da rotina das 8h05; o agendador do banco chama /api/maia/manha?stories=1 às 8h50 (naHora) e o lote
// sai pra aprovação nessa hora. Com jogo faltando, as tentativas das 9h e 10h seguem como antes
export const manhaHora = (neg: any) => /^\d{2}:\d{2}$/.test(String(neg?.meta?.stories?.manha_hora || '')) ? String(neg.meta.stories.manha_hora) : null
export async function rotinaStories(relogio = new Date(), opc: { forcar?: boolean; naHora?: boolean } = {}) {
  const hora = opc.naHora ? 8 : horaBR(relogio)
  if (!opc.forcar && (hora < 8 || hora > 11)) return []
  const feitos: any[] = []
  let cs: Concurso[] | null = null
  for (const neg of (await db.lista('negocios')).filter((n: any) => storiesLigado(n) && !['cancelado', 'pausado'].includes(n.status))) {
    if (opc.naHora ? !manhaHora(neg) : (!!manhaHora(neg) && hora === 8 && !opc.forcar)) continue
    await limpaStoriesAntigos(neg, relogio).catch(() => null)   // 07/12: a limpeza diária das artes antigas
    if (await loteDoDia(neg.id, 'manha').catch(() => null)) continue
    if (!opc.forcar && hora > 8 && !(await esperandoResultados(neg.id))) continue   // 8h já deu certo de outro jeito, ou já desistiu hoje
    cs = cs || await concursosCaixa()
    if (!opc.forcar && cs.length < JOGOS.length) {
      const faltam = JOGOS.filter(([api]) => !cs!.some(c => c.api === api)).map(j => j[1])
      if (hora < 11) {
        await db.evento('stories_rotina', neg.id, { data: hojeBR(), origem: 'rotina_' + hora + 'h', ok: false, esperando: true, jogos: cs.length, faltam, caixa: ultimaFalhaCaixa.slice(0, 300) })
        feitos.push({ negocio: neg.id, esperando: true, jogos: cs.length })
        continue
      }
      await db.evento('stories_rotina', neg.id, { data: hojeBR(), origem: 'rotina_11h', ok: false, desistiu: true, jogos: cs.length, faltam, caixa: ultimaFalhaCaixa.slice(0, 300) })
      const { conversaDaOperacao, mandaTexto, avisaEquipe } = await import('./canal')
      const cv = await conversaDaOperacao(neg).catch(() => null)
      if (cv) await mandaTexto(cv, `Hoje o site da Caixa não me passou todos os resultados (faltou ${faltam.join(', ')}), então não postei os stories de resultados e próximos sorteios pela metade. Se quiserem, postem à mão hoje.`).catch(() => null)
      await avisaEquipe('Stories da manhã sem resultados completos', `${neg.nome}: até as 11h a Caixa não respondeu ${faltam.join(', ')} (só ${cs.length} de ${JOGOS.length} jogos). Os stories de resultados não saíram. Conferir a cópia do PC (scripts/caixa-do-pc.mts).`, neg.id).catch(() => null)
      feitos.push({ negocio: neg.id, desistiu: true, jogos: cs.length })
      continue
    }
    const r = await loteManha(neg, hora === 8 ? 'rotina_8h' : 'rotina_' + hora + 'h', cs)
    feitos.push({ negocio: neg.id, ...r })
  }
  return feitos
}

// 14/12: hoje a rotina esperou (8h, 9h ou 10h com jogo faltando) e ainda não desistiu
async function esperandoResultados(negocio_id: string) {
  const evs = await db.lista('eventos', { negocio_id, tipo: 'stories_rotina' }, { ordem: 'criado_em', desc: true, limite: 6 }).catch(() => [] as any[])
  const deHoje = evs.filter((e: any) => e.detalhe?.data === hojeBR())
  return deHoje.some((e: any) => e.detalhe?.esperando) && !deHoje.some((e: any) => e.detalhe?.desistiu)
}

// 01/12: o lote 'manha' (resultados + próximos sorteios) gerado e mandado pra aprovação, com a marca no banco (evento
// 'stories_rotina': de onde veio, o que saiu ou o erro e o motivo da Caixa). Antes o erro ficava só no retorno da rotina e
// ninguém via que os stories das 8h nunca tinham saído.
async function loteManha(neg: any, origem: string, cs?: Concurso[]) {
  const t0 = Date.now()
  try {
    const concursos = cs || await concursosCaixa()
    if (!concursos.length) throw new Error('o site da Caixa não respondeu' + (ultimaFalhaCaixa ? ` (${ultimaFalhaCaixa.slice(0, 400)})` : ''))
    const ev: any = await geraLote(neg, 'manha', { concursos })
    const r: any = await pedeAprovacao(neg, ev)
    await db.evento('stories_rotina', neg.id, { data: hojeBR(), origem, ok: !r?.erro, ...(r?.erro ? { erro: 'postar direto: ' + r.erro } : {}), ...(r?.direto ? { direto: true } : {}), lote: ev.id, jogos: concursos.length, ...(ultimaFalhaCaixa ? { caixa: ultimaFalhaCaixa.slice(0, 400) } : {}), ms: Date.now() - t0, ...(r?.postado ? { postado: r.postado } : {}) })
    return r
  } catch (e: any) {
    const erro = String(e?.message || e).slice(0, 600)
    await db.evento('stories_rotina', neg.id, { data: hojeBR(), origem, ok: false, erro, ms: Date.now() - t0 })
    return { erro: erro.slice(0, 200) }
  }
}
