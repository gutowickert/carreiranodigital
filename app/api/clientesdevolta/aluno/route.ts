// Clientes de Volta: tudo que a área do aluno precisa pra abrir. GET ?t=TOKEN[&missao=ID] (com missao, vem o histórico do chat dela).
import { NextRequest } from 'next/server'
import { cdvDb as db } from '@/lib/clientesdevolta/db'
import { cdvConfig as cfg } from '@/lib/clientesdevolta/config'
import { missoesPublicas, missaoPorId } from '@/lib/clientesdevolta/metodo'
import { alunoDoToken, resposta } from '@/lib/clientesdevolta/aluno'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const a = await alunoDoToken(req.nextUrl.searchParams.get('t'))
  if (!a) return resposta({ erro: 'acesso não encontrado' }, 404)
  const out: any = {
    nome: a.nome || '', email: a.email, whatsapp: a.whatsapp || '', bump: !!a.bump,
    perfil: a.perfil || {}, progresso: a.progresso || {}, entregas: a.entregas || {}, resultado: a.resultado || {},
    mensagens_usadas: +a.mensagens_usadas || 0, limite_mensagens: cfg.limiteMensagens, aviso_mensagens: cfg.avisoMensagens,
    onda_por_dia: cfg.ondaPorDia, bump_info: { nome: cfg.bump.nome, preco: cfg.bump.preco },
    missoes: missoesPublicas(),
  }
  const mid = String(req.nextUrl.searchParams.get('missao') || '')
  if (mid && missaoPorId(mid)) {
    const msgs = await db.busca('mensagens', { aluno_id: a.id, missao_id: mid }, { ordem: 'criado_em.asc', limite: 400 })
    out.mensagens = msgs.map((m: any) => ({ papel: m.papel, texto: String(m.texto).replace(/^\s*<([a-z_]{2,20})>([\s\S]*)<\/\1>\s*$/i, '$2'), em: m.criado_em }))
  }
  return resposta(out)
}
