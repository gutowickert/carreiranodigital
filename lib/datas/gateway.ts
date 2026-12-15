// Datas que vendem: cobrança no Asaas da escola (o mesmo do Recado) e conferência do pagamento.
// Pix: cobrança direta (precisa CPF) com o QR Code na nossa página (obrigado.html). Cartão: link de pagamento do Asaas em até 12x.
// O pagamento é conferido de três jeitos, pra o produto funcionar mesmo sem o aviso (webhook) registrado:
// o aviso do Asaas (/api/datas/pagamento (e o repasse do /api/recado/pagamento pelo prefixo DAT-)), a página de obrigado perguntando o status e a varredura do cron (/varre).
// Variáveis: ASAAS_API_KEY (a mesma do Recado), DAT_ASAAS_VOLTA=1 ou CDV_ASAAS_VOLTA=1 (volta automática do cartão pro obrigado, só com o site cadastrado no Asaas).
import { cpfValido, pixDaCobranca, type Pix } from '@/lib/recado/gateway'
import { datConfig, linkObrigado } from './config'
import { modoLocal } from './db'

export { cpfValido }
export type Cobranca = { pix_id: string | null; pix: Pix | null; cartao_id: string | null; cartao_url: string | null }
// cliente: id do cliente no Asaas já conhecido (upsell: o mesmo cliente do pedido do Natal, sem pedir o CPF de novo)
type Dados = { codigo: string; preco: number; descricao: string; nome: string; email: string; whatsapp: string; cpf?: string; cliente?: string | null }

// sem a chave do Asaas no modo de teste local: cobrança de mentira, pra dar pra testar a tela sem dinheiro de verdade
export const simulado = () => modoLocal() && !process.env.ASAAS_API_KEY

const amanha = () => new Date(Date.now() - 3 * 3600e3 + 86400e3).toISOString().slice(0, 10)   // amanhã, no dia de Brasília
async function asaas(caminho: string, opts: RequestInit = {}) {
  const r = await fetch('https://api.asaas.com/v3' + caminho, { ...opts, cache: 'no-store', signal: AbortSignal.timeout(12000),
    headers: { access_token: process.env.ASAAS_API_KEY as string, 'Content-Type': 'application/json', 'User-Agent': 'datas-que-vendem' } })
  const j: any = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error('Asaas ' + caminho.split('?')[0] + ' ' + r.status + ': ' + JSON.stringify(j.errors || j).slice(0, 300))
  return j
}

async function criaPix(d: Dados): Promise<{ id: string; pix: Pix | null }> {
  const cpf = String(d.cpf || '').replace(/\D/g, '')
  // o mesmo CPF volta (comprou outra data antes): reaproveita o cliente em vez de criar outro igual
  let cliente = (d.cliente || undefined) as string | undefined
  if (!cliente) { const achou = await asaas(`/customers?cpfCnpj=${cpf}&limit=1`); cliente = achou?.data?.[0]?.id as string | undefined }
  if (!cliente) {
    const fone = String(d.whatsapp || '').replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '')
    const c = await asaas('/customers', { method: 'POST', body: JSON.stringify({ name: d.nome || d.email, email: d.email, cpfCnpj: cpf, ...(fone ? { mobilePhone: fone } : {}), notificationDisabled: true }) })
    cliente = c.id
  }
  const pg = await asaas('/payments', { method: 'POST', body: JSON.stringify({ customer: cliente, billingType: 'PIX', value: d.preco, dueDate: amanha(),
    description: (d.descricao + ' · pedido ' + d.codigo).slice(0, 500), externalReference: d.codigo }) })
  if (!pg.id) throw new Error('Asaas cobrança sem id')
  // o QR Code às vezes demora um instante: se falhar aqui, a página pede de novo pelo status (?pix=1)
  const pix = await pixDaCobranca(pg.id).catch(e => { console.error('dat asaas: QR ainda não saiu', String(e).slice(0, 200)); return null })
  return { id: pg.id, pix }
}

async function criaLinkCartao(d: Dados): Promise<{ id: string; url: string }> {
  const corpo: any = { name: d.descricao.slice(0, 100), description: `${datConfig.marca} · pedido ${d.codigo}`, billingType: 'CREDIT_CARD', chargeType: 'INSTALLMENT',
    maxInstallmentCount: 12, value: d.preco, dueDateLimitDays: 2, notificationEnabled: false, externalReference: d.codigo }
  if ((process.env.DAT_ASAAS_VOLTA || process.env.CDV_ASAAS_VOLTA) === '1') corpo.callback = { successUrl: linkObrigado(d.codigo), autoRedirect: true }
  let l: any
  try { l = await asaas('/paymentLinks', { method: 'POST', body: JSON.stringify(corpo) }) }
  catch (e) {
    // igual ao Recado (28/11): o Asaas recusa a volta automática se o site não for o cadastrado; aí cria sem a volta
    if (!corpo.callback) throw e
    delete corpo.callback; l = await asaas('/paymentLinks', { method: 'POST', body: JSON.stringify(corpo) })
  }
  if (!l?.url) throw new Error('Asaas link sem url')
  return { id: l.id, url: l.url }
}

// cria o Pix (se tiver CPF válido) e o link do cartão, ao mesmo tempo. Se um dos dois falhar, o outro segura: o pedido nunca fica sem como pagar.
// 15/12: Pix gerado depois, na página de pagamento, pra quem pulou o CPF no formulário (mesmo pedido, mesma cobrança de sempre)
export const pixDepois = (d: Dados) => criaPix(d)

export async function criaCobrancas(d: Dados): Promise<Cobranca> {
  if (simulado()) return { pix_id: 'pay_simulado_' + d.codigo, pix: { imagem: '', payload: 'PIX-DE-TESTE-' + d.codigo, expira: null }, cartao_id: 'link_simulado', cartao_url: linkObrigado(d.codigo) + '&cartao_teste=1' }
  const [p, c] = await Promise.allSettled([(d.cliente || cpfValido(d.cpf)) ? criaPix(d) : Promise.reject(new Error('sem CPF')), criaLinkCartao(d)])
  if (p.status === 'rejected' && (d.cliente || cpfValido(d.cpf))) console.error('dat asaas: Pix falhou', String(p.reason).slice(0, 300))
  if (c.status === 'rejected') console.error('dat asaas: link do cartão falhou', String(c.reason).slice(0, 300))
  if (p.status === 'rejected' && c.status === 'rejected') throw new Error('Asaas: nem Pix nem cartão')
  return {
    pix_id: p.status === 'fulfilled' ? p.value.id : null, pix: p.status === 'fulfilled' ? p.value.pix : null,
    cartao_id: c.status === 'fulfilled' ? c.value.id : null, cartao_url: c.status === 'fulfilled' ? c.value.url : null,
  }
}

export async function qrDoPix(pixId: string): Promise<Pix | null> {
  if (simulado()) return { imagem: '', payload: 'PIX-DE-TESTE', expira: null }
  return pixDaCobranca(pixId)
}

// ---- conferir direto no Asaas se o pedido já foi pago (não depende do aviso) ----
export type Conferencia = { pago: boolean; forma: string | null; taxa: number | null; id?: string }
const PAGO = ['RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH']
const leitura = (pg: any): Conferencia => ({ pago: PAGO.includes(pg?.status), forma: pg?.billingType || null, taxa: pg?.value && pg?.netValue ? +(pg.value - pg.netValue).toFixed(2) : null, id: pg?.id })

export async function conferePagamento(p: { codigo: string; gateway_id?: string | null; cartao_id?: string | null }): Promise<Conferencia> {
  if (simulado()) return { pago: false, forma: null, taxa: null }
  // 1) a cobrança Pix pelo id guardado
  if (p.gateway_id && /^pay_/.test(p.gateway_id)) {
    const pg = await asaas(`/payments/${encodeURIComponent(p.gateway_id)}`).catch(() => null)
    if (pg && PAGO.includes(pg.status)) return leitura(pg)
  }
  // 2) qualquer cobrança com o código do pedido (o pagamento feito pelo link do cartão leva o externalReference do link)
  const lista = await asaas(`/payments?externalReference=${encodeURIComponent(p.codigo)}&limit=20`).catch(() => null)
  // 12/12: o Asaas ignora filtro que não conhece e devolve qualquer pagamento da conta (um pedido de teste virou "pago" sozinho).
  // Por isso só vale a cobrança que traz o código deste pedido ou o id do link deste pedido.
  const achou = (lista?.data || []).find((x: any) => PAGO.includes(x.status) && String(x.externalReference || '') === p.codigo)
  if (achou) return leitura(achou)
  // 3) reserva: as cobranças geradas pelo link do cartão (se o Asaas não copiar o externalReference)
  if (p.cartao_id) {
    const l2 = await asaas(`/payments?paymentLink=${encodeURIComponent(p.cartao_id)}&limit=20`).catch(() => null)
    const a2 = (l2?.data || []).find((x: any) => PAGO.includes(x.status) && String(x.paymentLink || '') === p.cartao_id)
    if (a2) return leitura(a2)
  }
  return { pago: false, forma: null, taxa: null }
}

// o aviso do Asaas (mesmo formato do Recado): só interessa o que é do Datas que vendem
export function lerAviso(corpo: any) {
  const pg = corpo?.payment || {}
  return { codigo: String(pg.externalReference || ''), link: pg.paymentLink || null, id: pg.id || null,
    pago: ['PAYMENT_RECEIVED', 'PAYMENT_CONFIRMED'].includes(corpo?.event), forma: pg.billingType || null,
    taxa: pg.value && pg.netValue ? +(pg.value - pg.netValue).toFixed(2) : null }
}

// upsell: o cliente do Asaas que pagou o pedido do Natal (pela cobrança Pix guardada ou por qualquer cobrança paga com o código do pedido).
// Assim o Pix do upsell sai sem pedir o CPF de novo (o CPF nunca fica guardado no nosso banco).
export async function clienteDoPedido(p: { codigo: string; gateway_id?: string | null; cartao_id?: string | null }): Promise<string | null> {
  if (simulado()) return 'cus_simulado'
  if (p.gateway_id && /^pay_/.test(p.gateway_id)) {
    const pg = await asaas(`/payments/${encodeURIComponent(p.gateway_id)}`).catch(() => null)
    if (pg && PAGO.includes(pg.status) && pg.customer) return pg.customer
  }
  const lista = await asaas(`/payments?externalReference=${encodeURIComponent(p.codigo)}&limit=20`).catch(() => null)
  const achou = (lista?.data || []).find((x: any) => PAGO.includes(x.status) && String(x.externalReference || '') === p.codigo)
  if (achou?.customer) return achou.customer
  if (p.cartao_id) {
    const l2 = await asaas(`/payments?paymentLink=${encodeURIComponent(p.cartao_id)}&limit=20`).catch(() => null)
    const a2 = (l2?.data || []).find((x: any) => PAGO.includes(x.status) && String(x.paymentLink || '') === p.cartao_id)
    if (a2?.customer) return a2.customer
  }
  return null
}
