// 16/12 (Guto, Lotérica Resolve: "baixei o padrão de stories da Resolve, eles querem manter dessa forma"): o modelo de stories
// da manhã da Resolve, copiado das 10 artes que a equipe usa (Clientes\Loterica Resolve\Padrao de stories 16-12):
//   - um story POR JOGO sorteado no último dia de sorteio: fundo inteiro na cor do jogo, "RESULTADO", nome, concurso e dia, as
//     dezenas em bolinhas brancas, "ACUMULOU", o prêmio estimado do próximo, "confere o teu bilhete aqui no balcão" e o rodapé com
//     o 18+ e o logo numa plaquinha branca;
//   - "Próximos sorteios" (fundo claro, faixa azul com o logo, uma linha por jogo com a etiqueta na cor dele);
//   - o story da Mega da Virada (a arte da própria equipe, com o site escrito no quadro branco), até 31/12.
// Liga com meta.stories.modelo = 'por_jogo'. Fonte da marca: League Spartan (OFL, lib/maia/fontes). Super Sete, Federal e Loteca
// (que não estão em JOGOS) vêm de concursosExtras, sem mexer nos stories da outra lotérica.
import fs from 'node:fs'
import path from 'node:path'
import { maiaDb as db } from './db'
import type { Concurso } from './stories'

export const modeloPorJogo = (neg: any) => neg?.meta?.stories?.modelo === 'por_jogo'

// ---------- fonte e texto ----------
let fontes: Record<string, any> | null = null
type Peso = 'semi' | 'extra' | 'black'
async function fonte(p: Peso) {
  if (!fontes) {
    const opentype: any = (await import('opentype.js')).default || (await import('opentype.js'))
    const dir = path.join(process.cwd(), 'lib/maia/fontes')
    const abre = (f: string) => { const b = fs.readFileSync(path.join(dir, f)); return opentype.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)) }
    fontes = { semi: abre('LeagueSpartan-SemiBold.ttf'), extra: abre('LeagueSpartan-ExtraBold.ttf'), black: abre('LeagueSpartan-Black.ttf') }
  }
  return fontes[p]
}
// texto em curva (não depende de fonte instalada no servidor); `esp` = espaço entre as letras (em px), `max` = largura máxima
async function tx(t: string, x: number, y: number, tam: number, cor: string, p: Peso = 'extra', al: 'i' | 'm' | 'f' = 'm', max = 0, esp = 0, opac = 1) {
  const f = await fonte(p)
  const larg = (s: number) => f.getAdvanceWidth(t, s) + esp * (s / tam) * Math.max(0, [...t].length - 1)
  let w = larg(tam)
  if (max && w > max) { const k = max / w; tam *= k; esp *= k; w = max }
  let x0 = al === 'm' ? x - w / 2 : al === 'f' ? x - w : x
  const op = opac < 1 ? ` fill-opacity="${opac}"` : ''
  if (!esp) return `<path d="${f.getPath(t, x0, y, tam).toPathData(1)}" fill="${cor}"${op}/>`
  let d = ''
  for (const ch of [...t]) { d += f.getPath(ch, x0, y, tam).toPathData(1); x0 += f.getAdvanceWidth(ch, tam) + esp }
  return `<path d="${d}" fill="${cor}"${op}/>`
}

// ---------- cores (as das artes da equipe; as oficiais da Caixa) ----------
type Cj = { fundo: string; claro: string; tinta: string; numBola: string; bola: string; etq: string; etqTinta: string }
const C = (fundo: string, claro: string, x: Partial<Cj> = {}): Cj => ({ fundo, claro, tinta: '#ffffff', numBola: fundo, bola: '#ffffff', etq: fundo, etqTinta: '#ffffff', ...x })
const CORES: [RegExp, Cj][] = [
  [/milionaria/, C('#2e3078', '#4a4fb5')],
  [/mega/, C('#1f9a68', '#2bb47e')],
  [/lotofacil/, C('#930089', '#b51aaa')],
  [/quina/, C('#26007f', '#4316b8')],
  [/timemania/, C('#049645', '#1db35c', { numBola: '#049645', etq: '#fff600', etqTinta: '#049645' })],
  [/dupla/, C('#a61324', '#c92437')],
  [/dia de sorte|diadesorte/, C('#c4802b', '#d99a45')],
  [/lotomania/, C('#f47d00', '#ff9a26')],
  [/super ?sete|supersete/, C('#a8cf45', '#bddf62', { tinta: '#1f2d06', bola: '#1f2d06', numBola: '#ffffff', etqTinta: '#1f2d06' })],
  [/federal/, C('#1a3aa8', '#2a55d0')],
  [/loteca/, C('#e1261c', '#f04a3a')],
]
const semAc = (s: string) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const corJ = (nome: string): Cj => CORES.find(([re]) => re.test(semAc(nome)))?.[1] || C('#144490', '#2a62c0')

// ---------- datas e valores ----------
const SEM = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
const diaDe = (s: string) => { const [d, m, a] = String(s).split('/'); return new Date(Date.UTC(+a, +m - 1, +d, 12)) }
const diaCurto = (s: string) => `${SEM[diaDe(s).getUTCDay()]} ${String(s).slice(0, 5)}`
const hojeBR = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10)
const num = (v: number, casas = 1) => v.toLocaleString('pt-BR', { maximumFractionDigits: casas })
export function valorCurto(v: number) {
  if (!v) return ''
  if (v >= 1e9) { const x = v / 1e9; return `R$ ${num(x)} ${x < 2 ? 'bilhão' : 'bilhões'}` }
  if (v >= 1e6) { const x = v / 1e6; return `R$ ${num(x)} ${x < 2 ? 'milhão' : 'milhões'}` }
  if (v >= 1e3) return `R$ ${num(v / 1e3)} mil`
  return `R$ ${num(v, 2)}`
}
const reaisCheio = (v: number) => 'R$ ' + Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

// ---------- pedaços comuns ----------
const W = 1080
async function logoClaro(neg: any): Promise<string | null> {
  const p = neg?.marca?.logo_path || neg?.marca?.logo
  if (!p) return null
  try {
    const sharp = (await import('sharp')).default
    const buf = await db.baixa(p)
    return 'data:image/png;base64,' + (await sharp(buf).resize({ width: 600, height: 200, fit: 'inside', withoutEnlargement: true }).png().toBuffer()).toString('base64')
  } catch { return null }
}
const balcaoDe = (neg: any) => {
  const cfg = String(neg?.meta?.stories?.balcao || '').trim()
  if (cfg) return cfg
  const e = String(neg?.contexto?.endereco || '').split(',')
  const rua = (e[0] || '').replace(/^(av\.?|avenida|rua|r\.)\s+/i, '').trim().split(/\s+/).pop() || ''
  return rua ? `${rua}, ${(e[1] || '').trim()}` : ''
}
async function rodapeEscuro(neg: any, y: number, tinta: string, logo: string | null) {
  let s = `<rect x="80" y="${y}" width="920" height="2" fill="${tinta}" fill-opacity="0.25"/>`
  s += await tx('Proibido para menores de 18 anos. Jogue com', 80, y + 62, 23, tinta, 'semi', 'i', 560, 0, 0.9)
  s += await tx('responsabilidade.', 80, y + 92, 23, tinta, 'semi', 'i', 560, 0, 0.9)
  s += `<rect x="765" y="${y + 30}" width="235" height="84" rx="16" fill="#ffffff"/>`
  if (logo) s += `<image href="${logo}" x="780" y="${y + 38}" width="205" height="68" preserveAspectRatio="xMidYMid meet"/>`
  else s += await tx(String(neg?.nome || ''), 882, y + 84, 28, '#144490', 'extra', 'm', 200)
  return s
}
async function bola(cx: number, cy: number, d: number, n: string, k: Cj) {
  return `<circle cx="${cx}" cy="${cy + d * 0.05}" r="${d / 2}" fill="#000" fill-opacity="0.12"/><circle cx="${cx}" cy="${cy}" r="${d / 2}" fill="${k.bola}"/>` +
    await tx(n, cx, cy + d * 0.17, d * 0.46, k.numBola, 'extra', 'm')
}
async function pilula(cx: number, y: number, t: string, fundo: string, tinta: string, tam = 30, opac = 1) {
  const f = await fonte('extra'), w = f.getAdvanceWidth(t, tam) + 3 * (t.length - 1) + 64, h = tam * 1.75
  return `<rect x="${cx - w / 2}" y="${y}" width="${w}" height="${h}" rx="${h / 2}" fill="${fundo}"${opac < 1 ? ` fill-opacity="${opac}"` : ''}/>` + await tx(t, cx, y + h * 0.68, tam, tinta, 'extra', 'm', 0, 3)
}
// as dezenas em linhas centralizadas; devolve o svg e a altura usada
async function bolas(dez: string[], y: number, k: Cj) {
  const n = dez.length
  const por = n <= 3 ? n : n === 4 ? 4 : n <= 6 ? 3 : n <= 8 ? 4 : 5
  const d = n <= 8 ? 132 : n <= 15 ? 124 : 96, g = n <= 15 ? 22 : 18
  let s = ''
  const linhas = Math.ceil(n / por)
  for (let i = 0; i < n; i++) {
    const lin = Math.floor(i / por), naLinha = Math.min(por, n - lin * por), larg = naLinha * d + (naLinha - 1) * g
    s += await bola(W / 2 - larg / 2 + (i % por) * (d + g) + d / 2, y + lin * (d + g) + d / 2, d, dez[i], k)
  }
  return { s, h: linhas * d + (linhas - 1) * g }
}

// ---------- um story por jogo ----------
export async function svgResultadoJogo(neg: any, c: Concurso, logo: string | null) {
  const k = corJ(c.nome), t = k.tinta
  let s = `<defs><radialGradient id="g" cx="50%" cy="30%" r="85%"><stop offset="0" stop-color="${k.claro}"/><stop offset="1" stop-color="${k.fundo}"/></radialGradient></defs><rect width="1080" height="1920" fill="url(#g)"/>`
  s += await tx('RESULTADO', W / 2, 215, 34, t, 'extra', 'm', 0, 9, 0.9)
  s += await tx(c.nome.toUpperCase(), W / 2, 330, 120, t, 'black', 'm', 940, 2)
  s += await tx(`concurso ${c.numero} · ${diaCurto(c.dataApuracao)}`, W / 2, 400, 36, t, 'semi', 'm', 900, 0, 0.9)
  let y = 470
  const api = semAc(c.api || c.nome)
  if (/federal/.test(api)) {
    // 1º a 5º prêmio: o bilhete com ponto (05.747) e o valor de cada um
    const rat: any[] = (c as any).rateio || []
    for (let i = 0; i < Math.min(5, c.listaDezenas.length); i++) {
      const b = String(c.listaDezenas[i]).replace(/^0(?=\d{5}$)/, '').padStart(5, '0'), bil = b.slice(0, 2) + '.' + b.slice(2)
      const yy = y + 70 + i * 112
      s += await tx(`${i + 1}º`, 165, yy, 46, t, 'extra', 'f')
      s += await tx(bil, 190, yy, 92, t, 'black', 'i', 0, 8)
      if (rat[i]) s += await tx(reaisCheio(rat[i]), 960, yy - 6, 30, t, 'semi', 'f', 260, 0, 0.9)
    }
    y += 5 * 112 + 40
  } else if (/super ?sete|supersete/.test(api)) {
    s += await tx('COLUNAS', W / 2, y + 40, 30, t, 'extra', 'm', 0, 6, 0.85)
    const d = 106, g = 18, larg = 7 * d + 6 * g, x0 = W / 2 - larg / 2
    for (let i = 0; i < 7; i++) {
      const cx = x0 + i * (d + g) + d / 2
      s += await tx(`${i + 1}ª`, cx, y + 92, 26, t, 'semi', 'm', 0, 0, 0.85)
      s += await bola(cx, y + 110 + d / 2, d, String(c.listaDezenas[i] ?? ''), k)
    }
    y += 110 + d + 30
  } else if (c.segundoSorteio?.length) {
    s += await tx('1º SORTEIO', W / 2, y + 40, 30, t, 'extra', 'm', 0, 6, 0.85)
    let b = await bolasLinha(c.listaDezenas, y + 64, k); s += b.s; y += 64 + b.h + 30
    s += await tx('2º SORTEIO', W / 2, y + 40, 30, t, 'extra', 'm', 0, 6, 0.85)
    b = await bolasLinha(c.segundoSorteio, y + 64, k); s += b.s; y += 64 + b.h + 30
  } else {
    const b = await bolas(c.listaDezenas, y, k); s += b.s; y += b.h + 30
  }
  if (c.trevos?.length) { s += await tx('TREVOS  ' + c.trevos.join('  ·  '), W / 2, y + 40, 34, t, 'extra', 'm', 0, 4, 0.9); y += 70 }
  if (c.mesOuTime) {
    const r = /timemania/.test(api) ? 'TIME DO CORAÇÃO' : 'MÊS DA SORTE'
    s += await pilula(W / 2, y, `${r} · ${c.mesOuTime.toUpperCase()}`, '#000000', t, 28, 0.22); y += 28 * 1.75 + 18
  }
  if (c.acumulado) { s += await pilula(W / 2, y, 'ACUMULOU', k.bola === '#ffffff' ? '#ffffff' : k.bola, k.bola === '#ffffff' ? k.fundo : '#ffffff', 32); y += 32 * 1.75 + 10 }
  y = Math.max(y + 40, 930)
  if (c.valorEstimadoProximoConcurso && c.dataProximoConcurso && !/federal/.test(api) && !(api === "megasena" && semEstimativaMega(neg))) {
    s += await tx(`PRÊMIO ESTIMADO · ${diaCurto(c.dataProximoConcurso).toUpperCase()}`, W / 2, y + 40, 29, t, 'extra', 'm', 900, 4, 0.9)
    s += await tx(valorCurto(c.valorEstimadoProximoConcurso).toUpperCase(), W / 2, y + 140, 108, t, 'black', 'm', 960)
    y += 175
  }
  const balcao = balcaoDe(neg)
  s += await tx(`confere o teu bilhete aqui no balcão${balcao ? ' · ' + balcao : ''}`, W / 2, y + 30, 28, t, 'semi', 'm', 940, 0, 0.9)
  s += await rodapeEscuro(neg, y + 62, t, logo)
  return s
}
async function bolasLinha(dez: string[], y: number, k: Cj) {
  const n = dez.length, d = n <= 6 ? 116 : 96, g = 18, larg = n * d + (n - 1) * g
  let s = ''
  for (let i = 0; i < n; i++) s += await bola(W / 2 - larg / 2 + i * (d + g) + d / 2, y + d / 2, d, dez[i], k)
  return { s, h: d }
}

// enquanto a arte da Virada roda (até 31/12), a estimativa da Mega fica só nela (pedido do Vitor, 16/12)
export function semEstimativaMega(neg: any) { return !!neg?.meta?.stories?.virada_arte && hojeBR() <= VIRADA_ATE }

// ---------- próximos sorteios (fundo claro) ----------
export async function svgProximosClaro(neg: any, cs: Concurso[], logo: string | null) {
  const azul = neg?.marca?.cores?.primaria || '#144490', marinho = '#13306b', cinza = '#5d6478'
  const prox = cs.filter(c => !(c.api === "megasena" && semEstimativaMega(neg))).filter(c => c.dataProximoConcurso && c.valorEstimadoProximoConcurso && diaDe(c.dataProximoConcurso).toISOString().slice(0, 10) >= hojeBR())
    .sort((a, b) => +diaDe(a.dataProximoConcurso) - +diaDe(b.dataProximoConcurso) || b.valorEstimadoProximoConcurso - a.valorEstimadoProximoConcurso)
  let s = `<rect width="1080" height="1920" fill="#f7f4ef"/><rect width="1080" height="250" fill="${azul}"/>`
  s += `<rect x="80" y="130" width="250" height="86" rx="16" fill="#ffffff"/>`
  if (logo) s += `<image href="${logo}" x="94" y="138" width="222" height="70" preserveAspectRatio="xMidYMid meet"/>`
  s += await tx('PRÊMIO ESTIMADO', 80, 318, 30, cinza, 'extra', 'i', 0, 5)
  s += await tx('PRÓXIMOS', 80, 420, 108, azul, 'black', 'i', 920, 1)
  s += await tx('SORTEIOS', 80, 520, 108, azul, 'black', 'i', 920, 1)
  let y = 568
  const passo = Math.min(90, 900 / Math.max(1, prox.length))
  s += `<rect x="80" y="${y}" width="920" height="3" fill="${marinho}" fill-opacity="0.85"/>`
  for (const c of prox) {
    const k = corJ(c.nome), meio = y + passo / 2 + 2
    const f = await fonte('extra'), rot = c.nome.toUpperCase(), tl = Math.min(25, passo * 0.3)
    const wl = Math.max(200, f.getAdvanceWidth(rot, tl) + 2 * (rot.length - 1) + 40)
    s += `<rect x="80" y="${meio - 24}" width="${wl}" height="48" rx="10" fill="${k.etq}"/>` + await tx(rot, 80 + wl / 2, meio + 9, tl, k.etqTinta, 'extra', 'm', wl - 20, 2)
    s += await tx(diaCurto(c.dataProximoConcurso), 80 + Math.max(wl, 230) + 40, meio + 11, 30, cinza, 'semi', 'i')
    s += await tx(valorCurto(c.valorEstimadoProximoConcurso), 1000, meio + 15, 46, marinho, 'black', 'f', 380)
    y += passo
    s += `<rect x="80" y="${y}" width="920" height="1.5" fill="${marinho}" fill-opacity="0.15"/>`
  }
  s += await tx('valores divulgados pela CAIXA · bolões no balcão e no WhatsApp ' + String(neg?.meta?.whatsapp_publico || ''), 80, y + 60, 25, cinza, 'semi', 'i', 920)
  s += await tx('Proibido para menores de 18 anos. Jogue com responsabilidade.', 80, y + 100, 22, cinza, 'semi', 'i', 920, 0, 0.85)
  return s
}

// ---------- Mega da Virada: a arte da equipe, com o site no quadro branco ----------
export const VIRADA_ATE = '2026-12-31'
export async function viradaPronta(neg: any): Promise<Buffer | null> {
  const p = neg?.meta?.stories?.virada_arte
  if (!p || hojeBR() > VIRADA_ATE) return null
  try {
    const sharp = (await import('sharp')).default
    const base = await sharp(await db.baixa(p)).resize(1080, 1920, { fit: 'cover' }).toBuffer()
    const site = String(neg?.meta?.stories?.virada_site || '').trim()
    if (!site) return sharp(base).jpeg({ quality: 90 }).toBuffer()
    // o quadro branco da arte (em 1080x1920): x 111-969, y 1395-1545
    const over = `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920">${await tx(site, 540, 1488, 50, '#13306b', 'extra', 'm', 760)}</svg>`
    // 17/12: no servidor a Virada não entrou no lote (null calado). Se o texto do site falhar, a arte vai sem ele e o erro fica anotado
    try { return await sharp(base).composite([{ input: Buffer.from(over) }]).jpeg({ quality: 90 }).toBuffer() }
    catch (e: any) { await db.evento("story_virada_erro", neg.id, { etapa: "site", erro: String(e?.message || e).slice(0, 300) }).catch(() => null); return sharp(base).jpeg({ quality: 90 }).toBuffer() }
  } catch (e: any) { await db.evento("story_virada_erro", neg?.id, { etapa: "arte", erro: String(e?.message || e).slice(0, 300) }).catch(() => null); return null }
}

// 16/12 (Resolve, IPVA): artes da equipe que saem todo dia no lote da manhã até avisarem. meta.stories.fixas = [{ arte, titulo, ate? }]
export async function fixasProntas(neg: any): Promise<{ tipo: string; buf: Buffer; titulo: string }[]> {
  const out: { tipo: string; buf: Buffer; titulo: string }[] = []
  const lista: any[] = Array.isArray(neg?.meta?.stories?.fixas) ? neg.meta.stories.fixas : []
  const sharp = (await import("sharp")).default
  for (const [i, f] of lista.entries()) {
    if (!f?.arte || f.desligada || (f.ate && hojeBR() > f.ate)) continue
    try { out.push({ tipo: "fixa-" + i, buf: await sharp(await db.baixa(f.arte)).resize(1080, 1920, { fit: "cover" }).jpeg({ quality: 90 }).toBuffer(), titulo: String(f.titulo || "Story fixo") }) } catch { /* arte sumiu */ }
  }
  return out
}

export async function pngDe(svg: string): Promise<Buffer> {
  const sharp = (await import('sharp')).default
  return sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920">${svg}</svg>`)).png().toBuffer()
}

// ---------- Super Sete, Federal e Loteca (fora de JOGOS) ----------
const EXTRAS: [string, string][] = [['supersete', 'Super Sete'], ['federal', 'Federal'], ['loteca', 'Loteca']]
const CAIXA = 'https://servicebus2.caixa.gov.br/portaldeloterias/api/', GUIDI = 'https://api.guidi.dev.br/loteria/'
const NAV = { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36', Referer: 'https://loterias.caixa.gov.br/' }
function leExtra(api: string, nome: string, j: any): Concurso | null {
  if (!j?.numero || !j?.dataApuracao) return null
  const rat = (j.listaRateioPremio || []).slice().sort((a: any, b: any) => a.faixa - b.faixa).map((p: any) => Number(p.valorPremio || 0))
  return { api, nome, cor: '', numero: j.numero, dataApuracao: j.dataApuracao, listaDezenas: Array.isArray(j.listaDezenas) ? j.listaDezenas.map(String) : [], acumulado: !!j.acumulado,
    dataProximoConcurso: j.dataProximoConcurso || '', valorEstimadoProximoConcurso: Number(j.valorEstimadoProximoConcurso || 0), numeroProximo: Number(j.numeroConcursoProximo) || j.numero + 1, rateio: rat } as any
}
export const EXTRAS_PC = 'sistema/caixa-extras.json'
export async function concursosExtras(opc: { direto?: boolean } = {}): Promise<Concurso[]> {
  const out: Concurso[] = []
  for (const [api, nome] of EXTRAS) {
    let c: Concurso | null = null
    for (const url of [CAIXA + api, GUIDI + api + '/ultimo']) {
      try {
        const r = await fetch(url, { headers: NAV, signal: AbortSignal.timeout(10000), cache: 'no-store' })
        if (r.ok) c = leExtra(api, nome, await r.json())
      } catch { /* tenta a próxima */ }
      if (c) break
    }
    if (c) out.push(c)
  }
  // a cópia do PC do Guto (scripts/caixa-do-pc.mts) pro que faltou
  if (!opc.direto && out.length < EXTRAS.length) {
    try {
      const pc = JSON.parse((await db.baixa(EXTRAS_PC)).toString('utf8'))
      if (Date.now() - Date.parse(pc.em) < 36 * 3600e3) for (const c of pc.concursos || []) if (!out.some(o => o.api === c.api)) out.push(c)
    } catch { /* sem cópia */ }
  }
  return out
}

// ---------- o lote da manhã no modelo por jogo ----------
// os jogos sorteados no último dia de sorteio (a Loteca não tem dezenas: só entra nos próximos sorteios)
export function doUltimoDia(cs: Concurso[]) {
  const comDez = cs.filter(c => c.listaDezenas?.length && c.dataApuracao)
  const ultimo = comDez.map(c => c.dataApuracao).sort((a, b) => +diaDe(b) - +diaDe(a))[0]
  const ordem = ['megasena', 'quina', 'lotofacil', 'maismilionaria', 'timemania', 'duplasena', 'diadesorte', 'lotomania', 'supersete', 'federal']
  return comDez.filter(c => c.dataApuracao === ultimo).sort((a, b) => ordem.indexOf(a.api) - ordem.indexOf(b.api))
}
export async function artesPorJogo(neg: any, cs: Concurso[]): Promise<{ tipo: string; buf: Buffer; titulo: string }[]> {
  const logo = await logoClaro(neg)
  const todos = [...cs, ...(await concursosExtras().catch(() => [] as Concurso[]))]
  const out: { tipo: string; buf: Buffer; titulo: string }[] = []
  for (const c of doUltimoDia(todos)) out.push({ tipo: 'resultado-' + c.api, buf: await pngDe(await svgResultadoJogo(neg, c, logo)), titulo: 'Resultado ' + c.nome })
  out.push({ tipo: 'proximos', buf: await pngDe(await svgProximosClaro(neg, todos, logo)), titulo: 'Próximos sorteios' })
  const v = await viradaPronta(neg)
  if (v) out.push({ tipo: 'virada', buf: v, titulo: 'Mega da Virada' })
  for (const f of await fixasProntas(neg)) out.push(f)
  return out
}
