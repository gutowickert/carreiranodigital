// Mais estrelas no Google: o aviso de pagamento do Asaas (mesmo formato do Recado e do Clientes de Volta).
// Usado pela rota própria (/api/estrelas/pagamento) e pelo repasse no aviso do Recado (/api/recado/pagamento), quando o código começa com "EST-".
// Quem chama já conferiu o segredo do aviso. Nunca joga erro pra cima: aviso que falha fica no log e a varredura (/varre) confere depois.
import { estDb as db } from './db'
import { estConfig } from './config'
import { lerAviso } from './gateway'
import { marcaPago } from './pago'

export async function avisoEstrelas(corpo: any): Promise<{ ok: boolean; achou: boolean }> {
  try {
    const a = lerAviso(corpo)
    let p: any = a.codigo.startsWith(estConfig.prefixo) ? await db.um('pedidos', { codigo: a.codigo }) : null
    // reserva: pagamento pelo link do cartão sem o código (acha pelo id do link ou da cobrança Pix guardados no pedido)
    if (!p && a.link) p = await db.um('pedidos', { cartao_id: a.link })
    if (!p && a.id) p = await db.um('pedidos', { gateway_id: a.id })
    if (!p) return { ok: true, achou: false }
    await db.evento('aviso_pagamento', { pedido_id: p.id }, { pago: a.pago, forma: a.forma })
    if (a.pago && p.status === 'aguardando_pagamento') await marcaPago(p.codigo, { forma: a.forma, taxa: a.taxa, fonte: 'aviso' })
    return { ok: true, achou: true }
  } catch (e: any) {
    console.error('est/aviso', String(e?.message || e).slice(0, 300))
    return { ok: false, achou: false }
  }
}
