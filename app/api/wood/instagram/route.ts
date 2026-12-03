// Agendador da Wood: o link que o Segatto abre pra ligar o Instagram da Wood (login do Instagram, sem página do Facebook).
// A volta passa pela rota do Oito (endereço fixo no app da Meta), que reconhece o state "wood" e entrega pra lib/wood/agenda.ts.
import { NextResponse } from 'next/server'
import { igDisponivel, urlAutorizar } from '@/lib/oito/postar'

export async function GET() {
  if (!igDisponivel()) return NextResponse.json({ erro: 'Login do Instagram indisponível agora.' }, { status: 503 })
  return NextResponse.redirect(urlAutorizar('wood', 'wood'))
}
