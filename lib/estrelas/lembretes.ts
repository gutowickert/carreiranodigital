// Mais estrelas no Google (13/12/2026): lembretes da Maia por e-mail, pra puxar de volta o aluno que comprou e parou.
// Cópia adaptada de lib/clientesdevolta/lembretes.ts. Roda dentro do cron /api/estrelas/varre (a cada 15 min). Regras:
// - só das 9h às 20h de Brasília; no máximo 1 lembrete por aluno a cada 48 h; cada tipo no máximo 1 vez por aluno;
// - nada pra pedido de teste, pedido que não está pago, perfil.sem_lembretes = true, nem depois de 60 dias da compra;
// - tudo fica em est_eventos (tipo 'lembrete', detalhe { tipo, enviado, motivo }). Envio que falha tenta de novo depois de 6 h, no máximo 3 vezes por tipo.
// Tipos, na ordem de prioridade: nao_entrou, uma_semana, link_sem_pedido, parou_no_passo.
import { estDb as db } from './db'
import { estConfig, linkAcesso } from './config'
import { enviaEmail, esc, SUPORTE } from './email'
import { MISSOES } from './metodo'

export type TipoLembrete = 'nao_entrou' | 'parou_no_passo' | 'link_sem_pedido' | 'uma_semana'
export type Lembrete = { tipo: TipoLembrete; assunto: string; html: string; link: string }
type Envio = (para: string, assunto: string, html: string, extra: { nomeDe?: string; headers?: Record<string, string> }) => Promise<{ enviado: boolean; id?: string; motivo?: string }>

const H = 3600e3, D = 24 * H
export const regrasLembrete = { horaIni: 9, horaFim: 20, intervalo: 48 * H, janelaDias: 60, reTentarDepois: 6 * H, tentativas: 3, maxPorRodada: 20 }
const NOME_DE = 'Maia, da Carreira no Digital'

export const horaBrasilia = (d: Date) => +new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', hour: 'numeric', hourCycle: 'h23' }).format(d)
export const linkSemLembretes = (token: string) => `${estConfig.urlSite}/api/estrelas/sem-lembretes?t=${encodeURIComponent(token)}`
const ms = (s: unknown) => { const t = s ? Date.parse(String(s)) : NaN; return Number.isFinite(t) ? t : 0 }
const primeiroNome = (n: unknown) => String(n || '').trim().split(/\s+/)[0]?.replace(/[^\p{L}'-]/gu, '').slice(0, 30) || ''

function molduraLembrete(titulo: string, paragrafos: string[], botao: string, link: string, token: string) {
  const corpo = paragrafos.map(p => `<p style="margin:0 0 14px">${p}</p>`).join('')
  return `<div style="background:#f6f4fb;padding:28px 12px;font-family:Arial,Helvetica,sans-serif"><div style="max-width:540px;margin:0 auto;background:#ffffff;border:1px solid #e4dff0;border-radius:16px;padding:30px 26px;color:#17122a">
<div style="font-size:13px;font-weight:bold;letter-spacing:.12em;text-transform:uppercase;color:#6d28d9">${esc(estConfig.marca)}</div>
<h1 style="font-size:23px;line-height:1.25;color:#17122a;margin:12px 0 14px">${esc(titulo)}</h1>
<div style="font-size:16px;line-height:1.6;color:#3d3654;margin:0 0 8px">${corpo}</div>
<a href="${link}" style="display:inline-block;background:#6d28d9;color:#ffffff;text-decoration:none;font-weight:bold;font-size:17px;padding:15px 26px;border-radius:999px">${esc(botao)}</a>
<p style="font-size:16px;line-height:1.5;color:#3d3654;margin:26px 0 0">Até já,<br><b style="color:#17122a">Maia</b><br><span style="font-size:14px;color:#6e6885">da Carreira no Digital</span></p>
<p style="font-size:13px;color:#6e6885;margin-top:24px;line-height:1.5;border-top:1px solid #e4dff0;padding-top:14px">Ficou com dúvida? É só responder este e-mail ou escrever pra <a href="mailto:${SUPORTE}" style="color:#6d28d9">${SUPORTE}</a>.<br>
Tu recebe este lembrete porque comprou o ${esc(estConfig.marca)}. <a href="${linkSemLembretes(token)}" style="color:#6e6885">Não quero mais lembretes</a></p>
</div></div>`
}

export function montaLembrete(tipo: TipoLembrete, a: any): Lembrete {
  const nome = primeiroNome(a.nome), maia = nome ? `${esc(nome)}, aqui é a Maia.` : 'Aqui é a Maia.'
  const base = linkAcesso(a.token)
  const perfil = a.perfil || {}, res = a.resultado || {}
  const negocio = String(perfil.negocio || '').trim().slice(0, 60)

  if (tipo === 'nao_entrou') {
    return { tipo, link: base, assunto: 'Teu primeiro passo leva uns 15 minutos',
      html: molduraLembrete(`${nome ? nome + ', teu' : 'Teu'} passo a passo está te esperando`, [
        'Aqui é a Maia. Vi que tu ainda não entrou no Mais estrelas no Google.',
        'O primeiro passo leva uns 15 minutos: a gente arruma a tua ficha no Google e pega o link que leva o cliente direto pra tela de avaliar. Dá pra fazer pelo celular.',
        'Quando tu entrar, eu já estou lá pra ir contigo.',
      ], 'Começar o primeiro passo', base, a.token) }
  }

  if (tipo === 'parou_no_passo') {
    const m = MISSOES.find(p => !a.progresso?.[p.id]) || MISSOES[0]
    const link = `${base}#missao/${m.id}`
    return { tipo, link, assunto: `Tu parou no passo ${m.numero}: ${m.titulo}`,
      html: molduraLembrete('A gente continua de onde parou', [
        `${maia} Tu parou no passo ${m.numero}, "${esc(m.titulo)}".`,
        `Eu guardei tudo o que tu já fez${negocio ? ` e já conheço o ${esc(negocio)}` : ''}. É só abrir que a gente continua de onde parou.`,
        `Neste passo: ${esc(m.resumo.charAt(0).toLowerCase() + m.resumo.slice(1))}`,
      ], `Continuar o passo ${m.numero}`, link, a.token) }
  }

  if (tipo === 'link_sem_pedido') {
    const link = `${base}#missao/${a.entregas?.mensagem ? 'levas' : 'mensagem'}`
    return { tipo, link, assunto: 'Teu link de avaliação já está pronto',
      html: molduraLembrete(nome ? `${nome}, falta só pedir` : 'Falta só pedir', [
        `${maia} Tu já pegou o link de avaliação da tua ficha no Google. A parte mais chata já foi.`,
        'Que tal pedir pros 10 últimos clientes que tu atendeu hoje? Leva uns 15 minutos, direto no teu WhatsApp, um por um, trocando o nome de cada um. Pede pra todos, com a opinião sincera de cada um.',
        a.entregas?.mensagem ? 'A mensagem já está pronta no passo 3. No passo 4 eu te mostro como mandar em levas sem incomodar ninguém.' : 'A mensagem ainda não está pronta? No passo 3 eu escrevo contigo, no teu jeito de falar, em poucos minutos.',
      ], a.entregas?.mensagem ? 'Mandar os primeiros pedidos' : 'Escrever a mensagem com a Maia', link, a.token) }
  }

  // uma_semana
  const link = `${base}#ferramenta/estrelas`
  const ped = (+res.pedidos || 0) + (+res.fila_enviados || 0)
  return { tipo, link, assunto: 'Quantas avaliações chegaram?',
    html: molduraLembrete('Faz uma semana dos primeiros pedidos', [
      `${maia} Faz uma semana que tu começou a pedir avaliação${ped ? ` (${ped} pedidos até agora, pelo teu painel)` : ''}. Quantas chegaram?`,
      'No painel Estrelas da tua área tem o botão "Ler do Google agora": ele traz a nota e o total da tua ficha e mostra quantas são novas desde o começo.',
      'E as avaliações que chegaram: cola no passo 5 que eu escrevo a resposta contigo. Responder todas mostra pra quem está procurando que tem gente cuidando do negócio.',
    ], 'Abrir o painel Estrelas', link, a.token) }
}

export type Contexto = { aluno: any; pedido: any | null; ultimaMensagem: number; temMensagem: boolean; eventos: any[]; agora: number }
export function decideLembrete(c: Contexto): { tipo: TipoLembrete } | { nada: string } {
  const { aluno: a, pedido: p, agora } = c
  const perfil = a.perfil || {}, prog = a.progresso || {}, res = a.resultado || {}
  if (perfil.sem_lembretes === true) return { nada: 'pediu pra não receber' }
  if (!p || p.status !== 'pago') return { nada: 'pedido não está pago' }
  if (p.origem?.teste) return { nada: 'pedido de teste' }
  if (!a.email) return { nada: 'sem e-mail' }
  const compra = ms(p.pago_em) || ms(a.criado_em)
  if (agora - compra > regrasLembrete.janelaDias * D) return { nada: 'mais de 60 dias da compra' }

  const lemb = c.eventos.filter(e => e.tipo === 'lembrete' && e.detalhe?.tipo)
  const enviados = lemb.filter(e => e.detalhe.enviado)
  if (enviados.some(e => agora - ms(e.criado_em) < regrasLembrete.intervalo)) return { nada: 'recebeu um lembrete há menos de 48 h' }
  if (lemb.some(e => !e.detalhe.enviado && agora - ms(e.criado_em) < regrasLembrete.reTentarDepois)) return { nada: 'falhou há pouco, tenta mais tarde' }
  const jaFoi = (t: TipoLembrete) => enviados.some(e => e.detalhe.tipo === t) || lemb.filter(e => e.detalhe.tipo === t).length >= regrasLembrete.tentativas

  const datasProg = Object.values(prog).map((v: any) => ms(v?.concluida_em))
  const ultimaAtividade = Math.max(c.ultimaMensagem, ms(perfil.atualizado_em), ms(res.atualizado_em), ...datasProg, 0)
  // o perfil pode vir preenchido pela prévia grátis: "entrou" é ter conversado, salvo o perfil (atualizado_em) ou concluído um passo
  const ativo = c.temMensagem || !!perfil.atualizado_em || datasProg.some(Boolean)
  const concluiu = MISSOES.every(m => prog[m.id])
  const pediu = (+res.pedidos || 0) + (+res.fila_enviados || 0) > 0
  const inicioPedidos = ms(res.primeiro_pedido_em) || ms(prog.levas?.concluida_em)

  if (!jaFoi('nao_entrou') && !ativo && agora - compra >= D) return { tipo: 'nao_entrou' }
  if (!jaFoi('uma_semana') && !concluiu && inicioPedidos && agora - inicioPedidos >= 7 * D) return { tipo: 'uma_semana' }
  if (!jaFoi('link_sem_pedido') && perfil.link_avaliacao && !pediu && !prog.levas) {
    const ref = ms(prog.ficha?.concluida_em) || ultimaAtividade
    if (ref && agora - ref >= 3 * D && agora - ultimaAtividade >= D) return { tipo: 'link_sem_pedido' }
  }
  if (!jaFoi('parou_no_passo') && ativo && !concluiu && ultimaAtividade && agora - ultimaAtividade >= 2 * D) return { tipo: 'parou_no_passo' }
  return { nada: 'nenhum lembrete agora' }
}

export async function rodaLembretes(op: { agora?: Date; enviar?: Envio; ate?: number } = {}) {
  const agoraD = op.agora || new Date(), agora = agoraD.getTime()
  const enviar: Envio = op.enviar || enviaEmail
  const ate = op.ate || Date.now() + 25e3
  const hora = horaBrasilia(agoraD)
  if (hora < regrasLembrete.horaIni || hora >= regrasLembrete.horaFim) return { ok: true, fora_do_horario: true, hora, enviados: [] as string[] }

  const desde = new Date(agora - (regrasLembrete.janelaDias + 2) * D).toISOString()
  const alunos = await db.busca('alunos', {}, { desde, ordem: 'criado_em.desc', limite: 1000, campos: 'id,criado_em,token,email,nome,pedido_id,perfil,progresso,resultado,mensagem:entregas->>mensagem' })
  const pedidos = await db.busca('pedidos', { status: 'pago' }, { desde, limite: 1000, campos: 'id,status,pago_em,origem' })
  const porPedido = new Map(pedidos.map((p: any) => [p.id, p]))
  const evs = await db.busca('eventos', { tipo: 'lembrete' }, { desde, ordem: 'criado_em.desc', limite: 1000 })
  const eventosCompletos = evs.length < 1000   // passou de 1000: busca os de cada aluno separado (o banco não avisa que cortou)

  const enviados: string[] = [], erros: string[] = []
  let conferidos = 0
  for (const a of alunos) {
    if (enviados.length >= regrasLembrete.maxPorRodada || Date.now() > ate) break
    try {
      if (a.perfil?.sem_lembretes === true || !a.email) continue
      const pedido = porPedido.get(a.pedido_id) || null
      if (!pedido || pedido.origem?.teste) continue
      const eventos = eventosCompletos ? evs.filter((e: any) => e.aluno_id === a.id) : await db.busca('eventos', { aluno_id: a.id, tipo: 'lembrete' })
      const pre = decideLembrete({ aluno: a, pedido, ultimaMensagem: 0, temMensagem: true, eventos, agora })
      if ('nada' in pre && /48 h|60 dias|tenta mais tarde/.test(pre.nada)) continue
      conferidos++
      const ult = await db.um('mensagens', { aluno_id: a.id }, { ordem: 'criado_em.desc', campos: 'criado_em' })
      const d = decideLembrete({ aluno: a, pedido, ultimaMensagem: ult ? ms(ult.criado_em) : 0, temMensagem: !!ult, eventos, agora })
      if ('nada' in d) continue
      const aluno = { ...a, entregas: { ...(a.entregas || {}), ...(a.mensagem ? { mensagem: a.mensagem } : {}) } }
      const l = montaLembrete(d.tipo, aluno)
      const r = await enviar(a.email, l.assunto, l.html, { nomeDe: NOME_DE, headers: { 'List-Unsubscribe': `<${linkSemLembretes(a.token)}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } })
        .catch((e: any) => ({ enviado: false, motivo: String(e?.message || e).slice(0, 200) }))
      await db.insere('eventos', { aluno_id: a.id, pedido_id: a.pedido_id || null, tipo: 'lembrete', criado_em: agoraD.toISOString(),
        detalhe: { tipo: d.tipo, enviado: !!r.enviado, motivo: r.enviado ? null : (r.motivo || 'falhou'), id: (r as any).id || null } })
        .catch((e: any) => console.error('est/lembrete evento', String(e).slice(0, 200)))
      if (r.enviado) enviados.push(`${d.tipo}:${a.id}`); else erros.push(`${d.tipo}:${a.id}: ${r.motivo || 'falhou'}`)
    } catch (e: any) {
      erros.push(`${a.id}: ${String(e?.message || e).slice(0, 160)}`)
    }
  }
  return { ok: true, hora, alunos: alunos.length, conferidos, enviados, erros }
}
