// Datas que vendem: números do produto pra equipe (SÓ LEITURA, sem contato de cliente). Senha no cabeçalho x-senha:
// DAT_PAINEL_SENHA, ou a mesma do Clientes de Volta / Recado (CDV_PAINEL_SENHA, RECADO_PAINEL_SENHA).
// GET → pedidos por data e tipo (produto x upsell), pagos e valor; o upsell do Natal: quantos viram o bloco, recusaram, aceitaram e pagaram.
import { NextRequest, NextResponse } from 'next/server'
import { datDb as db } from '@/lib/datas/db'
import { datConfig } from '@/lib/datas/config'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const s = process.env.DAT_PAINEL_SENHA || process.env.CDV_PAINEL_SENHA || process.env.RECADO_PAINEL_SENHA
  if (!s || req.headers.get('x-senha') !== s) return NextResponse.json({ erro: 'senha' }, { status: 401 })
  const pedidos = (await db.busca('pedidos', {}, { limite: 1000, ordem: 'criado_em.desc', campos: 'codigo,status,tipo,data_id,preco,origem,criado_em,pago_em' })).filter((p: any) => !p.origem?.teste)
  const porData: Record<string, any> = {}
  for (const p of pedidos) {
    const k = `${p.data_id} · ${p.tipo || 'produto'}`
    const l = (porData[k] ||= { pedidos: 0, pagos: 0, valor: 0 })
    l.pedidos++; if (p.status === 'pago') { l.pagos++; l.valor = +(l.valor + +p.preco).toFixed(2) }
  }
  const ev = await db.busca('eventos', { tipo: 'upsell' }, { limite: 1000 })
  const conta = (acao: string) => new Set(ev.filter((e: any) => e.detalhe?.acao === acao).map((e: any) => e.pedido_id)).size
  const ups = pedidos.filter((p: any) => p.tipo === 'upsell')
  return NextResponse.json({
    porData,
    upsell: { preco: datConfig.upsell.preco, viram: conta('viu'), recusaram: conta('recusou'), aceitaram: conta('aceitou'), pagaram: ups.filter((p: any) => p.status === 'pago').length },
    obs: pedidos.length >= 1000 ? 'mais de 1000 pedidos: os números mostram só os 1000 mais novos' : null,
    agora: new Date().toISOString(),
  }, { headers: { 'Cache-Control': 'no-store' } })
}
