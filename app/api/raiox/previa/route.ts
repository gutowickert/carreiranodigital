// Raio-X do Negócio: a prévia grátis da página de vendas. POST { negocio, cidade, ramo, instagram?, site?, place_id? } → Previa (lib/raiox/tipos.ts):
// o negócio achado no Google (nota e nº de avaliações), os 3 concorrentes que mais aparecem e 1 frase verdadeira de destaque (montada por regra, sem IA).
// Barata e rápida (o motor promete < 8 s). Limite por IP pra ninguém gastar a busca do Google à toa: 12 prévias por hora.
import { NextRequest, after } from 'next/server'
import { previaGoogle } from '@/lib/raiox-loja/motor'
import { rxDb as db } from '@/lib/raiox-loja/db'
import { resposta, limpaEntrada } from '@/lib/raiox-loja/http'

export const dynamic = 'force-dynamic'
export const maxDuration = 30
const porIp = new Map<string, number[]>()
const LIMITE = 12

export async function POST(req: NextRequest) {
  const b: any = await req.json().catch(() => ({}))
  const entrada = limpaEntrada(b)
  if (!entrada) return resposta({ erro: 'Preenche o nome do negócio, a cidade e o ramo.' }, 400)

  const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'sem-ip'
  const agora = Date.now(), lista = (porIp.get(ip) || []).filter(t => agora - t < 3600e3)
  if (lista.length >= LIMITE) return resposta({ erro: 'Muitas buscas seguidas daqui. Espera alguns minutos e tenta de novo.' }, 429)
  lista.push(agora); porIp.set(ip, lista)
  if (porIp.size > 5000) porIp.clear()

  try {
    const previa = await previaGoogle(entrada)
    // histórico do funil (quem fez a prévia e o que achou); nunca atrasa a resposta além do necessário
    after(() => db.evento('previa', null, { entrada, achou: previa?.achado?.nome || null, candidatos: previa?.candidatos?.length || 0, concorrentes: previa?.concorrentes?.length || 0, visitante: String(b?.visitante || '').slice(0, 40) || null }))
    return resposta({ entrada, previa })
  } catch (e: any) {
    console.error('rx/previa', String(e?.message || e).slice(0, 300))
    after(() => db.evento('previa_erro', null, { entrada, erro: String(e?.message || e).slice(0, 200) }))
    return resposta({ erro: 'Não consegui buscar no Google agora. Tenta de novo em instantes.' }, 502)
  }
}
