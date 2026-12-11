// Maia: o PEDIDO DIÁRIO DOS BOLÕES (30/11, Guto pra Lotérica do Zart; vale pra qualquer negócio de bolão).
// Até aqui a Maia só esperava a equipe mandar a lista do dia (boloes.ts). Agora ela pede:
//   - nos dias que o negócio abre (meta.atendimento.dias; sem isso, de segunda a sábado), às 7h45 no fuso do negócio, uma mensagem
//     curta pra EQUIPE (equipe_whatsapp; sem equipe, pro dono): "me manda a lista ou as fotos dos bolões de hoje";
//   - a lista já chegou antes (evento boloes_do_dia de hoje): não manda;
//   - às 10h, se a lista do dia ainda não chegou, lembra UMA vez;
//   - uma vez por dia (evento 'boloes_pedido' com a data).
// Por onde sai: o número da Maia (canal 'dono'), cada pessoa na conversa dela. Dentro da janela de 24 h vai o texto; fora dela,
// a mensagem fica na fila e sai o modelo aprovado maia_novidades (canal.ts). Não depende do atendimento dos clientes estar ligado
// (meta.wa.atende): é conversa com a equipe, igual aos stories e às pendências. O texto só promete o que está ligado
// (atender os clientes, montar o story).
// Liga por negócio: meta.manha.bolao = true (desligado por padrão). A rotina chama de hora em hora (aos 5 min) e o agendador
// extra das :45 (db/maia-manha-cron.sql) acerta as 7h45; sem ele o pedido sai às 8h05.
import { maiaDb as db } from './db'
import { horaLocal, fusoDo, diasQueAbre } from './horario'
import { vendeBolao } from './boloes'
import { foneDono } from './canal'
import { atendimentoLigado } from './wa-negocio'

export const pedidoBolaoLigado = (neg: any) => neg?.meta?.manha?.bolao === true && vendeBolao(neg) && !['cancelado', 'pausado'].includes(neg?.status) && neg?.plano !== 'gestao'
export const HORA_PEDIDO = 7.75, HORA_LEMBRETE = 10, FIM_PEDIDO = 12, FIM_LEMBRETE = 13

// quem recebe: a equipe do negócio; sem equipe cadastrada, o dono
export function destinosDoPedido(neg: any): string[] {
  const eq = (Array.isArray(neg?.equipe_whatsapp) ? neg.equipe_whatsapp : []).map((t: any) => foneDono(String(t || ''))).filter((t: string) => t.length >= 10)
  const lista = eq.length ? eq : [neg?.dono_whatsapp ? foneDono(neg.dono_whatsapp) : ''].filter(Boolean)
  return [...new Set<string>(lista)]
}

function paraQue(neg: any) {
  const atende = atendimentoLigado(neg), story = neg?.meta?.stories?.ligado === true
  return atende && story ? 'Com ela eu já atendo os clientes e monto o story do bolão do dia.'
    : story ? 'Com ela eu monto o story do bolão do dia.'
    : atende ? 'Com ela eu já atendo os clientes com os bolões certos.'
    : 'Com ela eu fico com os bolões de hoje anotados.'
}
export const textoPedido = (neg: any) => `Bom dia! Me manda aqui a lista ou as fotos dos bolões de hoje? ${paraQue(neg)}`
export const textoLembrete = (neg: any) => `Ó, ainda não chegou a lista dos bolões de hoje. Manda aqui quando der (texto ou foto). ${paraQue(neg).replace(/^Com ela/, 'Assim que chegar,').replace('eu já ', 'eu ')}`

// 10/12 (Guto, Lotérica Resolve): "todo dia de manhã temos que pedir os bolões do dia e perguntar se os bolões da Mega da
// Virada seguem atualizados". Com meta.manha.virada_confere = true e uma lista da Virada valendo, o pedido da manhã ganha UMA
// pergunta curta sobre ela (quantos bolões e a faixa de preço). Sem a chave, o texto fica igual (a outra lotérica não muda).
const reaisCurto = (v: number) => 'R$ ' + v.toFixed(2).replace('.', ',')
export async function perguntaVirada(neg: any): Promise<string> {
  if (neg?.meta?.manha?.virada_confere !== true) return ''
  const { boloesVirada } = await import('./boloes')
  const ativos = (await boloesVirada(neg).catch(() => [] as any[])).filter((b: any) => !b.esgotado)
  if (!ativos.length) return ''
  const precos = ativos.map((b: any) => Number(b.preco_cota)).filter((v: number) => Number.isFinite(v) && v > 0).sort((a: number, b: number) => a - b)
  const faixa = precos.length > 1 ? ` (de ${reaisCurto(precos[0])} a ${reaisCurto(precos[precos.length - 1])})` : precos.length ? ` (${reaisCurto(precos[0])})` : ''
  const n = ativos.length
  return `\n\nE a Mega da Virada: sigo oferecendo ${n === 1 ? 'o bolão' : `os ${n} bolões`}${faixa}. Se algum esgotou ou mudou, me avisa por aqui.`
}

async function pedidoDoDia(negocio_id: string, data: string) {
  return (await db.lista('eventos', { negocio_id, tipo: 'boloes_pedido' }, { ordem: 'criado_em', desc: true, limite: 10 })).find((e: any) => e.detalhe?.data === data) || null
}
async function listaChegou(negocio_id: string, data: string) {
  return (await db.lista('eventos', { negocio_id, tipo: 'boloes_do_dia' }, { ordem: 'criado_em', desc: true, limite: 10 })).some((e: any) => e.detalhe?.data === data)
}

async function manda(neg: any, texto: string) {
  const { conversa, conversaDoDono, mandaTexto, foneDono } = await import('./canal')
  const out: any[] = []
  for (const tel of destinosDoPedido(neg)) {
    try {
      const cv = neg.dono_whatsapp && foneDono(neg.dono_whatsapp) === tel ? await conversaDoDono(neg) : await conversa(neg.id, 'dono', tel)
      const r = await mandaTexto(cv, texto)
      out.push({ tel: tel.slice(-4), ok: r.ok, na_fila: !!r.na_fila })
    } catch (e: any) { out.push({ tel: tel.slice(-4), ok: false, erro: String(e?.message || e).slice(0, 120) }) }
  }
  return out
}

// o que fazer agora com UM negócio (a rotina e o teste chamam). forcar: manda o pedido agora, mesmo fora do horário
export async function pedidoBoloes(neg: any, relogio = new Date(), opc: { forcar?: boolean } = {}) {
  if (!opc.forcar && !pedidoBolaoLigado(neg)) return null
  const h = horaLocal(relogio, fusoDo(neg)), x = h.hora + h.minuto / 60
  // 11/12 (Resolve): bolão do dia só a partir de meta.boloes_do_dia_desde; antes disso não pede a lista
  const desde = String(neg?.meta?.boloes_do_dia_desde || '')
  if (!opc.forcar && /^\d{4}-\d{2}-\d{2}$/.test(desde) && h.data < desde) return null
  const dias = diasQueAbre(neg) || [1, 2, 3, 4, 5, 6]
  if (!opc.forcar && !dias.includes(h.diaSemana)) return null
  const ev = await pedidoDoDia(neg.id, h.data)
  const chegou = await listaChegou(neg.id, h.data)
  if (!ev) {
    if (chegou && !opc.forcar) return null   // a lista chegou antes das 7h45: não pede
    if (!opc.forcar && (x < HORA_PEDIDO || x >= FIM_PEDIDO)) return null
    const envios = await manda(neg, textoPedido(neg) + await perguntaVirada(neg))
    // passou das 10h (a rotina atrasou): o pedido vale como o lembrete também, pra não mandar duas mensagens seguidas
    await db.evento('boloes_pedido', neg.id, { data: h.data, pedido_em: relogio.toISOString(), envios, ...(x >= HORA_LEMBRETE ? { lembrete_em: relogio.toISOString(), lembrete: 'junto' } : {}) })
    return { pediu: true, envios }
  }
  if (ev.detalhe?.lembrete_em || chegou) return null
  if (x < HORA_LEMBRETE || x >= FIM_LEMBRETE) return null
  const envios = await manda(neg, textoLembrete(neg))
  await db.atualiza('eventos', { id: ev.id }, { detalhe: { ...ev.detalhe, lembrete_em: relogio.toISOString(), envios_lembrete: envios } })
  return { lembrou: true, envios }
}

export async function rotinaPedidoBoloes(relogio = new Date()) {
  const { ehDemo } = await import('./demo-amostra')
  const feitos: any[] = []
  for (const neg of (await db.lista('negocios')).filter((n: any) => pedidoBolaoLigado(n) && !ehDemo(n))) {
    try { const r = await pedidoBoloes(neg, relogio); if (r) feitos.push({ negocio: neg.id, ...r }) }
    catch (e: any) { feitos.push({ negocio: neg.id, erro: String(e?.message || e).slice(0, 200) }) }
  }
  return feitos
}

// a lista chegou: o pedido dos bolões que ainda esperava na fila daquela conversa (fora da janela de 24 h) não sai mais
export async function descartaPedidoNaFila(neg: any, conversa_id: string) {
  const fila = (await db.lista('eventos', { negocio_id: neg.id, tipo: 'fila_dono' })).filter((e: any) => !e.detalhe?.enviado && e.detalhe?.conversa_id === conversa_id && /bolões de hoje/.test(String(e.detalhe?.texto || '')) && /^(Bom dia|Ó, ainda não chegou)/.test(String(e.detalhe?.texto || '')))
  for (const e of fila) await db.atualiza('eventos', { id: e.id }, { detalhe: { ...e.detalhe, enviado: true, descartado: 'a lista dos bolões chegou' } })
  return fila.length
}
