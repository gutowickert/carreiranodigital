// Clientes de Volta (13/12/2026): lembretes da Maia por e-mail, pra puxar de volta o aluno que comprou e parou.
// Roda dentro do cron /api/clientesdevolta/varre (a cada 15 min). Regras:
// - só das 9h às 20h de Brasília; no máximo 1 lembrete por aluno a cada 48 h; cada tipo no máximo 1 vez por aluno;
// - nada pra pedido de teste, pedido que não está pago (cancelado, reembolsado), perfil.sem_lembretes = true, nem depois de 60 dias da compra;
// - tudo fica em cdv_eventos (tipo 'lembrete', detalhe { tipo, enviado, motivo }). Envio que falha não conta como enviado:
//   tenta de novo depois de 6 h, no máximo 3 vezes por tipo. Nunca derruba o cron (quem chama também segura o erro).
// Tipos, na ordem de prioridade: nao_entrou, uma_semana, lista_sem_envio, parou_no_passo.
import { cdvDb as db } from './db'
import { cdvConfig, linkAcesso } from './config'
import { enviaEmail, esc, SUPORTE } from './email'
import { MISSOES } from './metodo'

export type TipoLembrete = 'nao_entrou' | 'parou_no_passo' | 'lista_sem_envio' | 'uma_semana'
export type Lembrete = { tipo: TipoLembrete; assunto: string; html: string; link: string }
type Envio = (para: string, assunto: string, html: string, extra: { nomeDe?: string; headers?: Record<string, string> }) => Promise<{ enviado: boolean; id?: string; motivo?: string }>

const H = 3600e3, D = 24 * H
export const regrasLembrete = { horaIni: 9, horaFim: 20, intervalo: 48 * H, janelaDias: 60, reTentarDepois: 6 * H, tentativas: 3, maxPorRodada: 20 }
const NOME_DE = 'Maia, da Carreira no Digital'
const PASSOS = MISSOES.filter(m => !m.bump)

export const horaBrasilia = (d: Date) => +new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', hour: 'numeric', hourCycle: 'h23' }).format(d)
export const linkSemLembretes = (token: string) => `${cdvConfig.urlSite}/api/clientesdevolta/sem-lembretes?t=${encodeURIComponent(token)}`
const ms = (s: unknown) => { const t = s ? Date.parse(String(s)) : NaN; return Number.isFinite(t) ? t : 0 }
const primeiroNome = (n: unknown) => String(n || '').trim().split(/\s+/)[0]?.replace(/[^\p{L}'-]/gu, '').slice(0, 30) || ''

// ---------- o grupo de começar, lido da entrega do passo 1 ("- Hora de voltar: 46 clientes ...", "Começar por: Hora de voltar, 40 por dia") ----------
export function grupoDeComecar(entrega: unknown): { nome: string; qtd: number | null } | null {
  const txt = String(entrega || '').replace(/\*\*/g, '')
  const grupos = txt.split(/\r?\n/).map(l => l.match(/^\s*(?:[-*•]|\d+[.)])\s*([^:\n]{2,40}):\s*(.*)$/)).filter(Boolean).map(m => {
    const n = m![2].match(/\d{1,3}(?:\.\d{3})+|\d+/)
    return { nome: m![1].trim(), qtd: n ? parseInt(n[0].replace(/\./g, ''), 10) : null }
  }).filter(g => !/^come[cç]ar|^jeito/i.test(g.nome))
  if (!grupos.length) return null
  const comeca = (txt.match(/^\s*come[cç]ar por\s*:\s*(.+)$/im) || [])[1]?.toLowerCase() || ''
  return grupos.find(g => comeca.includes(g.nome.toLowerCase())) || grupos[0]
}

// ---------- os textos ----------
function molduraLembrete(titulo: string, paragrafos: string[], botao: string, link: string, token: string) {
  const corpo = paragrafos.map(p => `<p style="margin:0 0 14px">${p}</p>`).join('')
  return `<div style="background:#f6f4fb;padding:28px 12px;font-family:Arial,Helvetica,sans-serif"><div style="max-width:540px;margin:0 auto;background:#ffffff;border:1px solid #e4dff0;border-radius:16px;padding:30px 26px;color:#17122a">
<div style="font-size:13px;font-weight:bold;letter-spacing:.12em;text-transform:uppercase;color:#6d28d9">${esc(cdvConfig.marca)}</div>
<h1 style="font-size:23px;line-height:1.25;color:#17122a;margin:12px 0 14px">${esc(titulo)}</h1>
<div style="font-size:16px;line-height:1.6;color:#3d3654;margin:0 0 8px">${corpo}</div>
<a href="${link}" style="display:inline-block;background:#6d28d9;color:#ffffff;text-decoration:none;font-weight:bold;font-size:17px;padding:15px 26px;border-radius:999px">${esc(botao)}</a>
<p style="font-size:16px;line-height:1.5;color:#3d3654;margin:26px 0 0">Até já,<br><b style="color:#17122a">Maia</b><br><span style="font-size:14px;color:#6e6885">da Carreira no Digital</span></p>
<p style="font-size:13px;color:#6e6885;margin-top:24px;line-height:1.5;border-top:1px solid #e4dff0;padding-top:14px">Ficou com dúvida? É só responder este e-mail ou escrever pra <a href="mailto:${SUPORTE}" style="color:#6d28d9">${SUPORTE}</a>.<br>
Tu recebe este lembrete porque comprou o Clientes de Volta. <a href="${linkSemLembretes(token)}" style="color:#6e6885">Não quero mais lembretes</a></p>
</div></div>`
}

// monta o e-mail de cada tipo a partir do que o aluno já fez (ramo do perfil, grupos da entrega "lista", passo onde parou, números do painel)
export function montaLembrete(tipo: TipoLembrete, a: any): Lembrete {
  const nome = primeiroNome(a.nome), maia = nome ? `${esc(nome)}, aqui é a Maia.` : 'Aqui é a Maia.'
  const base = linkAcesso(a.token)
  const perfil = a.perfil || {}, res = a.resultado || {}, entregas = a.entregas || {}
  const ramo = String(perfil.ramo || '').trim().toLowerCase().slice(0, 60)

  if (tipo === 'nao_entrou') {
    const link = base
    return { tipo, link, assunto: 'Teu primeiro passo leva uns 10 minutos',
      html: molduraLembrete(`${nome ? nome + ', teu' : 'Teu'} passo a passo está te esperando`, [
        'Aqui é a Maia. Vi que tu ainda não entrou no Clientes de Volta.',
        'O primeiro passo leva uns 10 minutos: a gente acha junto quem já comprou de ti e sumiu. Dá pra fazer pelo celular, direto no teu WhatsApp, sem exportar nada.',
        'Quando tu entrar, eu já estou lá pra ir contigo.',
      ], 'Começar o primeiro passo', link, a.token) }
  }

  if (tipo === 'parou_no_passo') {
    const m = PASSOS.find(p => !a.progresso?.[p.id]) || PASSOS[0]
    const link = `${base}#missao/${m.id}`
    return { tipo, link, assunto: `Tu parou no passo ${m.numero}: ${m.titulo}`,
      html: molduraLembrete('A gente continua de onde parou', [
        `${maia} Tu parou no passo ${m.numero}, "${esc(m.titulo)}".`,
        `Eu guardei tudo o que tu já fez${ramo ? ` e já conheço o teu negócio (${esc(ramo)})` : ''}. É só abrir que a gente continua de onde parou, sem começar de novo.`,
        `Neste passo: ${esc(m.resumo.charAt(0).toLowerCase() + m.resumo.slice(1))}`,
      ], `Continuar o passo ${m.numero}`, link, a.token) }
  }

  if (tipo === 'lista_sem_envio') {
    const g = grupoDeComecar(a.lista ?? entregas.lista)
    const temMensagens = !!entregas.mensagens
    const link = `${base}#missao/${temMensagens ? 'envio' : 'mensagens'}`
    const hoje = g?.qtd ? Math.min(10, g.qtd) : 10
    const assunto = g?.qtd ? `Teus ${g.qtd} clientes da ${g.nome} estão esperando notícia tua` : g ? `Teus clientes da ${g.nome} estão esperando notícia tua` : 'Tua lista de clientes já está pronta'
    const abre = g?.qtd ? `Tu já separou a lista no passo 1: ${g.qtd} clientes no grupo "${esc(g.nome)}", que é por onde a gente combinou de começar.`
      : g ? `Tu já separou a lista no passo 1, com o grupo "${esc(g.nome)}" pra começar.` : 'Tu já separou os teus clientes em grupos no passo 1. A parte mais difícil já foi.'
    return { tipo, link, assunto,
      html: molduraLembrete(nome ? `${nome}, falta só eles saberem de ti` : 'Falta só eles saberem de ti', [
        `Aqui é a Maia. ${abre}`,
        `Que tal mandar pros primeiros ${hoje} hoje? Leva uns 15 minutos, direto no teu WhatsApp, uma conversa por vez, trocando o nome de cada um.`,
        temMensagens ? 'As mensagens já estão prontas no passo 3. No passo 4 eu te mostro como mandar sem risco de bloqueio.'
          : 'A mensagem ainda não está pronta? No passo 3 eu escrevo contigo, no teu jeito de falar, em poucos minutos.',
      ], temMensagens ? 'Mandar as primeiras mensagens' : 'Escrever a mensagem com a Maia', link, a.token) }
  }

  // uma_semana
  const link = `${base}#ferramenta/painel`
  const env = +res.enviados || 0, resp = +res.responderam || 0
  const numeros = env ? `Pelo teu painel, foram ${env} mensagens até agora${resp ? ` e ${resp} ${resp === 1 ? 'pessoa respondeu' : 'pessoas responderam'}` : ''}. ` : ''
  return { tipo, link, assunto: 'Quantos dos teus clientes responderam?',
    html: molduraLembrete('Faz uma semana das primeiras mensagens', [
      `${maia} Faz uma semana que tu começou a chamar os teus clientes de volta. Quantos responderam?`,
      `${numeros}${env ? 'Se teve resposta ou venda nova, anota' : 'Anota'} no painel "Quanto voltou" da tua área. Se tu mandou direto pelo WhatsApp, tem o campo "Anotar à mão". É ali que tu enxerga quanto dinheiro voltou pro caixa.`,
      'E quem respondeu e ainda não fechou: cola a resposta da pessoa no passo 5 que eu te sugiro o que dizer pra fechar.',
    ], 'Anotar no painel', link, a.token) }
}

// ---------- a decisão (sem banco: dá pra testar com um "agora" fixo) ----------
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
  const ativo = c.temMensagem || !!perfil.ramo
  const concluiu = PASSOS.every(m => prog[m.id])
  const temLista = !!(a.lista ?? a.entregas?.lista)
  const enviou = +res.enviados > 0
  const inicioEnvio = ms(res.primeiro_envio_em) || (enviou ? ms(res.atualizado_em) : 0) || ms(prog.envio?.concluida_em)

  if (!jaFoi('nao_entrou') && !ativo && agora - compra >= D) return { tipo: 'nao_entrou' }
  if (!jaFoi('uma_semana') && !concluiu && inicioEnvio && agora - inicioEnvio >= 7 * D) return { tipo: 'uma_semana' }
  if (!jaFoi('lista_sem_envio') && temLista && !enviou && !prog.envio) {
    const ref = ms(prog.lista?.concluida_em) || ultimaAtividade
    if (ref && agora - ref >= 3 * D && agora - ultimaAtividade >= D) return { tipo: 'lista_sem_envio' }
  }
  if (!jaFoi('parou_no_passo') && ativo && !concluiu && ultimaAtividade && agora - ultimaAtividade >= 2 * D) return { tipo: 'parou_no_passo' }
  return { nada: 'nenhum lembrete agora' }
}

// ---------- a rodada (chamada pelo cron) ----------
export async function rodaLembretes(op: { agora?: Date; enviar?: Envio; ate?: number } = {}) {
  const agoraD = op.agora || new Date(), agora = agoraD.getTime()
  const enviar: Envio = op.enviar || enviaEmail
  const ate = op.ate || Date.now() + 25e3
  const hora = horaBrasilia(agoraD)
  if (hora < regrasLembrete.horaIni || hora >= regrasLembrete.horaFim) return { ok: true, fora_do_horario: true, hora, enviados: [] as string[] }

  const desde = new Date(agora - (regrasLembrete.janelaDias + 2) * D).toISOString()
  // só os campos que a decisão usa (as entregas são grandes: do passo 1 vem só o texto da lista, e só se existir)
  const alunos = await db.busca('alunos', {}, { desde, ordem: 'criado_em.desc', limite: 1000, campos: 'id,criado_em,token,email,nome,pedido_id,perfil,progresso,resultado,lista:entregas->>lista,mensagens:entregas->>mensagens' })
  const pedidos = await db.busca('pedidos', { status: 'pago' }, { desde, limite: 1000, campos: 'id,status,pago_em,origem' })
  const porPedido = new Map(pedidos.map((p: any) => [p.id, p]))
  const evs = await db.busca('eventos', { tipo: 'lembrete' }, { desde, ordem: 'criado_em.desc', limite: 1000 })
  const eventosCompletos = evs.length < 1000   // passou de 1000: busca os de cada aluno separado (o banco não avisa que cortou)

  const enviados: string[] = [], erros: string[] = []
  let conferidos = 0
  for (const a of alunos) {
    if (enviados.length >= regrasLembrete.maxPorRodada || Date.now() > ate) break
    try {
      // filtros baratos primeiro, sem ir ao banco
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
      // o texto do passo 3 só importa no lembrete da lista (muda o botão); no modo local as entregas vêm inteiras
      const aluno = { ...a, entregas: { ...(a.entregas || {}), ...(a.lista ? { lista: a.lista } : {}), ...(a.mensagens ? { mensagens: a.mensagens } : {}) } }
      const l = montaLembrete(d.tipo, aluno)
      const r = await enviar(a.email, l.assunto, l.html, { nomeDe: NOME_DE, headers: { 'List-Unsubscribe': `<${linkSemLembretes(a.token)}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } })
        .catch((e: any) => ({ enviado: false, motivo: String(e?.message || e).slice(0, 200) }))
      // a data do evento é o "agora" da rodada (em produção é a hora real; no teste, a hora fixa), pra regra das 48 h valer igual nos dois
      await db.insere('eventos', { aluno_id: a.id, pedido_id: a.pedido_id || null, tipo: 'lembrete', criado_em: agoraD.toISOString(),
        detalhe: { tipo: d.tipo, enviado: !!r.enviado, motivo: r.enviado ? null : (r.motivo || 'falhou'), id: (r as any).id || null } })
        .catch((e: any) => console.error('cdv/lembrete evento', String(e).slice(0, 200)))
      if (r.enviado) enviados.push(`${d.tipo}:${a.id}`); else erros.push(`${d.tipo}:${a.id}: ${r.motivo || 'falhou'}`)
    } catch (e: any) {
      erros.push(`${a.id}: ${String(e?.message || e).slice(0, 160)}`)
    }
  }
  return { ok: true, hora, alunos: alunos.length, conferidos, enviados, erros }
}
