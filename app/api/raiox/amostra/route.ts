// Raio-X do Negócio: a amostra grátis da prévia. POST { place_id, negocio?, ramo? } → { amostra: { autor, nota, quando, texto, resposta } | null }
// Lê a avaliação mais recente (com texto) da ficha do Google do negócio e a Maia escreve UMA resposta pronta, curta (claude-haiku-5-5, barato).
// AVISO 14/12: a Places API da nossa chave devolve o texto das avaliações sempre vazio. Hoje a amostra quase sempre volta null e a página mostra o EXEMPLO.
// É o "1 das coisas prontas" do raio-x completo, mostrado antes do preço. Sem avaliação com texto (ou se algo falhar): amostra null e a página mostra o exemplo.
// Custo: 1 consulta de detalhes do Google com avaliações + 1 resposta curta do Haiku. Limite: 6 por hora por IP, e guarda por 6 h a resposta de cada ficha.
import { NextRequest, after } from 'next/server'
import { fontesReais } from '@/lib/raiox/coleta'
import { rxDb as db, modoLocal } from '@/lib/raiox-loja/db'
import { limpa } from '@/lib/raiox-loja/config'
import { resposta } from '@/lib/raiox-loja/http'
import { escreveResposta } from '@/lib/raiox-loja/avaliacoes'

export const dynamic = 'force-dynamic'
export const maxDuration = 30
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
    const r = await escreveResposta(av, negocio, ramo)
    const amostra = r ? { autor: av.autor || 'Cliente', nota: av.nota, quando: av.quando || null, texto: String(av.texto).slice(0, 500), resposta: r.texto } : null
    guardado.set(pid, { em: agora, amostra })
    after(() => db.evento('amostra', null, { place_id: pid, ok: !!amostra, modelo: r?.modelo, entrada: r?.uso?.input_tokens, saida: r?.uso?.output_tokens }))
    return resposta({ amostra })
  } catch (e: any) {
    console.error('rx/amostra', String(e?.message || e).slice(0, 300))
    after(() => db.evento('amostra_erro', null, { place_id: pid, erro: String(e?.message || e).slice(0, 200) }))
    return resposta({ amostra: null })
  }
}
