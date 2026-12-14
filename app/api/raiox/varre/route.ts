// Raio-X do Negócio: varredura do cron (vercel.json, a cada 2 minutos), no jeito do /api/clientesdevolta/varre.
// 1) pedidos esperando pagamento das últimas 48 h: confere cada um direto no Asaas (o pagamento confirma mesmo sem o aviso e sem a pessoa na página);
// 2) pedidos pagos sem relatório (ou que travaram gerando há mais de 7 min): dispara a geração, 1 chamada por pedido (cada uma pega o seu pela trava do banco).
// Pra um cron da Vercel (Authorization: Bearer CRON_SECRET) ou à mão com ?chave=RX_VARRE_CHAVE.
import { NextRequest, NextResponse } from 'next/server'
import { cronOk } from '@/lib/cron-auth'
import { rxDb as db } from '@/lib/raiox-loja/db'
import { rxConfig as cfg } from '@/lib/raiox-loja/config'
import { conferePagamento } from '@/lib/raiox-loja/gateway'
import { marcaPago, disparaGeracao } from '@/lib/raiox-loja/pago'

export const dynamic = 'force-dynamic'
export const maxDuration = 60
const MAX_DISPAROS = 4   // por rodada: o resto fica pra próxima (2 min depois)

function autorizado(req: NextRequest) {
  const chave = req.nextUrl.searchParams.get('chave'), k = (process.env.RX_VARRE_CHAVE || '').trim()
  if (k && chave === k) return true
  return cronOk(req)
}

export async function GET(req: NextRequest) {
  if (!autorizado(req)) return new NextResponse(null, { status: 401 })
  const inicio = Date.now(), pagos: string[] = [], erros: string[] = []
  const desde = new Date(Date.now() - 48 * 3600e3).toISOString()
  const lista = await db.busca('pedidos', { status: 'aguardando_pagamento' }, { desde, ordem: 'criado_em.desc', limite: 200, campos: 'id,codigo,gateway_id,cartao_id' })
  let conferidos = 0
  for (const p of lista) {
    if (Date.now() - inicio > 35e3) break
    if (!p.gateway_id && !p.cartao_id) continue
    conferidos++
    try {
      const c = await conferePagamento(p)
      if (c.pago) { const r = await marcaPago(p.codigo, { forma: c.forma, taxa: c.taxa, fonte: 'varre' }); if (r.ok && !r.ja) pagos.push(p.codigo) }
    } catch (e) { erros.push(p.codigo + ': ' + String(e).slice(0, 120)) }
  }

  // a fila da geração: pagos sem relatório e "gerando" travados (a função do banco decide o que entra; aqui só conta quantos disparar)
  const semRelatorio = await db.busca('pedidos', { status: 'pago' }, { ordem: 'criado_em.asc', limite: 20, campos: 'codigo,tentativas' })
  const gerando = await db.busca('pedidos', { status: 'gerando' }, { ordem: 'criado_em.asc', limite: 20, campos: 'codigo,gerando_desde,tentativas' })
  const travados = gerando.filter((p: any) => Date.now() - Date.parse(p.gerando_desde || 0) > 7 * 60e3)
  const fila = [...semRelatorio, ...travados].filter((p: any) => (+p.tentativas || 0) < cfg.maxTentativas).slice(0, MAX_DISPAROS)
  const disparos = await Promise.all(fila.map((p: any) => disparaGeracao(p.codigo, 'varre').then(r => ({ codigo: p.codigo, ...r }))))
  return NextResponse.json({ ok: true, esperando: lista.length, conferidos, pagos, erros, fila: fila.length, disparos })
}
