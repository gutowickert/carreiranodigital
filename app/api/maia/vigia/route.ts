// Vigia dos primeiros dias (15/12): Lotérica Resolve, Lotérica do Zart e Fachini. Chamada pelo pg_cron do Supabase a cada 30 min
// (job 'maia-vigia-clientes'); a lógica e as datas ficam em lib/maia/vigia-clientes.ts. Só leitura nos clientes; avisa só o Guto.
// GET ?chave=<vigia_clientes:chave_cron em recado_suporte_estado>
//   &seco=1   não manda nada nem grava (mostra o que mandaria)     &resumo=1  manda o resumo agora
//   &teste=1  manda o aviso "Vigia ligada" com o estado de cada um  &forcar=1  roda fora do horário (e depois do fim)
import { NextRequest, NextResponse } from 'next/server'
import { timingSafeEqual } from 'node:crypto'
import { rodaVigia, leEstado } from '@/lib/maia/vigia-clientes'

export const maxDuration = 120
export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams
  const veio = q.get('chave') || req.headers.get('x-chave') || ''
  const certa = String(process.env.MAIA_VIGIA_CHAVE || (await leEstado('vigia_clientes:chave_cron')) || '')
  const a = Buffer.from(veio), b = Buffer.from(certa)
  if (!certa || a.length !== b.length || !timingSafeEqual(a, b)) return NextResponse.json({ ok: false, erro: 'não autorizado' }, { status: 401 })
  const r = await rodaVigia({ seco: q.get('seco') === '1', resumo: q.get('resumo') === '1', teste: q.get('teste') === '1', forcar: q.get('forcar') === '1' })
    .catch((e: any) => ({ ok: false, erro: String(e?.message || e) }))
  return NextResponse.json(r)
}
