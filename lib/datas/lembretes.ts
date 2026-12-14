// Datas que vendem (13/12/2026): a Maia avisando ANTES, por e-mail. Roda dentro do cron /api/datas/varre (a cada 15 min).
// Três tipos:
// - 'etapa': na véspera de cada etapa do calendário da data (ex.: "amanhã é dia do lembrete pra tua lista"), com o que fazer e o botão
//   que abre a missão certa. É o coração do produto: o dono não precisa lembrar do calendário. Uma vez por etapa.
// - 'nao_entrou': comprou e não entrou em 24 h.
// - 'parou_no_passo': começou e parou há 2 dias, ainda antes do fim da campanha.
// Regras: só das 9h às 20h de Brasília; no máximo 1 e-mail por aluno por dia (o de etapa tem prioridade); nada pra pedido de teste,
// pedido que não está pago, perfil.sem_lembretes = true, nem depois de 10 dias do fim do calendário. Tudo fica em dat_eventos
// (tipo 'lembrete', detalhe { tipo, chave, enviado, motivo }). Envio que falha tenta de novo depois de 6 h, no máximo 3 vezes por chave.
import { datDb as db } from './db'
import { datConfig, dataPorId, linkAcesso, type DataComercial, type Etapa } from './config'
import { enviaEmail, esc, SUPORTE } from './email'
import { MISSOES } from './metodo'

export type TipoLembrete = 'etapa' | 'nao_entrou' | 'parou_no_passo'
type Envio = (para: string, assunto: string, html: string, extra: { nomeDe?: string; headers?: Record<string, string> }) => Promise<{ enviado: boolean; id?: string; motivo?: string }>

const H = 3600e3, D = 24 * H
export const regrasLembrete = { horaIni: 9, horaFim: 20, reTentarDepois: 6 * H, tentativas: 3, maxPorRodada: 25, diasDepoisDoFim: 10 }
const NOME_DE = 'Maia, da Carreira no Digital'

export const horaBrasilia = (d: Date) => +new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', hour: 'numeric', hourCycle: 'h23' }).format(d)
export const diaBrasilia = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
const somaDia = (dia: string, n: number) => { const t = new Date(dia + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10) }
const diaBonito = (dia: string) => new Date(dia + 'T12:00:00Z').toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'numeric', timeZone: 'UTC' })
export const linkSemLembretes = (token: string) => `${datConfig.urlSite}/api/datas/sem-lembretes?t=${encodeURIComponent(token)}`
const ms = (s: unknown) => { const t = s ? Date.parse(String(s)) : NaN; return Number.isFinite(t) ? t : 0 }
const primeiroNome = (n: unknown) => String(n || '').trim().split(/\s+/)[0]?.replace(/[^\p{L}'-]/gu, '').slice(0, 30) || ''

// qual missão abre em cada etapa (pelo título da etapa)
function missaoDaEtapa(e: Etapa): string {
  const t = e.titulo.toLowerCase()
  if (/post|abertura/.test(t)) return 'arte'
  if (/resultado/.test(t)) return 'resultado'
  if (/montar/.test(t)) return 'oferta'
  return 'envio'
}
function oQueFazer(e: Etapa): string {
  const t = e.titulo.toLowerCase()
  if (/aviso/.test(t)) return 'A mensagem de aviso está pronta no passo 3. Manda até 40 por dia, uma por uma, trocando o nome. Na ferramenta Lista e envio, aba "3. Enviar", rodada "Aviso".'
  if (/lembrete/.test(t)) return 'Manda o lembrete só pra quem não respondeu o aviso, uma vez só. Na ferramenta, aba "3. Enviar", rodada "Lembrete": ela já tira quem respondeu.'
  if (/última|ultima|fim/.test(t)) return 'Manda a última chamada só pra quem ainda não comprou, com o prazo verdadeiro. Na ferramenta, rodada "Última chamada".'
  if (/post|abertura/.test(t)) return 'O texto do post está no passo 4. No gerador de arte, toca em "Puxar da minha entrega", escolhe o post e baixa a imagem. A mesma arte serve pro status do WhatsApp.'
  if (/resultado/.test(t)) return 'Anota quantos compraram e quanto vendeu. No passo 6 eu te ajudo a ver o que repetir na próxima data.'
  return e.oque
}

function moldura(titulo: string, paragrafos: string[], botao: string, link: string, token: string, dataNome: string) {
  const corpo = paragrafos.map(p => `<p style="margin:0 0 14px">${p}</p>`).join('')
  return `<div style="background:#f6f4fb;padding:28px 12px;font-family:Arial,Helvetica,sans-serif"><div style="max-width:540px;margin:0 auto;background:#ffffff;border:1px solid #e4dff0;border-radius:16px;padding:30px 26px;color:#17122a">
<div style="font-size:13px;font-weight:bold;letter-spacing:.12em;text-transform:uppercase;color:#6d28d9">${esc(datConfig.marca)} · ${esc(dataNome)}</div>
<h1 style="font-size:23px;line-height:1.25;color:#17122a;margin:12px 0 14px">${esc(titulo)}</h1>
<div style="font-size:16px;line-height:1.6;color:#3d3654;margin:0 0 8px">${corpo}</div>
<a href="${link}" style="display:inline-block;background:#6d28d9;color:#ffffff;text-decoration:none;font-weight:bold;font-size:17px;padding:15px 26px;border-radius:999px">${esc(botao)}</a>
<p style="font-size:16px;line-height:1.5;color:#3d3654;margin:26px 0 0">Até já,<br><b style="color:#17122a">Maia</b><br><span style="font-size:14px;color:#6e6885">da Carreira no Digital</span></p>
<p style="font-size:13px;color:#6e6885;margin-top:24px;line-height:1.5;border-top:1px solid #e4dff0;padding-top:14px">Ficou com dúvida? É só responder este e-mail ou escrever pra <a href="mailto:${SUPORTE}" style="color:#6d28d9">${SUPORTE}</a>.<br>
Tu recebes este aviso porque compraste a campanha de ${esc(dataNome)}. <a href="${linkSemLembretes(token)}" style="color:#6e6885">Não quero mais avisos</a></p>
</div></div>`
}

export function montaLembrete(tipo: TipoLembrete, a: any, data: DataComercial, etapa?: Etapa) {
  const nome = primeiroNome(a.nome), base = linkAcesso(a.token)
  if (tipo === 'etapa' && etapa) {
    const link = a.campanha ? base : `${base}#missao/${missaoDaEtapa(etapa)}`   // 14/12: com a campanha pronta, o link abre a campanha (o texto do dia já está lá)
    const quando = diaBonito(etapa.de) + (etapa.ate ? ` até ${diaBonito(etapa.ate)}` : '')
    return { link, assunto: `Amanhã: ${etapa.titulo.toLowerCase()} (${data.nome})`,
      html: moldura(`${nome ? nome + ', amanhã' : 'Amanhã'} é dia de: ${etapa.titulo.toLowerCase()}`, [
        `Aqui é a Maia. Pelo calendário da tua campanha, ${esc(quando)} é dia de <b>${esc(etapa.titulo.toLowerCase())}</b>.`,
        esc(oQueFazer(etapa)),
        a.campanha ? 'O texto já está pronto na tua campanha. Se alguma coisa mudou no estoque ou no prazo, toca em "Ajustar com a Maia" que eu reescrevo.' : 'Se alguma coisa mudou no teu estoque ou no prazo, me conta na missão que eu ajusto o texto contigo antes.',
      ], a.campanha ? 'Abrir minha campanha' : 'Abrir a missão', link, a.token, data.nome) }
  }
  if (tipo === 'nao_entrou') return { link: base, assunto: `Tua campanha de ${data.nome} está te esperando`,
    html: moldura(`${nome ? nome + ', a' : 'A'} tua campanha sai em minutos`, [
      'Aqui é a Maia. Vi que tu ainda não respondeste as 5 perguntas da tua campanha.',
      `São uns 3 minutos: o nome da loja, o ramo e a cidade, os produtos com preço, a entrega e o tom. Em seguida a campanha está pronta pra conferir e mandar. O calendário começa em ${esc(diaBonito(data.calendario[1]?.de || data.calendario[0].de))}.`,
    ], 'Responder as 5 perguntas', base, a.token, data.nome) }
  const m = MISSOES.find(p => !a.progresso?.[p.id]) || MISSOES[0]
  const link = `${base}#missao/${m.id}`
  return { link, assunto: `Tu paraste no passo ${m.numero}: ${m.titulo}`,
    html: moldura('A gente continua de onde parou', [
      `Aqui é a Maia. Tu paraste no passo ${m.numero}, "${esc(m.titulo)}". Eu guardei tudo o que tu já fizeste.`,
      `Neste passo: ${esc(m.resumo.charAt(0).toLowerCase() + m.resumo.slice(1))}`,
    ], `Continuar o passo ${m.numero}`, link, a.token, data.nome) }
}

// ---------- a decisão (sem banco: dá pra testar com um "agora" fixo) ----------
export type Contexto = { aluno: any; pedido: any | null; temMensagem: boolean; ultimaMensagem: number; eventos: any[]; agora: number }
export function decideLembrete(c: Contexto): { tipo: TipoLembrete; chave: string; etapa?: Etapa } | { nada: string } {
  const { aluno: a, pedido: p, agora } = c
  const perfil = a.perfil || {}, prog = a.progresso || {}
  const data = dataPorId(a.data_id)
  if (!data) return { nada: 'data não encontrada' }
  if (perfil.sem_lembretes === true) return { nada: 'pediu pra não receber' }
  if (!p || p.status !== 'pago') return { nada: 'pedido não está pago' }
  if (p.origem?.teste) return { nada: 'pedido de teste' }
  if (!a.email) return { nada: 'sem e-mail' }
  const ultimoDia = data.calendario.reduce((m, e) => (e.ate || e.de) > m ? (e.ate || e.de) : m, '')
  const hoje = diaBrasilia(new Date(agora)), amanha = somaDia(hoje, 1)
  if (hoje > somaDia(ultimoDia, regrasLembrete.diasDepoisDoFim)) return { nada: 'campanha acabou' }

  const lemb = c.eventos.filter(e => e.tipo === 'lembrete' && e.detalhe?.chave)
  if (lemb.some(e => e.detalhe.enviado && diaBrasilia(new Date(ms(e.criado_em))) === hoje)) return { nada: 'já recebeu um e-mail hoje' }
  if (lemb.some(e => !e.detalhe.enviado && agora - ms(e.criado_em) < regrasLembrete.reTentarDepois)) return { nada: 'falhou há pouco, tenta mais tarde' }
  const jaFoi = (chave: string) => lemb.some(e => e.detalhe.chave === chave && e.detalhe.enviado) || lemb.filter(e => e.detalhe.chave === chave).length >= regrasLembrete.tentativas

  // véspera de etapa (a de "montar" não: quem comprou já está montando)
  const etapa = data.calendario.find(e => e.de === amanha && !/montar|perguntas/i.test(e.titulo))
  if (etapa && !jaFoi('etapa:' + etapa.de)) return { tipo: 'etapa', chave: 'etapa:' + etapa.de, etapa }

  const compra = ms(p.pago_em) || ms(a.criado_em)
  const ativo = c.temMensagem || !!a.campanha
  if (!jaFoi('nao_entrou') && !ativo && agora - compra >= D) return { tipo: 'nao_entrou', chave: 'nao_entrou' }
  const concluiu = MISSOES.every(m => prog[m.id])
  const datasProg = Object.values(prog).map((v: any) => ms(v?.concluida_em))
  const ultimaAtividade = Math.max(c.ultimaMensagem, ms(perfil.atualizado_em), ...datasProg, 0)
  const passo = MISSOES.find(m => !prog[m.id])
  const chaveParou = 'parou:' + (passo?.id || '')
  if (!a.campanha && passo && !jaFoi(chaveParou) && ativo && !concluiu && ultimaAtividade && agora - ultimaAtividade >= 2 * D && hoje <= ultimoDia) return { tipo: 'parou_no_passo', chave: chaveParou }
  return { nada: 'nenhum lembrete agora' }
}

// ---------- a rodada (chamada pelo cron) ----------
export async function rodaLembretes(op: { agora?: Date; enviar?: Envio; ate?: number } = {}) {
  const agoraD = op.agora || new Date(), agora = agoraD.getTime()
  const enviar: Envio = op.enviar || enviaEmail
  const ate = op.ate || Date.now() + 25e3
  const hora = horaBrasilia(agoraD)
  if (hora < regrasLembrete.horaIni || hora >= regrasLembrete.horaFim) return { ok: true, fora_do_horario: true, hora, enviados: [] as string[] }

  const desde = new Date(agora - 120 * D).toISOString()   // uma campanha de data dura no máximo uns 3 meses da compra ao resultado
  const alunos = await db.busca('alunos', {}, { desde, ordem: 'criado_em.desc', limite: 1000, campos: 'id,criado_em,token,email,nome,pedido_id,data_id,perfil,progresso' })
  const pedidos = await db.busca('pedidos', { status: 'pago' }, { desde, limite: 1000, campos: 'id,status,pago_em,origem' })
  const porPedido = new Map(pedidos.map((p: any) => [p.id, p]))
  const evs = await db.busca('eventos', { tipo: 'lembrete' }, { desde, ordem: 'criado_em.desc', limite: 1000 })
  const eventosCompletos = evs.length < 1000   // passou de 1000: busca os de cada aluno separado (o banco não avisa que cortou)

  const enviados: string[] = [], erros: string[] = []
  for (const a of alunos) {
    if (enviados.length >= regrasLembrete.maxPorRodada || Date.now() > ate) break
    try {
      if (a.perfil?.sem_lembretes === true || !a.email) continue
      const pedido = porPedido.get(a.pedido_id) || null
      if (!pedido || pedido.origem?.teste) continue
      const eventos = eventosCompletos ? evs.filter((e: any) => e.aluno_id === a.id) : await db.busca('eventos', { aluno_id: a.id, tipo: 'lembrete' })
      const pre = decideLembrete({ aluno: a, pedido, temMensagem: true, ultimaMensagem: agora, eventos, agora })
      // sem etapa amanhã e sem nada pendente: nem vai ao banco olhar as mensagens
      if ('nada' in pre && !/nenhum/.test(pre.nada)) continue
      const ult = await db.um('mensagens', { aluno_id: a.id }, { ordem: 'criado_em.desc', campos: 'criado_em' })
      const d = decideLembrete({ aluno: a, pedido, temMensagem: !!ult, ultimaMensagem: ult ? ms(ult.criado_em) : 0, eventos, agora })
      if ('nada' in d) continue
      const data = dataPorId(a.data_id)!
      const l = montaLembrete(d.tipo, a, data, d.etapa)
      const r = await enviar(a.email, l.assunto, l.html, { nomeDe: NOME_DE, headers: { 'List-Unsubscribe': `<${linkSemLembretes(a.token)}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } })
        .catch((e: any) => ({ enviado: false, motivo: String(e?.message || e).slice(0, 200) }))
      await db.insere('eventos', { aluno_id: a.id, pedido_id: a.pedido_id || null, tipo: 'lembrete', criado_em: agoraD.toISOString(),
        detalhe: { tipo: d.tipo, chave: d.chave, enviado: !!r.enviado, motivo: r.enviado ? null : (r.motivo || 'falhou'), id: (r as any).id || null } })
        .catch((e: any) => console.error('dat/lembrete evento', String(e).slice(0, 200)))
      if (r.enviado) enviados.push(`${d.chave}:${a.id}`); else erros.push(`${d.chave}:${a.id}: ${r.motivo || 'falhou'}`)
    } catch (e: any) {
      erros.push(`${a.id}: ${String(e?.message || e).slice(0, 160)}`)
    }
  }
  return { ok: true, hora, alunos: alunos.length, enviados, erros }
}
