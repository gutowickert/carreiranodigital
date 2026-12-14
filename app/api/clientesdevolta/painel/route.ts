// Clientes de Volta (13/12/2026): dados do painel do produto, no jeito de app/api/recado/painel. SÓ LEITURA.
// Senha: CDV_PAINEL_SENHA (se existir) ou a mesma do Recado (RECADO_PAINEL_SENHA), no cabeçalho x-senha.
// GET ?o=tudo                     -> pedidos (sem contato; caminho = site/quiz ou o produto novo), alunos (só números), custo da IA por dia, eventos do quiz e dos produtos novos, regras
// GET ?o=meta&de=AAAA-MM-DD&ate=  -> Meta ao vivo das campanhas das ofertas em teste (site, quiz, Raio-X, Mais estrelas, Datas que vendem):
//                                    por dia, por anúncio e por oferta (cache de 3 min)
// 14/12: os pedidos dos produtos novos (rx_, est_, dat_) vêm na mesma lista, com caminho = a oferta; tabela que não existe vira "ainda sem dados".
import { NextRequest, NextResponse } from 'next/server'
import { dadosPainel, metaPainel, missoesPainel, cdvPainel, senhaPainel, ETAPAS_QUIZ, ofertasPainel } from '@/lib/clientesdevolta/painel'
import { cdvConfig } from '@/lib/clientesdevolta/config'
import { hojeBR } from '@/lib/periodos'

export const maxDuration = 60
const sem = { headers: { 'Cache-Control': 'no-store' } }
const autorizado = (req: NextRequest) => { const s = senhaPainel(); return !!s && req.headers.get('x-senha') === s }
const ehDia = (v: string | null): v is string => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v)

export async function GET(req: NextRequest) {
  if (!autorizado(req)) return NextResponse.json({ erro: 'senha' }, { status: 401 })
  try {
    const q = req.nextUrl.searchParams
    if (q.get('o') === 'meta') {
      const hoje = hojeBR(), qd = q.get('de'), qa = q.get('ate')
      let de = ehDia(qd) ? qd : hoje, ate = ehDia(qa) ? qa : hoje
      if (de > ate) [de, ate] = [ate, de]
      if (ate > hoje) ate = hoje
      if (de < cdvPainel.zero) de = cdvPainel.zero
      if (de > ate) return NextResponse.json({ ok: true, dias: [], anuncios: [] }, sem)
      return NextResponse.json(await metaPainel(de, ate), sem)
    }
    const d = await dadosPainel()
    return NextResponse.json({
      ...d, missoes: missoesPainel(),
      regras: { zero: cdvPainel.zero, dolar: cdvPainel.dolar, impostoPct: cdvPainel.impostoPct, preco: cdvConfig.preco, bump: cdvConfig.bump, metaLigada: !!process.env.FB_ADS_TOKEN, quizInicio: cdvPainel.quizInicio, etapasQuiz: ETAPAS_QUIZ,
        testeInicio: cdvPainel.testeInicio, ofertas: ofertasPainel(cdvConfig.preco) },
      agora: new Date().toISOString(),
    }, sem)
  } catch (e: any) {
    console.error('cdv/painel', e)
    return NextResponse.json({ erro: String(e.message || e).slice(0, 200) }, { status: 500 })
  }
}
