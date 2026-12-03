// Agendador do Instagram da Wood (lib/wood/agenda.ts). Chamado pelo GitHub de 15 em 15 min (.github/workflows/wood-agenda.yml).
//   GET            → publica o que já está na hora
//   GET ?ver=1     → só mostra a agenda e a conexão (sem token)
// Não precisa de chave: só publica o que está na agenda e na hora marcada, e nunca o mesmo post duas vezes.
import { NextResponse } from 'next/server'
import { rodaAgenda, verAgenda } from '@/lib/wood/agenda'

export const maxDuration = 300
export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const u = new URL(req.url)
  try {
    if (u.searchParams.get('ver')) return NextResponse.json(await verAgenda())
    return NextResponse.json(await rodaAgenda())
  } catch (e: any) {
    return NextResponse.json({ ok: false, erro: String(e?.message || e).slice(0, 300) }, { status: 500 })
  }
}
