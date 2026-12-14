// Datas que vendem: tudo que a área do aluno precisa pra abrir. GET ?t=TOKEN[&missao=ID] (com missao, vem o histórico do chat dela).
// Cada área é de UMA data comprada (a data, o calendário e o exemplo vêm junto). "outras": as outras datas do mesmo e-mail, pra trocar.
import { NextRequest } from 'next/server'
import { datDb as db } from '@/lib/datas/db'
import { datConfig as cfg, dataPorId, dataPublica } from '@/lib/datas/config'
import { missoesPublicas, missaoPorId } from '@/lib/datas/metodo'
import { alunoDoToken, resposta } from '@/lib/datas/aluno'
import { hojeBR } from '@/lib/periodos'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const a = await alunoDoToken(req.nextUrl.searchParams.get('t'))
  if (!a) return resposta({ erro: 'acesso não encontrado' }, 404)
  const d = dataPorId(a.data_id)
  const out: any = {
    nome: a.nome || '', email: a.email, whatsapp: a.whatsapp || '',
    data: d ? dataPublica(d) : { id: a.data_id, nome: a.data_nome || 'Tua data', calendario: [] }, hoje: hojeBR(),
    perfil: a.perfil || {}, progresso: a.progresso || {}, entregas: a.entregas || {}, resultado: a.resultado || {},
    mensagens_usadas: +a.mensagens_usadas || 0, limite_mensagens: cfg.limiteMensagens, aviso_mensagens: cfg.avisoMensagens,
    onda_por_dia: cfg.ondaPorDia, missoes: missoesPublicas(),
    // 14/12: a campanha pronta (gerada das 5 perguntas) e quantas vezes ainda dá pra gerar de novo
    campanha: a.campanha || null, geracoes_restam: Math.max(0, cfg.geracoesMax - (+a.geracoes || 0)),
  }
  const mid = String(req.nextUrl.searchParams.get('missao') || '')
  if (mid && missaoPorId(mid)) {
    const msgs = await db.busca('mensagens', { aluno_id: a.id, missao_id: mid }, { ordem: 'criado_em.asc', limite: 400 })
    out.mensagens = msgs.map((m: any) => ({ papel: m.papel, texto: String(m.texto).replace(/^\s*<([a-z_]{2,20})>([\s\S]*)<\/\1>\s*$/i, '$2'), em: m.criado_em }))
  } else if (a.email) {
    const outras = await db.busca('alunos', { email: a.email }, { campos: 'token,data_id,data_nome', limite: 20 })
    out.outras = outras.filter((o: any) => o.token !== a.token).map((o: any) => ({ token: o.token, nome: o.data_nome || dataPorId(o.data_id)?.nome || o.data_id }))
  }
  return resposta(out)
}
