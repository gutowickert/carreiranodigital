// Raio-X do Negócio: a amostra grátis da prévia. POST { place_id, negocio?, ramo? } → { amostra: { autor, nota, quando, texto, resposta } | null }
// Lê a avaliação mais recente (com texto) da ficha do Google do negócio e a Maia escreve UMA resposta pronta, curta (claude-haiku-5-5, barato).
// É o "1 das coisas prontas" do raio-x completo, mostrado antes do preço. Sem avaliação com texto (ou se algo falhar): amostra null e a página mostra o exemplo.
// Custo: 1 consulta de detalhes do Google com avaliações + 1 resposta curta do Haiku. Limite: 6 por hora por IP, e guarda por 6 h a resposta de cada ficha.
import { NextRequest } from 'next/server'
import Anthropic from '@anthropic-ai/sdk'
import { fontesReais } from '@/lib/raiox/coleta'
import { rxDb as db, modoLocal } from '@/lib/raiox-loja/db'
import { limpa } from '@/lib/raiox-loja/config'
import { resposta } from '@/lib/raiox-loja/http'

export const dynamic = 'force-dynamic'
export const maxDuration = 30
const MODELO = process.env.RX_MODELO_AMOSTRA || 'claude-haiku-5-5'
const porIp = new Map<string, number[]>()
const guardado = new Map<string, { em: number; amostra: any }>()

const teto = <T,>(p: Promise<T>, ms: number, padrao: T) => Promise.race([p.catch(() => padrao), new Promise<T>(r => setTimeout(() => r(padrao), ms))])

export async function POST(req: NextRequest) {
  const b: any = await req.json().catch(() => ({}))
  const pid = limpa(b?.place_id, 200).replace(/[^A-Za-z0-9_-]/g, '')
  if (!pid) return resposta({ amostra: null })
  const g = guardado.get(pid)
  if (g && Date.now() - g.em < 6 * 3600e3) return resposta({ amostra: g.amostra })

  const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'sem-ip'
  const agora = Date.now(), lista = (porIp.get(ip) || []).filter(t => agora - t < 3600e3)
  if (lista.length >= 6) return resposta({ amostra: null })
  lista.push(agora); porIp.set(ip, lista)
  if (porIp.size > 5000) porIp.clear()
  if (guardado.size > 2000) guardado.clear()

  try {
    // só no teste local (RX_DB_LOCAL=1 e RX_AMOSTRA_FALSA=1): uma avaliação de mentira no lugar do Google; a resposta da IA é de verdade
    const ficha = modoLocal() && process.env.RX_AMOSTRA_FALSA === '1'
      ? { nome: '', avaliacoes_texto: [{ autor: 'Juliana Prates', nota: 4, quando: 'há 2 semanas', data: '2026-12-01', texto: 'Os pães são ótimos e o atendimento é muito simpático. Só achei o café meio fraco e demorou um pouco pra sair.' }] } as any
      : await teto(fontesReais.googleDetalhe(pid, true), 8000, null)
    const avs = (ficha?.avaliacoes_texto || []).filter((a: any) => String(a.texto || '').trim().length >= 15)
    if (!avs.length || !process.env.ANTHROPIC_API_KEY) { try { const { ultimoErroGoogle } = await import('@/lib/raiox/coleta'); db.evento('amostra_vazia', null, { place_id: pid, google: ultimoErroGoogle.v, ia: !!process.env.ANTHROPIC_API_KEY }) } catch {} guardado.set(pid, { em: agora, amostra: null }); return resposta({ amostra: null }) }
    // a mais recente (o Google manda a data quando tem; sem data, fica a primeira da lista)
    const av = [...avs].sort((x, y) => String(y.data || '').localeCompare(String(x.data || '')))[0]
    const negocio = limpa(b?.negocio, 120) || ficha?.nome || 'o negócio', ramo = limpa(b?.ramo, 60)
    const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })
    const r: any = await client.messages.create({
      model: MODELO, max_tokens: 300,
      system: `Você escreve, em nome do negócio "${negocio}"${ramo ? ` (${ramo})` : ''}, a resposta pública a uma avaliação do Google. Português do Brasil simples, educado, sem emoji, sem gíria.
Regras: 1 a 3 frases curtas (no máximo 300 caracteres). Começa pelo primeiro nome de quem avaliou. Agradece. Se a avaliação traz uma reclamação, reconhece sem se defender e diz o que o negócio faz a respeito, sem prometer o que não dá pra saber. Não invente fatos, preços, horários nem nomes. Não assine. Responda só com o texto da resposta, nada mais.`,
      messages: [{ role: 'user', content: `Avaliação de ${av.autor || 'um cliente'}${av.nota != null ? ` (${av.nota} de 5 estrelas)` : ''}:\n"${String(av.texto).slice(0, 1200)}"` }],
    })
    const texto = String((r.content || []).filter((c: any) => c.type === 'text').map((c: any) => c.text).join('')).replace(/^["\s]+|["\s]+$/g, '').slice(0, 600)
    const amostra = texto ? { autor: av.autor || 'Cliente', nota: av.nota, quando: av.quando || null, texto: String(av.texto).slice(0, 500), resposta: texto } : null
    guardado.set(pid, { em: agora, amostra })
    const u = r.usage || {}
    db.evento('amostra', null, { place_id: pid, ok: !!amostra, modelo: r.model, entrada: u.input_tokens, saida: u.output_tokens })
    return resposta({ amostra })
  } catch (e: any) {
    console.error('rx/amostra', String(e?.message || e).slice(0, 300))
    db.evento('amostra_erro', null, { place_id: pid, erro: String(e?.message || e).slice(0, 200) })
    return resposta({ amostra: null })
  }
}
