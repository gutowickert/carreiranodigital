// Datas que vendem: a CAMPANHA PRONTA (14/12). POST { t, respostas: { loja, ramo, cidade, produtos: [{ nome, preco }], entrega, tom } }
// Salva as respostas no perfil, gera a campanha inteira numa chamada da Maia (lib/datas/campanha.ts) e guarda no aluno.
// Também escreve as entregas dos passos 1, 3 e 4 (oferta, mensagens, arte): o chat e o gerador de arte partem do que já está pronto.
import { NextRequest } from 'next/server'
import { datDb as db } from '@/lib/datas/db'
import { datConfig as cfg, dataPorId } from '@/lib/datas/config'
import { geraCampanha, entregasDaCampanha, type Respostas } from '@/lib/datas/campanha'
import { alunoDoToken, resposta, limpa } from '@/lib/datas/aluno'
import { hojeBR } from '@/lib/periodos'

export const maxDuration = 300

const preco = (v: unknown) => { const s = String(v ?? '').replace(/[^\d.,]/g, ''); const n = parseFloat(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s); return isFinite(n) ? Math.round(n * 100) / 100 : 0 }

export async function POST(req: NextRequest) {
  const b: any = await req.json().catch(() => ({}))
  const a = await alunoDoToken(b.t)
  if (!a) return resposta({ erro: 'acesso não encontrado' }, 404)
  const d = dataPorId(a.data_id)
  if (!d?.pronta) return resposta({ erro: 'esta data ainda não tem a campanha pronta' }, 400)
  const geracoes = +a.geracoes || 0
  if (geracoes >= cfg.geracoesMax) return resposta({ erro: `Tu já geraste a campanha ${cfg.geracoesMax} vezes. Pra mudar alguma coisa agora, usa o "Ajustar com a Maia" em cada parte.`, limite: true }, 429)

  const x = b.respostas || {}
  const r: Respostas = {
    loja: limpa(x.loja, 80), ramo: limpa(x.ramo, 80), cidade: limpa(x.cidade, 80), entrega: limpa(x.entrega, 300),
    tom: x.tom === 'formal' ? 'formal' : 'proximo',
    produtos: (Array.isArray(x.produtos) ? x.produtos : []).map((p: any) => ({ nome: limpa(p?.nome, 80), preco: preco(p?.preco) })).filter((p: any) => p.nome).slice(0, 5),
  }
  if (!r.loja) return resposta({ erro: 'escreve o nome da tua loja' }, 400)
  if (!r.ramo || !r.cidade) return resposta({ erro: 'conta o ramo e a cidade' }, 400)
  if (r.produtos.length < 1) return resposta({ erro: 'põe pelo menos um produto com o preço' }, 400)
  if (r.produtos.some(p => !(p.preco > 0))) return resposta({ erro: 'confere o preço de cada produto' }, 400)
  if (!r.entrega) return resposta({ erro: 'conta se tu entrega ou o cliente retira, e até quando' }, 400)

  // as respostas ficam no perfil (a Maia do chat usa; a próxima data comprada já vem com elas preenchidas)
  const perfil = { ...(a.perfil || {}), negocio: r.loja, ramo: r.ramo, cidade: r.cidade, vende: r.produtos.map(p => `${p.nome} (R$ ${p.preco.toFixed(2).replace('.', ',')})`).join('; '), respostas: r, atualizado_em: new Date().toISOString() }
  await db.atualiza('alunos', { id: a.id }, { perfil, geracoes: geracoes + 1 })

  let g
  try { g = await geraCampanha(d, r, hojeBR()) } catch (e: any) {
    await db.evento('campanha_erro', { aluno_id: a.id }, { erro: String(e?.message || e).slice(0, 300) })
    await db.atualiza('alunos', { id: a.id }, { geracoes })   // erro de rede não gasta uma geração
    return resposta({ erro: 'a Maia não conseguiu montar agora; tenta de novo em instantes' }, 502)
  }
  if ('erro' in g) {
    await db.evento('campanha_erro', { aluno_id: a.id }, { erro: g.erro, uso: g.uso, ruins: g.ruins })
    await db.atualiza('alunos', { id: a.id }, { geracoes })
    return resposta({ erro: g.erro }, 502)
  }
  const entregas = { ...(a.entregas || {}), ...entregasDaCampanha(g.campanha) }
  const agora = new Date().toISOString()
  const progresso = { ...(a.progresso || {}), oferta: { concluida_em: agora }, mensagens: { concluida_em: agora }, arte: { concluida_em: agora } }
  await db.atualiza('alunos', { id: a.id }, { campanha: g.campanha, entregas, progresso })
  await db.evento('campanha', { aluno_id: a.id }, { data: d.id, uso: g.uso, geracao: geracoes + 1 })
  return resposta({ ok: true, campanha: g.campanha, entregas, progresso, perfil, geracoes_restam: Math.max(0, cfg.geracoesMax - geracoes - 1) })
}
