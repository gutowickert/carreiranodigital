// Raio-X do Negócio: gera o relatório (o motor leva de 2 a 4 minutos). POST { c?: CODIGO }.
// Responde na hora ({ ok, aceito }) e gera DEPOIS da resposta (after), dentro dos 300 s desta rota: quem disparou (o pago, a varredura) não fica esperando.
// Sem código: pega o próximo da fila (o pago mais antigo sem relatório, ou um que travou). A trava é a função rx_pega_proximo do banco.
// Quem pode chamar: o próprio servidor, com Authorization: Bearer CRON_SECRET (sem CRON_SECRET, só no teste local, fica aberta;
// mesmo aberta ela só gera pedido pago e nunca o mesmo duas vezes).
import { NextRequest, NextResponse, after } from 'next/server'
import { cronOk } from '@/lib/cron-auth'
import { limpaCodigo, rxConfig } from '@/lib/raiox-loja/config'
import { gerarUm } from '@/lib/raiox-loja/gerar'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

export async function POST(req: NextRequest) {
  if ((process.env.CRON_SECRET || '').trim() && !cronOk(req)) return new NextResponse(null, { status: 401 })
  const b: any = await req.json().catch(() => ({}))
  const c = limpaCodigo(b.c)
  const codigo = c.startsWith(rxConfig.prefixo) ? c : null
  const motivo = String(b.motivo || '').slice(0, 20)
  after(async () => {
    try { const r = await gerarUm(codigo, motivo); console.log('rx/gerar', codigo || '(fila)', JSON.stringify(r).slice(0, 200)) }
    catch (e: any) { console.error('rx/gerar', codigo, String(e?.message || e).slice(0, 300)) }
  })
  return NextResponse.json({ ok: true, aceito: codigo || 'fila' })
}
