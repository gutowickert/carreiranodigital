// Datas que vendem: o que acontece quando um pedido é pago. Chamado pelo aviso do Asaas (/api/datas/pagamento e o repasse do
// /api/recado/pagamento), pelo status (página de obrigado) e pela varredura do cron (/varre): quem chegar primeiro marca; os outros
// veem que já está pago e só devolvem o link de acesso.
// Passos: marca pago (só se ainda estava esperando, é a trava contra fazer duas vezes) → cria a área da data com token longo
// (uma área por data comprada; o mesmo e-mail comprando a mesma data de novo reaproveita; comprando outra data, o perfil do negócio
// vem junto) → e-mail de acesso → Purchase pra Meta (event_id = código) → aviso no celular do Guto → financeiro (só com DAT_FINANCEIRO=1).
// Pedido de teste (origem.teste) não manda Meta, não avisa e não lança no financeiro.
import { randomBytes } from 'crypto'
import { datDb as db } from './db'
import { datConfig, dataPorId, linkAcesso, reais } from './config'
import { enviaEmail, emailAcesso } from './email'
import { enviaMeta } from './capi'
import { lancaVendaDat, financeiroLigado } from './financeiro'

export const novoToken = () => randomBytes(24).toString('base64url')   // 32 caracteres
type Info = { forma?: string | null; taxa?: number | null; fonte: 'aviso' | 'status' | 'varre' | 'teste' }
export type Resultado = { ok: boolean; status: string; acesso_url?: string; ja?: boolean; erro?: string }

async function linkDoPedido(p: any): Promise<string | undefined> {
  if (!p.aluno_id) return undefined
  const a = await db.um('alunos', { id: p.aluno_id })
  return a ? linkAcesso(a.token) : undefined
}

export async function marcaPago(codigo: string, info: Info): Promise<Resultado> {
  const p = await db.um('pedidos', { codigo })
  if (!p) return { ok: false, status: 'nao_encontrado', erro: 'pedido não encontrado' }
  if (p.status !== 'aguardando_pagamento') return { ok: true, status: p.status, ja: true, acesso_url: await linkDoPedido(p) }

  const agora = new Date().toISOString()
  const marcados = await db.atualiza('pedidos', { id: p.id, status: 'aguardando_pagamento' }, { status: 'pago', pago_em: agora, forma_pagamento: info.forma || null, taxa_gateway: info.taxa ?? null })
  if (!marcados.length) { const de = await db.um('pedidos', { id: p.id }); return { ok: true, status: de?.status || 'pago', ja: true, acesso_url: de ? await linkDoPedido(de) : undefined } }
  await db.evento('pago', { pedido_id: p.id }, { forma: info.forma || null, fonte: info.fonte, data: p.data_id })

  const ct = p.contato || {}, teste = !!p.origem?.teste
  const email = String(ct.email || '').toLowerCase()
  const dataNome = p.data_nome || dataPorId(p.data_id)?.nome || 'a data'
  // a mesma data comprada de novo pelo mesmo e-mail: reaproveita a área (o progresso não se divide em dois)
  let aluno: any = email ? await db.um('alunos', { email, data_id: p.data_id }) : null
  if (!aluno) {
    // outra data do mesmo e-mail: o perfil do negócio vem junto (a Maia já conhece o negócio)
    const antigo = email ? await db.um('alunos', { email }, { ordem: 'criado_em.desc' }) : null
    const perfil = antigo?.perfil ? { ...antigo.perfil } : {}
    delete (perfil as any).sem_lembretes
    aluno = await db.insere('alunos', { token: novoToken(), email, nome: ct.nome || '', whatsapp: ct.whatsapp || '', pedido_id: p.id, data_id: p.data_id, data_nome: dataNome,
      perfil, progresso: {}, entregas: {}, resultado: {}, mensagens_usadas: 0 })
  }
  await db.atualiza('pedidos', { id: p.id }, { aluno_id: aluno.id })
  const acesso_url = linkAcesso(aluno.token)
  await db.evento('aluno', { pedido_id: p.id, aluno_id: aluno.id }, { data: p.data_id })

  // efeitos fora do banco: cada um falha sozinho, sem travar os outros (fica no histórico do pedido)
  const tarefas: Promise<any>[] = []
  if (email) tarefas.push(enviaEmail(email, `Tua campanha de ${dataNome} está liberada`, emailAcesso(ct.nome, dataNome, acesso_url)).then(r => db.evento('email_acesso', { pedido_id: p.id }, r)))
  if (!teste && +p.preco > 0) {
    tarefas.push(enviaMeta('Purchase', { id: p.id, codigo: p.codigo, data_id: p.data_id, tipo: p.tipo, preco: +p.preco, contato: ct, origem: p.origem }))
    tarefas.push((async () => {
      // reaproveita o aviso do Recado (ntfy + WhatsApp do Guto + e-mail), que já está configurado na Vercel
      const { avisaDono } = await import('@/lib/recado/avisa-dono')
      await avisaDono(`VENDA ${datConfig.marca}${p.tipo === 'upsell' ? ' (upsell)' : ''}`, `${reais(+p.preco)} · ${dataNome}${p.tipo === 'upsell' ? ' (upsell do pedido ' + (p.origem?.pai || '') + ')' : ''}${info.forma ? ' (' + info.forma + ')' : ''}\n${ct.nome || ''} · ${ct.email || ''}\nCampanha: ${p.origem?.utm_campaign || '(direto/orgânico)'}\nPedido ${p.codigo}`, 'moneybag')
    })().catch(e => db.evento('aviso_erro', { pedido_id: p.id }, { erro: String(e?.message || e).slice(0, 200) })))
    if (financeiroLigado()) tarefas.push(lancaVendaDat({ codigo: p.codigo, data_id: p.data_id, data_nome: dataNome + (p.tipo === 'upsell' ? ' (upsell do Natal)' : ''), preco: +p.preco }, info.forma || null, info.taxa ?? null)
      .then(f => (f.ok ? null : db.evento('financeiro_erro', { pedido_id: p.id }, f)))
      .catch(e => db.evento('financeiro_erro', { pedido_id: p.id }, { erro: String(e?.message || e).slice(0, 200) })))
  }
  await Promise.allSettled(tarefas)
  return { ok: true, status: 'pago', acesso_url }
}

// o aviso do Asaas, venha pela rota própria (/api/datas/pagamento) ou pelo repasse do /api/recado/pagamento (prefixo DAT-)
export async function trataAviso(corpo: any): Promise<void> {
  const { lerAviso } = await import('./gateway')
  const a = lerAviso(corpo)
  let p: any = a.codigo.startsWith(datConfig.prefixo) ? await db.um('pedidos', { codigo: a.codigo }) : null
  // reserva: pagamento pelo link do cartão sem o código (acha pelo id do link ou da cobrança Pix guardados no pedido)
  if (!p && a.link) p = await db.um('pedidos', { cartao_id: a.link })
  if (!p && a.id) p = await db.um('pedidos', { gateway_id: a.id })
  if (!p) return
  await db.evento('aviso_pagamento', { pedido_id: p.id }, { pago: a.pago, forma: a.forma })
  if (a.pago && p.status === 'aguardando_pagamento') await marcaPago(p.codigo, { forma: a.forma, taxa: a.taxa, fonte: 'aviso' })
}
