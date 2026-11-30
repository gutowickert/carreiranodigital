import { NextResponse, after } from 'next/server'
import { supabaseAdmin as sb } from '@/lib/supabase-admin'
import { orgDaRequest } from '@/lib/org'
import { temSessao, meuPerfil } from '@/lib/quem-eu-vejo'
import { fecharEsquecidas, criarChamada, urlGravacao, vincularChamadaAoLead } from '@/lib/chamadas'

// o endereço dos links: domínio próprio da escola quando configurado (LINK_BASE_URL), senão o do sistema.
// O caminho é /conversa/<codigo> (rewrite pra /call no next.config).
const baseLink = (req: Request) => (process.env.LINK_BASE_URL || '').replace(/\/$/, '') || new URL(req.url).origin

// AS CHAMADAS DO TIME (com login).
//   GET  → as últimas chamadas da empresa, com o link da gravação (assinado, 1h)
//   POST → cria uma chamada: { lead_id?, lead_nome?, telefone?, com_video? } → { codigo, link_lead, link_host }

export async function GET(req: Request) {
  try {
    const auth = req.headers.get('authorization')
    if (!(await temSessao(auth))) return NextResponse.json({ ok: false, error: 'sem sessao' }, { status: 401 })
    const org = await orgDaRequest(auth)
    // ?lead=<id> (30/11/2026): o histórico das chamadas daquele lead, pro card mostrar se a pessoa entrou e quanto durou
    const doLead = new URL(req.url).searchParams.get('lead')
    if (doLead) {
      const { data } = await sb.from('chamadas').select('id, criado_por_nome, com_video, status, criado_em, iniciada_em, encerrada_em, duracao_seg, erro')
        .eq('org_id', org).eq('lead_id', doLead).order('criado_em').limit(50)
      return NextResponse.json({ ok: true, chamadas: data || [] })
    }
    after(async () => { try { await fecharEsquecidas() } catch { /* fica pro motor */ } })
    const { data } = await sb.from('chamadas').select('id, codigo, chave_host, lead_id, lead_nome, telefone, criado_por_nome, com_video, status, criado_em, iniciada_em, encerrada_em, duracao_seg, pedacos, gravacao_path, transcricao, erro')
      .eq('org_id', org).order('criado_em', { ascending: false }).limit(50)
    const origem = baseLink(req)
    const lista = await Promise.all((data || []).map(async c => ({
      ...c, gravacao_url: await urlGravacao(c.gravacao_path),
      link_lead: `${origem}/conversa/${c.codigo}`, link_host: `${origem}/conversa/${c.codigo}?h=${c.chave_host}`,
    })))
    return NextResponse.json({ ok: true, chamadas: lista, empresa: 'Carreira no Digital' })
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || 'erro' }, { status: 200 })
  }
}

export async function POST(req: Request) {
  try {
    const auth = req.headers.get('authorization')
    if (!(await temSessao(auth))) return NextResponse.json({ ok: false, error: 'sem sessao' }, { status: 401 })
    const org = await orgDaRequest(auth)
    const eu = await meuPerfil(auth)
    const b = await req.json().catch(() => ({} as any))

    // quem convida, como o lead vai ver do outro lado
    const { data: perfil } = await sb.from('usuarios_perfil').select('id, nome, apelido').eq('org_id', org).eq('id', eu?.id || '').maybeSingle()
    const nome = perfil?.apelido || perfil?.nome?.split(' ')[0] || 'a escola'

    let lead_nome = (b.lead_nome || '').toString() || null, telefone = (b.telefone || '').toString() || null
    if (b.lead_id) {
      const { data: lead } = await sb.from('leads').select('id, nome, whatsapp').eq('org_id', org).eq('id', b.lead_id).maybeSingle()
      if (!lead) return NextResponse.json({ ok: false, error: 'lead não encontrado' }, { status: 200 })
      lead_nome = lead_nome || lead.nome; telefone = telefone || lead.whatsapp
    }
    const r = await criarChamada(org, { lead_id: b.lead_id || null, lead_nome, telefone, criado_por: perfil?.id || eu?.id || '', criado_por_nome: nome, com_video: !!b.com_video })
    if (!r.ok) return NextResponse.json({ ok: false, error: r.error }, { status: 200 })
    const origem = baseLink(req)
    return NextResponse.json({ ok: true, codigo: r.chamada.codigo, lead_nome, telefone, quem: nome, empresa: 'Carreira no Digital', link_lead: `${origem}/conversa/${r.chamada.codigo}`, link_host: `${origem}/conversa/${r.chamada.codigo}?h=${r.chamada.chave_host}` })
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || 'erro' }, { status: 200 })
  }
}

// PATCH → vincula uma chamada feita sem lead a um lead: { codigo, lead_id }. Passa a contar no histórico dele.
export async function PATCH(req: Request) {
  try {
    const auth = req.headers.get('authorization')
    if (!(await temSessao(auth))) return NextResponse.json({ ok: false, error: 'sem sessao' }, { status: 401 })
    const org = await orgDaRequest(auth)
    const b = await req.json().catch(() => ({} as any))
    if (!b.codigo || !b.lead_id) return NextResponse.json({ ok: false, error: 'falta codigo ou lead_id' }, { status: 200 })
    const r = await vincularChamadaAoLead(String(b.codigo), String(b.lead_id), org)
    return NextResponse.json(r, { status: 200 })
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || 'erro' }, { status: 200 })
  }
}
