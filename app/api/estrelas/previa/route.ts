// Mais estrelas no Google: a prévia GRÁTIS da página de vendas (valor antes do preço).
// POST { negocio, cidade, ramo? } → { voce: { nome, endereco, nota, total, maps }, outras: [...], concorrentes: [ até 3 do mesmo ramo na cidade ] }
// Lê o Google (Places API, só leitura) por lib/estrelas/google.ts. Sem login: no máximo 6 prévias por IP a cada hora (e cache de 6 h por busca).
import { NextRequest, NextResponse } from 'next/server'
import { fichaDoNegocio, concorrentes } from '@/lib/estrelas/google'
import { estDb as db } from '@/lib/estrelas/db'
import { limpa } from '@/lib/estrelas/aluno'

export const dynamic = 'force-dynamic'
export const maxDuration = 45
const porIp = new Map<string, number[]>()
const semCache = { 'Cache-Control': 'no-store' }

export async function POST(req: NextRequest) {
  const b: any = await req.json().catch(() => ({}))
  const negocio = limpa(b.negocio, 100), cidade = limpa(b.cidade, 80), ramo = limpa(b.ramo, 80)
  if (negocio.length < 2 || cidade.length < 2) return NextResponse.json({ erro: 'escreve o nome do teu negócio e a cidade' }, { status: 400, headers: semCache })

  const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'sem-ip'
  const hora = Date.now() - 3600e3, vezes = (porIp.get(ip) || []).filter(t => t > hora)
  if (vezes.length >= 6) return NextResponse.json({ erro: 'já fizeste várias buscas agora. Tenta de novo daqui a pouco.' }, { status: 429, headers: semCache })
  vezes.push(Date.now()); porIp.set(ip, vezes); if (porIp.size > 5000) porIp.clear()

  try {
    const f = await fichaDoNegocio(negocio, cidade)
    if (!f.ok || !f.ficha) {
      await db.evento('previa', {}, { negocio, cidade, ramo, achou: false }).catch(() => null)
      return NextResponse.json({ achou: false, erro: f.erro || 'não achei' }, { headers: semCache })
    }
    const conc = ramo ? await concorrentes(ramo, cidade, f.ficha.nome, 3).catch(() => []) : []
    await db.evento('previa', {}, { negocio, cidade, ramo, achou: true, total: f.ficha.total, nota: f.ficha.nota, concorrentes: conc.length }).catch(() => null)
    return NextResponse.json({ achou: true, voce: f.ficha, outras: f.outras || [], concorrentes: conc }, { headers: semCache })
  } catch (e: any) {
    console.error('est/previa', String(e?.message || e).slice(0, 300))
    return NextResponse.json({ erro: 'não deu pra ler o Google agora. Tenta de novo em instantes.' }, { status: 500, headers: semCache })
  }
}
