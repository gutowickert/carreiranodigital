// O RESULTADO DA LIGAÇÃO DA MAIA PELA AGENDA (18/12/2026). Os mesmos 4 resultados que o vendedor responde no WhatsApp da Maia
// (lib/maia/ligacao-rick.ts, registraResultadoLigacao): fechou · pensar · nao_atendeu · nao_quer.
//   GET  ?evento=<id>                         → o resultado já gravado no lead (qualificacao.maia_rastreio.ligacao_resultado)
//   POST { evento, resultado, retomar_em? }   → grava no lead (mesclando), andamento, etapa; não atendeu chama o lead pra remarcar
// Só pra quem está logado na escola (mesma proteção de app/api/agenda/livres). Só ligação marcada pela Maia (tipo 'ligacao').
import { NextResponse } from 'next/server'
import { supabaseAdmin as sb } from '@/lib/supabase-admin'
import { orgDaRequest, ORG_CND } from '@/lib/org'
import { quemEuVejo } from '@/lib/quem-eu-vejo'
import { chamadaPermitida } from '@/lib/exigir-login'

export const maxDuration = 60
const RESULTADOS = ['fechou', 'pensar', 'nao_atendeu', 'nao_quer'] as const

async function quem(req: Request) {
  if (!(await chamadaPermitida(req))) return null
  const auth = req.headers.get('authorization')
  const org = await orgDaRequest(auth)
  if (org !== ORG_CND) return null
  return quemEuVejo(auth, org)
}
async function ligacao(id: string) {
  const { data } = await sb.from('agenda_eventos').select('id,inicio,fim,titulo,descricao,lead_id,usuario_id,tipo').eq('org_id', ORG_CND).eq('id', id).maybeSingle()
  return data && data.tipo === 'ligacao' && /^Ligação Maia/.test(String(data.titulo || '')) ? data : null
}

export async function GET(req: Request) {
  if (!(await quem(req))) return NextResponse.json({ ok: false, error: 'faça login' }, { status: 401 })
  const ev = await ligacao(new URL(req.url).searchParams.get('evento') || '')
  if (!ev) return NextResponse.json({ ok: false, error: 'não é ligação da Maia' })
  const fone = (String(ev.descricao || '').match(/Ligar para (\d{10,16})/) || [])[1] || ''
  let lead: any = null
  if (ev.lead_id) lead = (await sb.from('leads').select('id,qualificacao').eq('id', ev.lead_id).maybeSingle()).data
  if (!lead && fone) lead = (await sb.from('leads').select('id,qualificacao').eq('org_id', ORG_CND).ilike('whatsapp', `%${fone.slice(-8)}%`).order('criado_em', { ascending: false }).limit(1).maybeSingle()).data
  return NextResponse.json({ ok: true, resultado: lead?.qualificacao?.maia_rastreio?.ligacao_resultado || null })
}

export async function POST(req: Request) {
  const q = await quem(req)
  if (!q) return NextResponse.json({ ok: false, error: 'faça login' }, { status: 401 })
  const b = await req.json().catch(() => ({} as any))
  if (!RESULTADOS.includes(b.resultado)) return NextResponse.json({ ok: false, error: 'resultado inválido' })
  const ev = await ligacao(String(b.evento || ''))
  if (!ev) return NextResponse.json({ ok: false, error: 'não é ligação da Maia' })
  const ret = b.resultado === 'pensar' && /^\d{4}-\d{2}-\d{2}$/.test(String(b.retomar_em || '')) ? new Date(`${b.retomar_em}T09:00:00-03:00`).toISOString() : null
  try {
    const { registraResultadoLigacao } = await import('@/lib/maia/ligacao-rick')
    const r = await registraResultadoLigacao(ev, b.resultado, q.eu.nome || 'painel', { via: 'painel', retomar_em: ret })
    if (!r.ok) return NextResponse.json({ ok: false, error: r.erro })
    return NextResponse.json({ ok: true, resultado: r.registro, etapa: r.etapa, remarcar: r.remarcar || null })
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: String(e?.message || e).slice(0, 200) }, { status: 500 })
  }
}
