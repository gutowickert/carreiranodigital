// Recado Encantado: cria o link de pagamento e lê o aviso de "pago". Padrão: Asaas da escola (Pix R$ 0,49).
// Variáveis: ASAAS_API_KEY, RECADO_WEBHOOK_SEGREDO, RECADO_ASAAS_PIX=1 (Pix dentro da nossa página); reservas: INFINITEPAY_HANDLE, MP_ACCESS_TOKEN
import { recadoConfig as cfg } from './config'
const url = (c: string) => cfg.urlSite + c

type Pedido = { codigo: string; preco: number; descricao: string; contato: { responsavel: string; email: string; whatsapp: string }; cpf?: string }
export type Pix = { imagem: string; payload: string; expira: string | null }
type Cobranca = { gateway_id: string; checkout_url: string; pix?: Pix | null }
type Aviso = { codigo?: string; link?: string; pago?: boolean; forma?: string | null; taxa?: number | null; mp_id?: string }

// ---- 29/11: Pix na própria página do Recado (RECADO_ASAAS_PIX=1) ----
// O link de pagamento do Asaas mostra o nome, o logo e o CNPJ da escola e já abre no Boleto: uma avó desistiu ali.
// Com a variável ligada, a cobrança é criada direto (cliente + cobrança) e o QR Code do Pix aparece no obrigado.html.
// Precisa do CPF de quem paga (o Asaas não cria cobrança sem). Sem a variável, sem CPF válido ou com erro no Asaas, segue o link de pagamento de sempre.
export const cpfValido = (v: unknown) => {
  const d = String(v || '').replace(/\D/g, '')
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false
  const dv = (n: number) => { let s = 0; for (let i = 0; i < n; i++) s += +d[i] * (n + 1 - i); const r = (s * 10) % 11; return r === 10 ? 0 : r }
  return dv(9) === +d[9] && dv(10) === +d[10]
}
export const pixLigado = () => process.env.RECADO_ASAAS_PIX === '1'
// cobrança direta do Asaas tem id "pay_..."; link de pagamento não. É assim que o resto do sistema sabe qual tela mostrar.
export const ehCobrancaPix = (gatewayId: unknown) => /^pay_/.test(String(gatewayId || ''))
const amanha = () => new Date(Date.now() - 3 * 3600e3 + 86400e3).toISOString().slice(0, 10)   // amanhã, no dia de Brasília
const asaas = async (caminho: string, opts: RequestInit = {}) => {
  const r = await fetch('https://api.asaas.com/v3' + caminho, { ...opts, cache: 'no-store', headers: { access_token: process.env.ASAAS_API_KEY as string, 'Content-Type': 'application/json', 'User-Agent': 'recado-encantado' } })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error('Asaas ' + caminho.split('?')[0] + ' ' + r.status + ': ' + JSON.stringify(j.errors || j).slice(0, 300))
  return j
}
// o QR Code e o copia e cola de uma cobrança (a página busca de novo por aqui se a pessoa recarregar)
export async function pixDaCobranca(id: string): Promise<Pix | null> {
  const q = await asaas(`/payments/${encodeURIComponent(id)}/pixQrCode`)
  return q && q.payload ? { imagem: q.encodedImage || '', payload: q.payload, expira: q.expirationDate || null } : null
}
// 29/11 (lembrete de pagamento): a cobrança Pix vence no dia seguinte ao pedido; antes do 2º lembrete, empurra o vencimento
// pra amanhã, pra o QR Code da página da família continuar valendo. Só mexe em cobrança direta ("pay_") que ainda espera pagamento.
export async function renovaVencimento(id: string): Promise<boolean> {
  if (!ehCobrancaPix(id)) return false
  const pg = await asaas(`/payments/${encodeURIComponent(id)}`)
  if (!pg || !['PENDING', 'OVERDUE'].includes(pg.status) || (pg.dueDate && pg.dueDate >= amanha())) return false
  await asaas(`/payments/${encodeURIComponent(id)}`, { method: 'POST', body: JSON.stringify({ dueDate: amanha() }) })
  return true
}
async function criaCobrancaPix(p: Pedido): Promise<Cobranca> {
  const cpf = String(p.cpf || '').replace(/\D/g, '')
  // o mesmo CPF volta (outra criança, outro pedido): reaproveita o cliente em vez de criar outro igual
  const achou = await asaas(`/customers?cpfCnpj=${cpf}&limit=1`)
  let cliente = achou?.data?.[0]?.id as string | undefined
  if (!cliente) {
    const fone = String(p.contato.whatsapp || '').replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '')
    const c = await asaas('/customers', { method: 'POST', body: JSON.stringify({ name: p.contato.responsavel || p.contato.email, email: p.contato.email, cpfCnpj: cpf,
      ...(fone ? { mobilePhone: fone } : {}), notificationDisabled: true }) })
    cliente = c.id
  }
  // UNDEFINED: a mesma fatura aceita Pix e cartão (o "prefiro pagar no cartão" abre o invoiceUrl dela)
  const pg = await asaas('/payments', { method: 'POST', body: JSON.stringify({ customer: cliente, billingType: 'UNDEFINED', value: p.preco, dueDate: amanha(),
    description: (p.descricao + ' · pedido ' + p.codigo).slice(0, 500), externalReference: p.codigo }) })
  if (!pg.id) throw new Error('Asaas cobrança sem id: ' + JSON.stringify(pg).slice(0, 200))
  // o QR Code às vezes demora um instante pra sair: se falhar aqui, a página busca de novo pela rota /api/recado/pix
  const pix = await pixDaCobranca(pg.id).catch(e => { console.error('recado asaas: QR Code ainda não saiu', String(e).slice(0, 200)); return null })
  return { gateway_id: pg.id, checkout_url: pg.invoiceUrl, pix }
}

const adaptadores: Record<string, { cria: (p: Pedido) => Promise<Cobranca>; lerAviso: (c: any) => Aviso }> = {
  asaas: {
    // link de pagamento (não pede CPF no nosso formulário: a mãe preenche na página do Asaas). Sem aviso por e-mail/SMS em nome da escola.
    // A volta automática pra página do pedido só com o site cadastrado no Asaas (Minha Conta, Informações): ligar com RECADO_ASAAS_VOLTA=1
    async cria(p) {
      if (pixLigado() && cpfValido(p.cpf)) {
        // se a cobrança direta der erro, cai pro link de pagamento: o pedido nunca pode ficar sem como pagar
        try { return await criaCobrancaPix(p) } catch (e) { console.error('recado asaas: Pix direto falhou, vai pro link', String(e).slice(0, 300)) }
      }
      const A = { access_token: process.env.ASAAS_API_KEY as string, 'Content-Type': 'application/json' }
      const corpo: any = { name: p.descricao.slice(0, 100), description: 'Recado Encantado · pedido ' + p.codigo, billingType: 'UNDEFINED', chargeType: 'DETACHED', value: p.preco,
        dueDateLimitDays: 1, maxInstallmentCount: 1, notificationEnabled: false, externalReference: p.codigo }
      if (process.env.RECADO_ASAAS_VOLTA === '1') corpo.callback = { successUrl: url(`/obrigado.html?c=${p.codigo}`), autoRedirect: true }
      const pede = async () => (await fetch('https://api.asaas.com/v3/paymentLinks', { method: 'POST', headers: A, body: JSON.stringify(corpo) })).json()
      let l = await pede()
      // 28/11: o Asaas recusa a volta automática se o site não for o cadastrado na conta; aí cria o link sem a volta (o pagamento nunca pode travar)
      if (!l.url && corpo.callback) { console.error('recado asaas: volta recusada, link sem volta', JSON.stringify(l).slice(0, 200)); delete corpo.callback; l = await pede() }
      if (!l.url) throw new Error('Asaas link: ' + JSON.stringify(l).slice(0, 300))
      return { gateway_id: l.id, checkout_url: l.url }
    },
    // link: o id do link de pagamento ou, na cobrança direta (Pix na nossa página), o id da própria cobrança (é o gateway_id guardado no pedido)
    lerAviso(corpo) { const pg = corpo.payment || {}; return { codigo: pg.externalReference, link: pg.paymentLink || pg.id, pago: ['PAYMENT_RECEIVED', 'PAYMENT_CONFIRMED'].includes(corpo.event), forma: pg.billingType, taxa: pg.value && pg.netValue ? pg.value - pg.netValue : null } },
  },
  infinitepay: {
    async cria(p) {
      const r = await fetch('https://api.infinitepay.io/invoices/public/checkout/links', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ handle: process.env.INFINITEPAY_HANDLE, order_nsu: p.codigo, redirect_url: url(`/obrigado.html?c=${p.codigo}`), webhook_url: url(`/api/recado/pagamento?s=${process.env.RECADO_WEBHOOK_SEGREDO}`),
          customer: { name: p.contato.responsavel, email: p.contato.email, phone_number: '+' + p.contato.whatsapp }, items: [{ quantity: 1, price: Math.round(p.preco * 100), description: p.descricao }] }) })
      const j = await r.json(); if (!r.ok || !j.url) throw new Error('InfinitePay: ' + JSON.stringify(j).slice(0, 300))
      return { gateway_id: j.slug || p.codigo, checkout_url: j.url }
    },
    lerAviso(corpo) { return { codigo: corpo.order_nsu, pago: !!(corpo.paid_amount || corpo.transaction_nsu), forma: corpo.capture_method, taxa: corpo.paid_amount && corpo.amount ? (corpo.amount - corpo.paid_amount) / 100 : null } },
  },
  mercadopago: {
    async cria(p) {
      const r = await fetch('https://api.mercadopago.com/checkout/preferences', { method: 'POST', headers: { Authorization: 'Bearer ' + process.env.MP_ACCESS_TOKEN, 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: [{ title: p.descricao, quantity: 1, unit_price: p.preco, currency_id: 'BRL' }], external_reference: p.codigo, payer: { email: p.contato.email },
          back_urls: { success: url(`/obrigado.html?c=${p.codigo}`) }, auto_return: 'approved', notification_url: url(`/api/recado/pagamento?s=${process.env.RECADO_WEBHOOK_SEGREDO}`) }) })
      const j = await r.json(); if (!j.init_point) throw new Error('Mercado Pago: ' + JSON.stringify(j).slice(0, 300))
      return { gateway_id: j.id, checkout_url: j.init_point }
    },
    lerAviso(corpo) { return { mp_id: corpo.data && corpo.data.id } },
  },
}
export const recadoGateway = { cria: (p: Pedido) => adaptadores[cfg.gateway].cria(p), lerAviso: (c: any) => adaptadores[cfg.gateway].lerAviso(c), nome: () => cfg.gateway }
