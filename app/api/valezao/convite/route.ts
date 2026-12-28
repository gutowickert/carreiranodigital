// Convite do Valezão pelo WhatsApp da Maia (28/12/2026) pra empresa que pediu, na página da bio, pra entrar no jogo.
// Só pra quem pediu e deixou o número: a página promete usar o contato só pra responder. Quem responde depois é lib/valezao/atende.ts.
// Authorization: Bearer <SUPABASE_SERVICE_ROLE_KEY>. POST { acao }:
//   status | modelo → situação do modelo na Meta | pede o modelo
//   teste           → uma mensagem pro WhatsApp do Guto
//   enviar { empresa, cidade?, telefone, pedido } → uma empresa por vez; quem já recebeu não recebe de novo
//   conversas       → como está cada conversa do Valezão
//   marca { empresa, cidade?, telefone } → montadora que nos mandou pro WhatsApp (28/12, BYD). A Maia só faz o primeiro contato: a conversa
//                     já nasce com a equipe (modo humano), porque o plano dela não é o de R$ 300. modelo/status aceitam { qual:'marca' }
//   responder { telefone, texto, pdf?, nome? } → a equipe responde numa conversa do Valezão, com PDF se precisar (link https)
import { NextRequest, NextResponse } from 'next/server'
import { timingSafeEqual } from 'node:crypto'
import { oitoDb as db } from '@/lib/oito/db'
import { conversaDe, enviaModelo, enviaTexto, enviaPdf, janelaAberta, registraSaida, fone } from '@/lib/oito/wa'

export const maxDuration = 60
const NOME = 'valezao_convite_empresa'
const CORPO = 'Oi! Aqui é a Maia, assistente da escola Carreira no Digital. Sou eu que cuido do Valezão, o jogo do Vale do Taquari. 😊\n\nRecebemos teu pedido pra colocar a empresa *{{1}}* no jogo, e dá pra fazer! Posso te mostrar como funciona?'
const BOTOES = ['Quero ver', 'Tenho uma dúvida', 'Agora não']
const NOME_MARCA = 'valezao_convite_montadora'
const CORPO_MARCA = 'Oi! Aqui é a Maia, assistente da escola Carreira no Digital, de Lajeado. Falamos com a {{1}} pelo Instagram, e nos indicaram este número.\n\nFizemos o Valezão, o jogo grátis que recria nove cidades do Vale do Taquari. No primeiro dia, 8.348 pessoas jogaram.\n\nMontamos uma proposta pra *{{1}}* colocar seus carros dentro do jogo, já com as imagens. Posso mandar por aqui?'
const BOTOES_MARCA = ['Pode mandar', 'Falar com outra pessoa', 'Agora não']
const TOKEN = () => process.env.OITO_WA_TOKEN || process.env.WA_OFICIAL_TOKEN || '', WABA = () => process.env.OITO_WA_WABA_ID || ''
async function graph(caminho: string, corpo?: any) {
  const r = await fetch('https://graph.facebook.com/v25.0' + caminho, { method: corpo ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + TOKEN(), ...(corpo ? { 'Content-Type': 'application/json' } : {}) }, ...(corpo ? { body: JSON.stringify(corpo) } : {}), signal: AbortSignal.timeout(20000) })
  const j: any = await r.json().catch(() => ({}))
  return { ok: r.ok, j, erro: r.ok ? null : `${j?.error?.code || r.status} ${j?.error?.error_user_msg || j?.error?.message || ''}`.trim() }
}
async function situacao(nome = NOME) {
  const r = await graph(`/${WABA()}/message_templates?name=${nome}&fields=name,status,category,rejected_reason`)
  const m = (r.j?.data || []).find((x: any) => x.name === nome)
  return { ok: r.ok, erro: r.erro, existe: !!m, status: m?.status || null, categoria: m?.category || null, motivo: m?.rejected_reason || null }
}
export async function POST(req: NextRequest) {
  const a = Buffer.from(String(req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '')), certa = String(process.env.SUPABASE_SERVICE_ROLE_KEY || ''), k = Buffer.from(certa)
  if (!certa || a.length !== k.length || !timingSafeEqual(a, k)) return NextResponse.json({ ok: false, erro: 'não autorizado' }, { status: 401 })
  const b: any = await req.json().catch(() => ({})), diz = (o: any) => NextResponse.json(o)
  try {
    const marca = b.acao === 'marca' || b.qual === 'marca', nome = marca ? NOME_MARCA : NOME
    if (b.acao === 'status') return diz(await situacao(nome))
    if (b.acao === 'modelo') {
      const s = await situacao(nome); if (!s.ok || s.existe) return diz(s)
      const r = await graph(`/${WABA()}/message_templates`, { name: nome, category: marca ? 'MARKETING' : 'UTILITY', language: 'pt_BR', components: [
        { type: 'BODY', text: marca ? CORPO_MARCA : CORPO, example: { body_text: [[marca ? 'Montadora Exemplo' : 'Padaria do Vale']] } },
        { type: 'BUTTONS', buttons: (marca ? BOTOES_MARCA : BOTOES).map(text => ({ type: 'QUICK_REPLY', text })) } ] })
      return diz(r.ok ? { ok: true, status: r.j.status, categoria: r.j.category } : { ok: false, erro: r.erro })
    }
    if (b.acao === 'conversas') {
      const l = (await db.lista('wa_conversas', { fase: 'maia' })).filter((c: any) => c.rascunho?.valezao && (!c.simulado || b.simulados))
      const lidas = await Promise.all(l.map((c: any) => b.mensagens ? db.lista('wa_msgs', { conversa_id: c.id }, { ordem: 'criado_em' }) : []))
      return diz({ ok: true, conversas: l.map((c: any, i: number) => ({ ...c.rascunho.valezao, id: c.id, telefone: c.telefone, modo: c.modo, ultima: c.ultima_msg, em_ultima: c.ultima_msg_em, msgs: lidas[i].slice(-60).map((m: any) => ({ autor: m.autor, texto: String(m.texto || '').slice(0, 1500), em: m.criado_em })) })) })
    }
    if (b.acao === 'responder') {
      const texto = String(b.texto || '').trim().slice(0, 4000), pdf = String(b.pdf || ''), arquivo = String(b.nome || 'Proposta.pdf').slice(0, 100)
      if (!texto || (pdf && !/^https:\/\//.test(pdf))) return diz({ ok: false, erro: 'falta o texto ou o link do PDF não serve' })
      const cv: any = (await db.lista('wa_conversas', { fase: 'maia' })).find((c: any) => c.rascunho?.valezao && c.telefone === fone(b.telefone))
      if (!cv) return diz({ ok: false, erro: 'não achei conversa do Valezão nesse número' })
      if (!janelaAberta(cv)) return diz({ ok: false, erro: 'passaram 24 h da última mensagem da empresa' })
      await db.atualiza('wa_conversas', { id: cv.id }, { modo: 'humano', nao_lidas: 0 })
      const r: any = await enviaTexto(cv.telefone, texto); await registraSaida(cv, 'dono', texto, r)
      if (!r.ok || !pdf) return diz({ ok: r.ok, erro: r.erro })
      const d: any = await enviaPdf(cv.telefone, pdf, arquivo); await registraSaida(cv, 'dono', '(PDF) ' + arquivo, d, 'documento')
      return diz({ ok: d.ok, erro: d.erro })
    }
    if (!['teste', 'enviar', 'marca'].includes(b.acao)) return diz({ ok: false, erro: 'ação desconhecida' })
    const s = await situacao(nome); if (s.status !== 'APPROVED') return diz({ ok: false, parou: 'modelo ' + (s.status || 'não criado'), motivo: s.motivo })
    if (b.acao === 'teste') {
      const { whatsGuto } = await import('@/lib/maia/ligacao-rick'); const w = await whatsGuto()
      if (!w) return diz({ ok: false, erro: 'sem WhatsApp do Guto' })
      return diz(await enviaModelo(w, NOME, 'pt_BR', ['Padaria do Vale']))
    }
    const empresa = String(b.empresa || '').trim().slice(0, 60), tel = fone(b.telefone)
    if (!empresa || !/^55\d{10,11}$/.test(tel)) return diz({ ok: false, erro: 'empresa ou telefone inválido' })
    const cv: any = await conversaDe(tel)
    if (cv.rascunho?.valezao?.em) return diz({ ok: false, pulou: 'já recebeu o convite', em: cv.rascunho.valezao.em })
    if (cv.optout) return diz({ ok: false, pulou: 'pediu pra não receber mensagem' })
    if (cv.modo === 'humano' || cv.rascunho?.maia?.lead_id) return diz({ ok: false, pulou: 'já tem conversa de outro assunto nesse número: decidir com a equipe' })
    const r: any = await enviaModelo(tel, nome, 'pt_BR', [empresa])
    if (!r.ok) return diz({ ok: false, erro: r.erro })
    await db.atualiza('wa_conversas', { id: cv.id }, { fase: 'maia', modo: marca ? 'humano' : 'ia', ia_respostas: 0, nome: cv.nome || empresa, rascunho: { ...(cv.rascunho || {}), valezao: { empresa, cidade: String(b.cidade || '').slice(0, 60), pedido: String(b.pedido || '').slice(0, 600), em: new Date().toISOString() } } })
    await registraSaida(cv, 'sistema', (marca ? CORPO_MARCA : CORPO).replaceAll('{{1}}', empresa) + '\n\n' + (marca ? BOTOES_MARCA : BOTOES).map(t => `[${t}]`).join('  '), r, 'modelo')
    return diz({ ok: true, wamid: r.wamid })
  } catch (e: any) { return diz({ ok: false, erro: String(e?.message || e).slice(0, 300) }) }
}
