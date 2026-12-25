// O link que o Guto abre pra ligar o Instagram do Valezão. Só aceita o @ cadastrado em valezao_conta (lib/valezao/agenda.ts).
import { NextResponse } from 'next/server'
import { igDisponivel, urlAutorizar } from '@/lib/oito/postar'

export const dynamic = 'force-dynamic'

export async function GET() {
  if (!igDisponivel()) return NextResponse.json({ erro: 'Login do Instagram indisponível agora.' }, { status: 503 })
  return NextResponse.redirect(urlAutorizar('valezao', 'valezao'))
}
