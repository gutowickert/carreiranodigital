// A CAIXA DO NÚMERO DA MAIA DENTRO DO CRM DA ESCOLA (24/11/2026, pedido do Nando: "pode fazer tudo logo, que o
// Guto está iniciando a campanha"). Ver, responder, assumir e devolver as conversas do WhatsApp da Maia
// (51 99376-7137), que ficam nas tabelas oito_wa_conversas / oito_wa_msgs — separadas do número da escola.
//
// Combinado com a janela da Maia (24/11): esta rota só USA lib/oito/db e lib/oito/wa (não mexe neles, nem em
// lib/maia/*, nem no webhook do número). O sinal pra vendedora ficar quieta é o `modo` da conversa:
//   - Assumir  → modo 'humano'
//   - Responder → manda pelo número da Maia, grava como autor 'dono' (a vendedora lê como EQUIPE) e já assume
//   - Devolver → modo 'ia' e ia_respostas 0 (senão a vendedora, com 30 respostas, devolve pro time na hora);
//                a fase fica como está ('maia' é a da vendedora). "Devolver e responder" chama atendeConversa.
// Quem pode: admin ou quem tem a caixa do WhatsApp (wa_caixa), igual à caixa da escola.
import { NextResponse } from 'next/server'
import { supabaseAdmin as sb } from '@/lib/supabase-admin'
import { usuarioLogado } from '@/lib/exigir-login'
import { oitoDb as db } from '@/lib/oito/db'
import { enviaTexto, enviaModelo, registraSaida, janelaAberta, waLigado } from '@/lib/oito/wa'
import { statusModelos, textoDoModelo } from '@/lib/maia/modelos'

// MODELO PELO NÚMERO DA MAIA (21/12/2026, Nando: no card, com a conversa na Maia e passadas as 24 h, não tinha como mandar
// modelo). Só os modelos da venda da Maia que levam nome + negócio, os mesmos que a vendedora manda sozinha
// (lib/maia/vendedora-rotina.ts, 3 e 6 dias). Só aparecem os que a Meta aprovou (consulta guardada 10 min).
const MODELOS_TIME: Record<string, string> = { maia_venda_retomada: 'Retomada', maia_venda_despedida: 'Despedida' }
let aprovadosCache: { em: number; nomes: string[] } | null = null
async function modelosAprovados(): Promise<string[]> {
  if (aprovadosCache && Date.now() - aprovadosCache.em < 10 * 60e3) return aprovadosCache.nomes
  const s: any = await statusModelos().catch(() => null)
  if (!s?.ok) return aprovadosCache?.nomes || []
  const nomes = (s.modelos || []).filter((m: any) => m.status === 'APPROVED' && MODELOS_TIME[m.name]).map((m: any) => m.name)
  aprovadosCache = { em: Date.now(), nomes }
  return nomes
}
const primeiroNome = (n: any) => String(n || '').trim().split(/\s+/)[0] || 'tudo bem'
const negocioDo = (lead: any) => String(lead?.negocio || lead?.qualificacao?.negocio || '').trim() || 'o seu negócio'

export const maxDuration = 60

async function podeVer(req: Request): Promise<{ ok: boolean; nome?: string }> {
  const uid = await usuarioLogado(req)
  if (!uid) return { ok: false }
  const { data: p } = await sb.from('usuarios_perfil').select('nome, papel, wa_caixa, ativo').eq('id', uid).maybeSingle()
  return { ok: !!p && p.ativo !== false && (p.papel === 'admin' || p.wa_caixa === true), nome: p?.nome }
}

const CAMPOS_LEAD = 'id, nome, etapa, negocio, maior_problema, qualificacao, vendedor_id'

export async function GET(req: Request) {
  if (!(await podeVer(req)).ok) return NextResponse.json({ ok: false, erro: 'sem acesso' }, { status: 401 })
  const u = new URL(req.url)
  const id = u.searchParams.get('conversa')
  const doLead = u.searchParams.get('lead')
  try {
    // ?modelos=1: os modelos que o time pode mandar pelo número da Maia (aprovados), com o texto de exemplo
    if (u.searchParams.get('modelos')) {
      const nomes = await modelosAprovados()
      return NextResponse.json({ ok: true, modelos: nomes.map(n => ({ nome: n, titulo: MODELOS_TIME[n], texto: textoDoModelo(n, ['{nome}', '{negócio}']) })) })
    }
    // ?lead=<id> (30/11/2026, pedido do Nando): o card do lead mostra a conversa do número da Maia. Acha pelo lead ligado na
    // conversa (rascunho.maia.lead_id) ou pelos 8 últimos dígitos do telefone. Escala de dezenas: filtra aqui mesmo.
    if (doLead) {
      const { data: lead } = await sb.from('leads').select('id, whatsapp').eq('id', doLead).maybeSingle()
      if (!lead) return NextResponse.json({ ok: true, conversas: [], mensagens: [] })
      const suf = String(lead.whatsapp || '').replace(/\D/g, '').slice(-8)
      const todas = await db.lista('wa_conversas', {}, { ordem: 'ultima_msg_em', desc: true, limite: 1000, campos: 'id, telefone, modo, janela_ate, simulado, rascunho' })
      const dele = todas.filter((c: any) => !c.simulado && (c.rascunho?.maia?.lead_id === lead.id || (suf.length === 8 && String(c.telefone || '').replace(/\D/g, '').endsWith(suf))))
      const msgs = (await Promise.all(dele.map((c: any) => db.lista('wa_msgs', { conversa_id: c.id }, { ordem: 'criado_em', campos: 'id, conversa_id, autor, tipo, texto, status, erro, criado_em' })))).flat()
        .sort((x: any, y: any) => String(x.criado_em).localeCompare(String(y.criado_em)))
      return NextResponse.json({ ok: true, conversas: dele.map((c: any) => ({ id: c.id, modo: c.modo, janela: janelaAberta(c) })), mensagens: msgs.slice(-300) })
    }
    if (id) {
      const cv = await db.um('wa_conversas', { id })
      if (!cv) return NextResponse.json({ ok: false, erro: 'conversa não encontrada' }, { status: 404 })
      const msgs = await db.lista('wa_msgs', { conversa_id: id }, { ordem: 'criado_em', campos: 'id, autor, tipo, texto, status, erro, criado_em' })
      const leadId = cv.rascunho?.maia?.lead_id
      const { data: lead } = leadId ? await sb.from('leads').select(CAMPOS_LEAD).eq('id', leadId).maybeSingle() : { data: null }
      return NextResponse.json({ ok: true, conversa: limpa(cv), mensagens: msgs.slice(-300), lead, janela: janelaAberta(cv) })
    }
    // a lista: as conversas do número, mais recentes primeiro (a escala é pequena: dezenas)
    const todas = await db.lista('wa_conversas', {}, { ordem: 'ultima_msg_em', desc: true, limite: 400, campos: 'id, telefone, nome, modo, fase, nao_lidas, ia_respostas, ultima_msg, ultima_msg_em, janela_ate, optout, simulado, rascunho' })
    const reais = todas.filter((c: any) => !c.simulado)
    const ids = Array.from(new Set(reais.map((c: any) => c.rascunho?.maia?.lead_id).filter(Boolean))) as string[]
    const leads: Record<string, any> = {}
    if (ids.length) {
      const { data } = await sb.from('leads').select(CAMPOS_LEAD).in('id', ids)
      for (const l of data || []) leads[l.id] = l
    }
    return NextResponse.json({
      ok: true,
      conversas: reais.map((c: any) => ({ ...limpa(c), lead: leads[c.rascunho?.maia?.lead_id] || null, janela: janelaAberta(c) })),
      naoLidas: reais.reduce((s: number, c: any) => s + (c.nao_lidas || 0), 0),
    })
  } catch (e: any) {
    return NextResponse.json({ ok: false, erro: e?.message || 'erro' }, { status: 200 })
  }
}

// o rascunho tem coisa interna da vendedora; pra tela só interessa o lead
const limpa = (c: any) => { const { rascunho, ...resto } = c; return { ...resto, lead_id: rascunho?.maia?.lead_id || null } }

export async function POST(req: Request) {
  const quem = await podeVer(req)
  if (!quem.ok) return NextResponse.json({ ok: false, erro: 'sem acesso' }, { status: 401 })
  const b = await req.json().catch(() => ({}))
  const id = String(b.id || '')
  const cv = id ? await db.um('wa_conversas', { id }) : null
  if (!cv) return NextResponse.json({ ok: false, erro: 'conversa não encontrada' })
  try {
    if (b.acao === 'lida') { await db.atualiza('wa_conversas', { id }, { nao_lidas: 0 }); return NextResponse.json({ ok: true }) }
    if (b.acao === 'assumir') { await db.atualiza('wa_conversas', { id }, { modo: 'humano' }); return NextResponse.json({ ok: true, modo: 'humano' }) }
    if (b.acao === 'devolver') {
      await db.atualiza('wa_conversas', { id }, { modo: 'ia', ia_respostas: 0 })
      let respondeu = false
      if (b.responder) {
        // a vendedora lê a conversa inteira (com o que o time falou) e responde agora
        const { atendeConversa } = await import('@/lib/oito/vendedor')
        await atendeConversa(id).catch(() => null)
        respondeu = true
      }
      return NextResponse.json({ ok: true, modo: 'ia', respondeu })
    }
    if (b.acao === 'modelo') {
      const nome = String(b.modelo || '')
      if (!MODELOS_TIME[nome]) return NextResponse.json({ ok: false, erro: 'modelo desconhecido' })
      if (!waLigado()) return NextResponse.json({ ok: false, erro: 'O WhatsApp da Maia não está configurado neste sistema.' })
      if (!(await modelosAprovados()).includes(nome)) return NextResponse.json({ ok: false, erro: 'Esse modelo não está aprovado pela Meta agora.' })
      const leadId = cv.rascunho?.maia?.lead_id || String(b.leadId || '')
      const { data: lead } = leadId ? await sb.from('leads').select(CAMPOS_LEAD).eq('id', leadId).maybeSingle() : { data: null }
      const corpo = [primeiroNome(lead?.nome || cv.nome), negocioDo(lead)]
      const r: any = await enviaModelo(cv.telefone, nome, 'pt_BR', corpo)
      await registraSaida(cv, 'dono', textoDoModelo(nome, corpo), r, 'modelo')
      if (!r?.ok) return NextResponse.json({ ok: false, erro: 'A Meta recusou: ' + (r?.erro || 'sem detalhe') })
      // o time falou: a vendedora fica quieta nessa conversa até alguém devolver
      await db.atualiza('wa_conversas', { id }, { modo: 'humano', nao_lidas: 0 })
      return NextResponse.json({ ok: true, modo: 'humano' })
    }
    if (b.acao === 'responder') {
      const texto = String(b.texto || '').trim()
      if (!texto) return NextResponse.json({ ok: false, erro: 'mensagem vazia' })
      if (!waLigado()) return NextResponse.json({ ok: false, erro: 'O WhatsApp da Maia não está configurado neste sistema.' })
      // fora das 24 h da última mensagem do cliente a Meta só aceita modelo aprovado
      if (!janelaAberta(cv)) return NextResponse.json({ ok: false, erro: 'Passou de 24 horas da última mensagem do cliente: a Meta só deixa mandar modelo aprovado. Manda um modelo aprovado (botão de modelo no card do lead) ou chama pelo número da escola.', foraJanela: true })
      const r = await enviaTexto(cv.telefone, texto)
      await registraSaida(cv, 'dono', texto, r)
      if (!r.ok) return NextResponse.json({ ok: false, erro: 'A Meta recusou: ' + (r.erro || 'sem detalhe') })
      // o time falou: a vendedora fica quieta nessa conversa até alguém devolver
      await db.atualiza('wa_conversas', { id }, { modo: 'humano', nao_lidas: 0 })
      return NextResponse.json({ ok: true, modo: 'humano' })
    }
    return NextResponse.json({ ok: false, erro: 'ação desconhecida' })
  } catch (e: any) {
    return NextResponse.json({ ok: false, erro: e?.message || 'erro' })
  }
}
