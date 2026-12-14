// Raio-X do Negócio: o que acontece quando um pedido é pago. Chamado pelo aviso do Asaas (repasse "RX-" do /api/recado/pagamento ou /api/raiox/pagamento),
// pelo status (página de obrigado) e pela varredura do cron (/api/raiox/varre): quem chegar primeiro marca; os outros veem que já está pago.
// Passos: marca pago com o token do relatório (só se ainda estava esperando: é a trava contra fazer duas vezes) → dispara a geração (/api/raiox/gerar)
// → Purchase pra Meta (event_id = código) → aviso no celular do Guto → financeiro (só com RX_FINANCEIRO=1).
// O e-mail com o link vai quando o relatório fica pronto (lib/raiox-loja/gerar.ts). Pedido de teste (origem.teste) não manda Meta, não avisa e não lança.
import { randomBytes } from 'crypto'
import { rxDb as db } from './db'
import { rxConfig as cfg, reais } from './config'
import { enviaMeta } from './capi'
import { lancaVendaRx, financeiroLigado } from './financeiro'

export const novoToken = () => randomBytes(24).toString('base64url')   // 32 caracteres
type Info = { forma?: string | null; taxa?: number | null; fonte: 'aviso' | 'status' | 'varre' | 'teste' }
export type Resultado = { ok: boolean; status: string; ja?: boolean; erro?: string }

// chama a rota de geração (maxDuration alto), que responde na hora e gera depois da resposta. Nunca derruba quem chamou.
export async function disparaGeracao(codigo: string | null, motivo: string) {
  const segredo = (process.env.CRON_SECRET || '').trim()
  try {
    const r = await fetch(`${cfg.urlSite}/api/raiox/gerar`, { method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(8000),
      headers: { 'Content-Type': 'application/json', ...(segredo ? { Authorization: 'Bearer ' + segredo } : {}) }, body: JSON.stringify({ c: codigo, motivo }) })
    return { ok: r.ok, status: r.status }
  } catch (e: any) {
    console.error('rx/dispara', codigo, String(e?.message || e).slice(0, 200))
    return { ok: false, erro: String(e?.message || e).slice(0, 200) }
  }
}

export async function marcaPago(codigo: string, info: Info): Promise<Resultado> {
  const p = await db.um('pedidos', { codigo })
  if (!p) return { ok: false, status: 'nao_encontrado', erro: 'pedido não encontrado' }
  if (p.status !== 'aguardando_pagamento') return { ok: true, status: p.status, ja: true }

  const agora = new Date().toISOString()
  const marcados = await db.atualiza('pedidos', { id: p.id, status: 'aguardando_pagamento' },
    { status: 'pago', pago_em: agora, forma_pagamento: info.forma || null, taxa_gateway: info.taxa ?? null, token: novoToken(), progresso: 'Pagamento confirmado. Já vou começar.', progresso_em: agora })
  if (!marcados.length) { const de = await db.um('pedidos', { id: p.id }); return { ok: true, status: de?.status || 'pago', ja: true } }
  await db.evento('pago', p.id, { forma: info.forma || null, fonte: info.fonte })

  const ct = p.contato || {}, teste = !!p.origem?.teste
  // efeitos fora do banco: cada um falha sozinho, sem travar os outros (fica no histórico do pedido)
  const tarefas: Promise<any>[] = [disparaGeracao(p.codigo, 'pago').then(r => db.evento('gerar_disparo', p.id, r))]
  if (!teste && +p.preco > 0) {
    tarefas.push(enviaMeta('Purchase', { id: p.id, codigo: p.codigo, preco: +p.preco, contato: ct, origem: p.origem }))
    if (!p.origem?.dono) tarefas.push((async () => {
      const { avisaDono } = await import('@/lib/recado/avisa-dono')
      const e = p.entrada || {}
      await avisaDono('VENDA Raio-X do Negócio', `${reais(+p.preco)}${info.forma ? ' (' + info.forma + ')' : ''}\n${e.negocio || ''} · ${e.ramo || ''} · ${e.cidade || ''}\n${ct.nome || ''} · ${ct.email || ''}\nCampanha: ${p.origem?.utm_campaign || '(direto/orgânico)'}\nPedido ${p.codigo}`, 'moneybag')
    })().catch(e => db.evento('aviso_erro', p.id, { erro: String(e?.message || e).slice(0, 200) })))
    if (financeiroLigado()) tarefas.push(lancaVendaRx({ codigo: p.codigo, preco: +p.preco }, info.forma || null, info.taxa ?? null)
      .then(f => (f.ok ? null : db.evento('financeiro_erro', p.id, f)))
      .catch(e => db.evento('financeiro_erro', p.id, { erro: String(e?.message || e).slice(0, 200) })))
  }
  await Promise.allSettled(tarefas)
  return { ok: true, status: 'pago' }
}

// o aviso do Asaas chegou (pelo repasse do /api/recado/pagamento ou pela rota própria). Devolve true se o aviso era de um pedido do Raio-X.
export async function trataAviso(a: { codigo: string; link?: string | null; id?: string | null; pago: boolean; forma?: string | null; taxa?: number | null }): Promise<boolean> {
  let p: any = String(a.codigo || '').startsWith(cfg.prefixo) ? await db.um('pedidos', { codigo: a.codigo }) : null
  // reserva: pagamento pelo link do cartão sem o código (acha pelo id do link ou da cobrança Pix guardados no pedido)
  if (!p && a.link) p = await db.um('pedidos', { cartao_id: a.link })
  if (!p && a.id) p = await db.um('pedidos', { gateway_id: a.id })
  if (!p) return false
  await db.evento('aviso_pagamento', p.id, { pago: a.pago, forma: a.forma || null })
  if (a.pago && p.status === 'aguardando_pagamento') await marcaPago(p.codigo, { forma: a.forma, taxa: a.taxa, fonte: 'aviso' })
  return true
}
