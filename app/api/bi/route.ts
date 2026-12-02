// O PAINEL BI (02/12/2026): os números do período escolhido e do anterior, numa chamada só (lib/bi.ts). Só admin:
// tem faturamento, custos e gasto com anúncio.
import { NextResponse } from 'next/server'
import { orgDaRequest } from '@/lib/org'
import { quemEuVejo } from '@/lib/quem-eu-vejo'
import { chamadaPermitida } from '@/lib/exigir-login'
import { montarBI } from '@/lib/bi'

export const maxDuration = 60
const DIA = /^\d{4}-\d{2}-\d{2}$/

export async function GET(req: Request) {
  if (!(await chamadaPermitida(req))) return NextResponse.json({ ok: false, error: 'faça login' }, { status: 401 })
  const auth = req.headers.get('authorization')
  const org = await orgDaRequest(auth)
  const quem = await quemEuVejo(auth, org)
  if (!quem) return NextResponse.json({ ok: false, error: 'sem sessao' }, { status: 401 })
  if (!quem.souDono) return NextResponse.json({ ok: false, error: 'O Painel BI é só pra admin.' }, { status: 403 })
  const u = new URL(req.url)
  const de = u.searchParams.get('de') || '', ate = u.searchParams.get('ate') || ''
  if (!DIA.test(de) || !DIA.test(ate) || de > ate) return NextResponse.json({ ok: false, error: 'período inválido' }, { status: 400 })
  try {
    return NextResponse.json({ ok: true, ...(await montarBI(org, { de, ate })) })
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || 'erro' })
  }
}
