// Maia: o ENCARTE do relatório do mês (02/12, Guto: "o relatório do mês pro dono precisa ir num encarte visual, não texto").
// Uma imagem 1080x1350 (cabe inteira na tela do WhatsApp) com a cor da marca do negócio: o mês, as vendas em destaque, 4 números
// (conversas, investido, custo por conversa, retorno), o resumo e o próximo passo. O texto vira contorno com a Poppins
// (lib/maia/fontes), sem depender de fonte instalada no servidor. Vai como IMAGEM com legenda curta e o link da página completa.
import fs from 'node:fs'
import path from 'node:path'
import * as C from './relatorios-conta'

type Peso = 'semibold' | 'bold' | 'extrabold'
let fontes: Record<Peso, any> | null = null
async function fonte(peso: Peso) {
  if (!fontes) {
    const opentype: any = (await import('opentype.js')).default || (await import('opentype.js'))
    const dir = path.join(process.cwd(), 'lib/maia/fontes')
    const abre = (f: string) => { const b = fs.readFileSync(path.join(dir, f)); return opentype.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)) }
    fontes = { semibold: abre('Poppins-SemiBold.ttf'), bold: abre('Poppins-Bold.ttf'), extrabold: abre('Poppins-ExtraBold.ttf') }
  }
  return fontes[peso]
}
async function txt(t: string, x: number, y: number, tam: number, cor: string, peso: Peso = 'semibold', alinha: 'inicio' | 'meio' = 'inicio', max = 0) {
  const f = await fonte(peso)
  let w = f.getAdvanceWidth(t, tam)
  if (max && w > max) { tam = tam * max / w; w = max }
  const x0 = alinha === 'meio' ? x - w / 2 : x
  return `<path d="${f.getPath(t, x0, y, tam).toPathData(1)}" fill="${cor}"/>`
}
// quebra em linhas pela largura real da fonte; corta com "..." se passar do máximo de linhas
async function linhas(t: string, tam: number, largura: number, peso: Peso, maxL: number) {
  const f = await fonte(peso), ps = String(t || '').replace(/\s+/g, ' ').trim().split(' ')
  const out: string[] = []; let cur = ''
  for (const p of ps) {
    const tenta = cur ? cur + ' ' + p : p
    if (f.getAdvanceWidth(tenta, tam) <= largura) cur = tenta
    else { if (cur) out.push(cur); cur = p }
  }
  if (cur) out.push(cur)
  if (out.length > maxL) { const v = out.slice(0, maxL); v[maxL - 1] = v[maxL - 1].replace(/[\s,.;:]*\S*$/, '') + '...'; return v }
  return out
}
const esc = (s: string) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;')

export async function encarteDoMes(d: C.DadosMes, c: C.Conclusoes): Promise<Buffer> {
  const marca = C.corDaMarca(d.marca?.primaria)
  const W = 1080, H = 1350, M = 64
  const w = d.whatsapp, t = d.trafego
  let s = `<rect width="${W}" height="${H}" fill="#f7f5f2"/>`
  // topo na cor da marca
  s += `<rect width="${W}" height="330" fill="${marca}"/><rect y="300" width="${W}" height="60" rx="0" fill="${marca}" opacity=".0"/>`
  s += await txt('RELATÓRIO DO MÊS', M, 96, 30, '#ffffff', 'bold')
  s += await txt(C.nomeDoMes(d.mes).replace(/^./, x => x.toUpperCase()), M, 178, 68, '#ffffff', 'extrabold', 'inicio', W - 2 * M)
  s += await txt(d.negocio, M, 236, 34, '#ffffff', 'semibold', 'inicio', W - 2 * M)
  // destaque: vendas e faturamento
  s += `<rect x="${M}" y="276" width="${W - 2 * M}" height="210" rx="28" fill="#ffffff" stroke="#e7e2da"/>`
  s += await txt(String(w.ganhos), M + 40, 410, 120, marca, 'extrabold')
  const fv = await fonte('extrabold'), wn = fv.getAdvanceWidth(String(w.ganhos), 120)
  s += await txt(w.ganhos === 1 ? 'venda no mês' : 'vendas no mês', M + 60 + wn, 360, 34, '#1d1b19', 'bold')
  s += await txt(w.receita ? C.R$(w.receita) + ' vendidos' : 'pelo WhatsApp', M + 60 + wn, 410, 34, '#45413c', 'semibold', 'inicio', W - 2 * M - wn - 110)
  if (d.anterior) s += await txt(`Mês anterior: ${C.plural(d.anterior.vendas, 'venda')}${d.anterior.receita ? ' · ' + C.R$(d.anterior.receita) : ''}`, M + 40, 462, 26, '#6b665f', 'semibold')
  // 4 números
  const kpis: [string, string][] = [
    [String(w.conversas), w.conversas === 1 ? 'conversa no WhatsApp' : 'conversas no WhatsApp'],
    [t.gasto > 0 ? C.R$(t.gasto) : 'R$ 0', 'investido em anúncio'],
    [t.custo_conversa != null ? C.R$(t.custo_conversa) : '–', 'por conversa do anúncio'],
    [t.retorno != null ? C.R$(t.retorno) : '–', 'de venda pra cada R$ 1'],
  ]
  const kw = (W - 2 * M - 24) / 2, kh = 150
  for (const [i, [n, rot]] of kpis.entries()) {
    const x = M + (i % 2) * (kw + 24), y = 516 + Math.floor(i / 2) * (kh + 24)
    s += `<rect x="${x}" y="${y}" width="${kw}" height="${kh}" rx="24" fill="#ffffff" stroke="#e7e2da"/>`
    s += await txt(n, x + 32, y + 78, 54, '#1d1b19', 'extrabold', 'inicio', kw - 64)
    s += await txt(rot, x + 32, y + 120, 26, '#6b665f', 'semibold', 'inicio', kw - 64)
  }
  // o resumo e o próximo passo
  let y = 516 + 2 * (kh + 24) + 40
  const bloco = async (titulo: string, corpo: string, maxL: number) => {
    if (!corpo) return
    s += await txt(titulo, M, y, 28, marca, 'bold'); y += 46
    for (const l of await linhas(corpo, 30, W - 2 * M, 'semibold', maxL)) { s += await txt(l, M, y, 30, '#1d1b19', 'semibold'); y += 44 }
    y += 22
  }
  await bloco('O MÊS EM UMA FRASE', String(c.resumo || '').split(/(?<=[.!?])\s/)[0] || '', 3)
  await bloco('PRO MÊS QUE VEM', c.proximo_mes?.[0] || '', 3)
  // rodapé
  s += `<rect y="${H - 92}" width="${W}" height="92" fill="${marca}"/>`
  s += await txt('O relatório completo, com tudo em detalhe, está no link da mensagem.', W / 2, H - 36, 26, '#ffffff', 'semibold', 'meio', W - 2 * M)
  const sharp = (await import('sharp')).default
  return sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${s}</svg>`)).png().toBuffer()
}
export const legendaDoEncarte = (d: C.DadosMes) => `${C.TITULO_MES}: ${C.nomeDoMes(d.mes)}${d.dono ? `, ${d.dono}` : ''}.`
void esc
