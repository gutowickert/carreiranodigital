// Datas que vendem: o que a página de vendas mostra (a data à venda, o calendário, o exemplo e o preço). Público, sem dado de ninguém.
// GET [?data=ID] → { data, outras: [{ id, nome, curto }], preco, proxima }. Sem data à venda: data = null e proxima = a próxima que abre.
import { NextRequest, NextResponse } from 'next/server'
import { datConfig, dataAVenda, datasAVenda, dataPublica, proximaData } from '@/lib/datas/config'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const d = dataAVenda(req.nextUrl.searchParams.get('data'))
  const prox = d ? null : proximaData()
  return NextResponse.json({
    data: d ? dataPublica(d) : null,
    outras: datasAVenda().filter(x => x.id !== d?.id).map(x => ({ id: x.id, nome: x.nome, curto: x.curto })),
    preco: datConfig.preco,
    proxima: prox ? { id: prox.id, nome: prox.nome, vendaDe: prox.vendaDe } : null,
  }, { headers: { 'Cache-Control': 'public, max-age=60' } })
}
