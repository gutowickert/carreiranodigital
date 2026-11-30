// MARCAR COM O GUTO PELO CARD DO LEAD (30/11/2026, pedido do Nando: "faz o botão marcar com o guto no card").
//   GET  ?pessoa=<id>  → as pessoas que dá pra marcar (as das abas de olhar o time: Guto, Mateus, Nando) e os horários
//                        livres de uma delas: 3 dias úteis, de hora em hora, 9–12h e 14–18h, horário de Brasília. Só o
//                        "livre/ocupado": título de compromisso dos outros não sai daqui.
//   POST { pessoa, inicio, leadId, titulo? } → confere de novo que está livre e grava o compromisso (reunião de 1 h) na
//                        agenda da pessoa, criado por quem marcou (aparece no "Meus" dele) e ligado ao lead.
// Mesma regra de livre/ocupado da faixa "livre" da agenda (app/dashboard/agenda/page.tsx, horariosLivres): conta reunião e
// ligação (não tarefa) em que a pessoa é dona ou foi chamada, e encontro de entrega com data combinada dela.
import { NextResponse } from 'next/server'
import { supabaseAdmin as sb } from '@/lib/supabase-admin'
import { orgDaRequest } from '@/lib/org'
import { quemEuVejo } from '@/lib/quem-eu-vejo'
import { chamadaPermitida } from '@/lib/exigir-login'
import { quemPodeSerMarcado, ocupados, livres } from '@/lib/agenda-livres'

export async function GET(req: Request) {
  if (!(await chamadaPermitida(req))) return NextResponse.json({ ok: false, error: 'faça login' }, { status: 401 })
  const auth = req.headers.get('authorization')
  const org = await orgDaRequest(auth)
  if (!(await quemEuVejo(auth, org))) return NextResponse.json({ ok: false, error: 'sem sessao' }, { status: 401 })
  const pessoas = await quemPodeSerMarcado(org)
  const pessoa = new URL(req.url).searchParams.get('pessoa') || pessoas[0]?.id
  if (!pessoa || !pessoas.some(p => p.id === pessoa)) return NextResponse.json({ ok: true, pessoas, dias: [] })
  return NextResponse.json({ ok: true, pessoas, pessoa, dias: await livres(org, pessoa) })
}

export async function POST(req: Request) {
  if (!(await chamadaPermitida(req))) return NextResponse.json({ ok: false, error: 'faça login' }, { status: 401 })
  const auth = req.headers.get('authorization')
  const org = await orgDaRequest(auth)
  const quem = await quemEuVejo(auth, org)
  if (!quem) return NextResponse.json({ ok: false, error: 'sem sessao' }, { status: 401 })
  const b = await req.json().catch(() => ({} as any))
  const pessoas = await quemPodeSerMarcado(org)
  const alvo = pessoas.find(p => p.id === b.pessoa)
  if (!alvo) return NextResponse.json({ ok: false, error: 'pessoa não pode ser marcada por aqui' })
  const ini = new Date(String(b.inicio || '')).getTime()
  if (!ini || isNaN(ini)) return NextResponse.json({ ok: false, error: 'horário inválido' })
  // alguém pode ter marcado nesse meio-tempo
  const oc = await ocupados(org, alvo.id, ini - 864e5, ini + 864e5)
  if (oc.some(([a, z]) => ini < z && ini + 36e5 > a)) return NextResponse.json({ ok: false, error: `Esse horário acabou de ser ocupado na agenda do ${alvo.nome}. Escolhe outro.` })
  const { data: lead } = b.leadId ? await sb.from('leads').select('id, nome, whatsapp').eq('id', b.leadId).eq('org_id', org).maybeSingle() : { data: null }
  const titulo = String(b.titulo || '').trim().slice(0, 140) || `Reunião com ${lead?.nome || 'cliente'}`
  const { error } = await sb.from('agenda_eventos').insert({
    org_id: org, titulo, tipo: 'reuniao',
    inicio: new Date(ini).toISOString(), fim: new Date(ini + 36e5).toISOString(),
    usuario_id: alvo.id, criado_por: quem.eu.id, lead_id: lead?.id || null, publico: false,
    descricao: `Marcado por ${quem.eu.nome.split(' ')[0]} pelo card do lead${lead?.whatsapp ? ` · WhatsApp ${lead.whatsapp}` : ''}.`,
  })
  if (error) return NextResponse.json({ ok: false, error: error.message })
  return NextResponse.json({ ok: true, pessoa: alvo.nome, inicio: new Date(ini).toISOString() })
}
