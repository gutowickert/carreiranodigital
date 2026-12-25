// Agendador do Instagram do Valezão (lib/valezao/agenda.ts). Chamado pelo cron da Vercel de 15 em 15 min.
//   GET → publica o que está aprovado e na hora · GET ?ver=1 → só mostra a situação (sem token e sem o que ainda vai sair)
import { NextResponse } from 'next/server'
import { rodaAgenda, verAgenda } from '@/lib/valezao/agenda'

export const maxDuration = 300
export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  try {
    return NextResponse.json(new URL(req.url).searchParams.get('ver') ? await verAgenda() : await rodaAgenda())
  } catch (e: any) {
    console.error('valezao agenda', e?.message)
    return NextResponse.json({ ok: false }, { status: 500 })
  }
}
