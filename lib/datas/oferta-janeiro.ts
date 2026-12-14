// Datas que vendem (13/12, Guto): o e-mail da liquidação de janeiro a R$ 90 (preço cheio) pra quem comprou o Natal e NÃO levou o upsell
// de R$ 60 (tocou em "Não, só o Natal", ou viu o bloco e não comprou). Vai no dia datConfig.upsell.emailDia (23/12, quando janeiro abre à
// venda), das 9h às 20h de Brasília, uma vez por pedido do Natal; se falhar, tenta de novo nos 2 dias seguintes. O R$ 60 não volta: o link
// leva pra página normal, com o preço normal. Fica em dat_eventos (tipo 'oferta_janeiro', no pedido do Natal).
// Não vai pra: pedido de teste, quem já tem a área de janeiro, quem pediu pra não receber avisos (perfil.sem_lembretes na área do Natal).
import { datDb as db } from './db'
import { datConfig, dataPorId } from './config'
import { enviaEmail, moldura, esc } from './email'
import { horaBrasilia, diaBrasilia } from './lembretes'

const U = datConfig.upsell
const somaDia = (dia: string, n: number) => { const t = new Date(dia + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10) }
export const linkJaneiro = () => `${datConfig.urlSite}/datas?data=${encodeURIComponent(U.para)}&utm_source=email&utm_campaign=upsell-recusado`

export function emailJaneiro(nome: string) {
  const d = dataPorId(U.para)!
  const primeiro = String(nome || '').trim().split(/\s+/)[0] || ''
  return moldura(`${primeiro ? esc(primeiro) + ', e' : 'E'} depois do Natal?`,
    `Aqui é a Maia. Tua campanha de Natal já está rodando. Depois do dia 25 vem o mês mais fraco do comércio, e o que sobrou do Natal vira dinheiro parado.<br><br>
A campanha da <b>${esc(d.nome)}</b> abriu hoje: a oferta pra girar o que sobrou sem queimar a margem, as mensagens pra tua lista, os posts com a arte e o calendário, ${esc(d.quando)}. Eu já conheço o teu negócio, então ela sai mais rápido.<br><br>
R$ ${datConfig.preco}, no Pix ou em até 12x no cartão.`,
    'Ver a campanha de janeiro', linkJaneiro())
}

type Envio = (para: string, assunto: string, html: string, extra: { nomeDe?: string }) => Promise<{ enviado: boolean; id?: string; motivo?: string }>
export async function rodaOfertaJaneiro(op: { agora?: Date; enviar?: Envio; ate?: number } = {}) {
  const agoraD = op.agora || new Date(), hoje = diaBrasilia(agoraD), hora = horaBrasilia(agoraD)
  if (hoje < U.emailDia || hoje > somaDia(U.emailDia, 2)) return { ok: true, fora_do_dia: true }
  if (hora < 9 || hora >= 20) return { ok: true, fora_do_horario: true, hora }
  const enviar: Envio = op.enviar || enviaEmail, ate = op.ate || Date.now() + 20e3
  const ofertas = await db.busca('eventos', { tipo: 'upsell' }, { limite: 1000, ordem: 'criado_em.desc' })
  const porPai = new Map<string, Set<string>>()
  for (const e of ofertas) { if (!e.pedido_id) continue; if (!porPai.has(e.pedido_id)) porPai.set(e.pedido_id, new Set()); porPai.get(e.pedido_id)!.add(e.detalhe?.acao) }
  const feitos = await db.busca('eventos', { tipo: 'oferta_janeiro' }, { limite: 1000 })
  const enviados: string[] = [], erros: string[] = []
  for (const [paiId, acoes] of porPai) {
    if (Date.now() > ate || enviados.length >= 40) break
    if (!(acoes.has('recusou') || acoes.has('viu'))) continue
    const meus = feitos.filter((e: any) => e.pedido_id === paiId)
    if (meus.some((e: any) => e.detalhe?.enviado) || meus.length >= 3) continue
    try {
      const pai = await db.um('pedidos', { id: paiId })
      if (!pai || pai.status !== 'pago' || pai.origem?.teste) continue
      const filho = await db.um('pedidos', { pedido_pai: pai.id, tipo: 'upsell', status: 'pago' })
      if (filho) continue
      const email = String(pai.contato?.email || '').toLowerCase()
      if (!email || await db.um('alunos', { email, data_id: U.para })) continue
      const natal = pai.aluno_id ? await db.um('alunos', { id: pai.aluno_id }) : null
      if (natal?.perfil?.sem_lembretes === true) continue
      const r = await enviar(email, `A campanha de janeiro abriu hoje`, emailJaneiro(pai.contato?.nome || ''), { nomeDe: 'Maia, da Carreira no Digital' })
        .catch((e: any) => ({ enviado: false, motivo: String(e?.message || e).slice(0, 200) }))
      await db.evento('oferta_janeiro', { pedido_id: pai.id }, { enviado: !!r.enviado, motivo: r.enviado ? null : r.motivo || 'falhou', recusou: acoes.has('recusou') })
      if (r.enviado) enviados.push(pai.codigo); else erros.push(`${pai.codigo}: ${r.motivo}`)
    } catch (e: any) { erros.push(`${paiId}: ${String(e?.message || e).slice(0, 160)}`) }
  }
  return { ok: true, enviados, erros }
}
