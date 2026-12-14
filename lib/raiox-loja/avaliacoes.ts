// Raio-X do Negócio: as avaliações do Google que o CLIENTE cola (a Places API da nossa chave devolve nota e total, mas o texto vem vazio).
// Caminho: a página de obrigado manda até 3 avaliações (POST /api/raiox/avaliacoes) → ficam em rx_pedidos.avaliacoes_coladas.
//  1. Se chegam antes ou durante a coleta, entram na ficha do Google do cliente como avaliacoes_texto, marcadas fonte: 'cliente'
//     (as fontes do motor são embrulhadas aqui; o motor não muda). Aí o motor tira elogios e reclamações e escreve a resposta das de nota 3 ou menos.
//  2. As que o motor não respondeu (nota 4 ou 5, sem estrelas, ou coladas tarde demais) ganham a resposta aqui, com o Haiku, e entram em clientes_dizem.sem_resposta.
//  3. Coladas com o relatório já pronto: a página leva pro chat e a Maia responde lá.
import Anthropic from '@anthropic-ai/sdk'
import { limpa } from './config'
import type { Fontes, Avaliacao, FichaGoogle, RaioX } from './motor'

export const MAX_COLADAS = 3
export type Colada = { autor: string; nota: number | null; texto: string; em: string }
export type AvaliacaoCliente = Avaliacao & { fonte: 'cliente' }

const norm = (s: unknown) => String(s ?? '').toLowerCase().replace(/[^a-z0-9à-ú]+/g, ' ').trim().slice(0, 120)

// valida o que veio da página: texto de 10 a 1.200 letras, estrelas de 1 a 5 (ou sem), nome opcional; tira repetidas
export function limpaColadas(lista: unknown, ja: Colada[] = []): Colada[] {
  const out = [...ja]
  for (const a of Array.isArray(lista) ? lista : []) {
    if (out.length >= MAX_COLADAS) break
    const texto = limpa(String((a as any)?.texto ?? '').replace(/\s+/g, ' '), 1200)
    if (texto.length < 10 || out.some(o => norm(o.texto) === norm(texto))) continue
    const n = Math.round(+(a as any)?.nota)
    const autor = limpa(String((a as any)?.autor ?? '').replace(/\s+/g, ' '), 40)
    out.push({ autor, nota: n >= 1 && n <= 5 ? n : null, texto, em: new Date().toISOString() })
  }
  return out
}

export const paraMotor = (c: Colada): AvaliacaoCliente =>
  ({ autor: c.autor.split(' ')[0] || 'Cliente', nota: c.nota, quando: 'colada pelo dono', data: null, texto: c.texto, fonte: 'cliente' })

// embrulha as fontes do Google: a ficha do CLIENTE (pelo place_id, ou os resultados da busca pelo nome dele) recebe as avaliações coladas.
// sincroniza() é chamada de novo enquanto a coleta anda, pra pegar as que chegam com o raio-x já começado.
export function fontesComColadas(base: Fontes, entrada: { negocio: string; cidade: string; place_id?: string }, inicial: Colada[]) {
  const s = (x: unknown) => String(x ?? '').replace(/\s+/g, ' ').trim()
  const buscaDoCliente = `${s(entrada.negocio).slice(0, 120)} ${s(entrada.cidade).slice(0, 80)}`
  const alvos: Avaliacao[][] = []
  let coladas = [...inicial]
  const poe = (arr: Avaliacao[]) => { for (const c of coladas) if (!arr.some(a => norm(a.texto) === norm(c.texto))) arr.push(paraMotor(c)) }
  const marca = (f: FichaGoogle | null) => {
    if (!f) return f
    if (!Array.isArray(f.avaliacoes_texto)) f.avaliacoes_texto = []
    poe(f.avaliacoes_texto); alvos.push(f.avaliacoes_texto)
    return f
  }
  const fontes: Fontes = {
    ...base,
    async googleDetalhe(placeId, completo) {
      const f = await base.googleDetalhe(placeId, completo)
      return entrada.place_id && placeId === s(entrada.place_id) ? marca(f) : f
    },
    async googleBuscar(texto, max, completo) {
      const r = await base.googleBuscar(texto, max, completo)
      if (max <= 3 && s(texto) === buscaDoCliente) r.forEach(marca)
      return r
    },
  }
  return {
    fontes,
    // chegaram mais coladas: entram nas fichas do cliente (se o motor já leu as avaliações, não muda nada: ele copia a lista)
    sincroniza(novas: Colada[]) {
      coladas = novas
      alvos.forEach(poe)
    },
  }
}

// a resposta pública do dono pra 1 avaliação (o mesmo jeito da amostra grátis da prévia)
const MODELO = () => process.env.RX_MODELO_AMOSTRA || 'claude-haiku-5-5'
export async function escreveResposta(av: { autor?: string | null; nota?: number | null; texto: string }, negocio: string, ramo = ''): Promise<{ texto: string; uso: any; modelo: string } | null> {
  if (!process.env.ANTHROPIC_API_KEY) return null
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })
  const r: any = await client.messages.create({
    model: MODELO(), max_tokens: 300,
    system: `Você escreve, em nome do negócio "${negocio || 'o negócio'}"${ramo ? ` (${ramo})` : ''}, a resposta pública a uma avaliação do Google. Português do Brasil simples, educado, sem emoji, sem gíria.
Regras: 1 a 3 frases curtas (no máximo 300 caracteres). Começa pelo primeiro nome de quem avaliou, se tiver. Agradece. Se a avaliação traz uma reclamação, reconhece sem se defender e diz o que o negócio faz a respeito, sem prometer o que não dá pra saber. Não invente fatos, preços, horários nem nomes. Não assine. Responda só com o texto da resposta, nada mais.`,
    messages: [{ role: 'user', content: `Avaliação de ${av.autor || 'um cliente (sem nome)'}${av.nota != null ? ` (${av.nota} de 5 estrelas)` : ''}:\n"${String(av.texto).slice(0, 1200)}"` }],
  })
  const texto = String((r.content || []).filter((c: any) => c.type === 'text').map((c: any) => c.text).join('')).replace(/^["\s]+|["\s]+$/g, '').slice(0, 600)
  return texto ? { texto, uso: r.usage || {}, modelo: r.model } : null
}

// completa o relatório: toda avaliação colada ganha resposta pronta em clientes_dizem.sem_resposta (marcada fonte: 'cliente');
// e o "o que não deu pra ver" fica honesto sobre de onde veio o texto. Devolve quantas respostas novas escreveu.
export async function completaComColadas(raiox: RaioX, coladas: Colada[], negocio: string, ramo = ''): Promise<number> {
  if (!coladas.length) return 0
  const cd: any = raiox.clientes_dizem || (raiox.clientes_dizem = { elogios_voce: [], reclamacoes_voce: [], elogios_deles_que_voce_nao_tem: [], sem_resposta: [] })
  if (!Array.isArray(cd.sem_resposta)) cd.sem_resposta = []
  const colTx = new Set(coladas.map(c => norm(c.texto)))
  for (const s of cd.sem_resposta) if (colTx.has(norm(s.texto))) s.fonte = 'cliente'
  const faltam = coladas.filter(c => !cd.sem_resposta.some((s: any) => norm(s.texto) === norm(c.texto)))
  const feitas = await Promise.all(faltam.map(c => escreveResposta({ autor: c.autor || null, nota: c.nota, texto: c.texto }, negocio, ramo).catch(() => null)))
  let n = 0
  faltam.forEach((c, i) => {
    const r = feitas[i]; if (!r) return
    cd.sem_resposta.push({ autor: c.autor || 'Cliente', nota: c.nota ?? 0, texto: c.texto, resposta_pronta: r.texto, fonte: 'cliente' }); n++
  })
  raiox.faltou = (raiox.faltou || []).filter(t => !/^O que os clientes dizem:|^Respostas às avaliações:/.test(t))
  raiox.faltou.push('O que os clientes dizem: o Google não libera o texto das avaliações por fora. O que aparece aqui veio das avaliações que tu colou (' + coladas.length + '). As notas e a quantidade de avaliações, tuas e dos concorrentes, vêm do Google.')
  return n
}
