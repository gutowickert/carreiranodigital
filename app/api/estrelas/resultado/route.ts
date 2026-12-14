// Mais estrelas no Google: o painel "Estrelas". Só NÚMEROS chegam aqui; a lista de clientes fica no navegador do aluno.
// POST { t, inicio_total?, inicio_nota?, agora_total?, agora_nota?, pedidos?, fila_enviados?, avaliaram? } (pedidos = anotado à mão; fila_enviados = contado pela fila)  → salva o que veio (número que o dono digita ou a fila conta).
// POST { t, google: true } → lê a nota e o total da ficha no Google (Places API, só leitura) pelo nome do negócio e cidade do perfil,
//   grava como "agora" (e como "no começo", se ainda não tinha) e devolve. No máximo 1 leitura a cada 10 minutos por aluno.
import { NextRequest } from 'next/server'
import { estDb as db } from '@/lib/estrelas/db'
import { estConfig as cfg } from '@/lib/estrelas/config'
import { alunoDoToken, resposta } from '@/lib/estrelas/aluno'
import { fichaDoNegocio } from '@/lib/estrelas/google'

export const maxDuration = 30
const inteiro = (v: unknown) => Math.max(0, Math.min(1e6, Math.floor(+(v as any) || 0)))
const nota = (v: unknown) => { const n = Math.round((+String(v ?? '').replace(',', '.') || 0) * 10) / 10; return n > 0 && n <= 5 ? n : null }
const tem = (b: any, k: string) => b[k] !== undefined && b[k] !== null && b[k] !== ''
const ultimaLeitura = new Map<string, number>()

export async function POST(req: NextRequest) {
  const b: any = await req.json().catch(() => ({}))
  const a = await alunoDoToken(b.t)
  if (!a) return resposta({ erro: 'acesso não encontrado' }, 404)
  const antes = a.resultado || {}
  const r: any = { ...antes }
  const agora = new Date().toISOString()
  let ficha: any = null

  if (b.google) {
    const pf = a.perfil || {}
    if (!pf.negocio || !pf.cidade) return resposta({ erro: 'preenche o nome do negócio e a cidade no perfil pra eu procurar no Google' }, 400)
    if (Date.now() - (ultimaLeitura.get(a.id) || 0) < 10 * 60e3 && antes.google_em) return resposta({ ok: true, resultado: antes, aviso: 'li o Google há poucos minutos: os números são esses' })
    ultimaLeitura.set(a.id, Date.now()); if (ultimaLeitura.size > 5000) ultimaLeitura.clear()
    const f = await fichaDoNegocio(pf.negocio, pf.cidade)
    if (!f.ok || !f.ficha) return resposta({ erro: (f.erro || 'não achei no Google') + '. Confere o nome do negócio e a cidade no perfil, ou digita os números à mão.' }, 404)
    ficha = f.ficha
    r.agora_total = ficha.total; r.agora_nota = ficha.nota; r.agora_em = agora; r.agora_fonte = 'google'
    r.google_nome = ficha.nome; r.google_endereco = ficha.endereco; r.google_em = agora
    if (r.inicio_total == null) { r.inicio_total = ficha.total; r.inicio_nota = ficha.nota; r.inicio_em = agora; r.inicio_fonte = 'google' }
  } else {
    if (tem(b, 'inicio_total')) { r.inicio_total = inteiro(b.inicio_total); r.inicio_em = antes.inicio_em || agora; r.inicio_fonte = 'mao' }
    if (tem(b, 'inicio_nota')) r.inicio_nota = nota(b.inicio_nota)
    if (tem(b, 'agora_total')) { r.agora_total = inteiro(b.agora_total); r.agora_em = agora; r.agora_fonte = 'mao' }
    if (tem(b, 'agora_nota')) r.agora_nota = nota(b.agora_nota)
    if (tem(b, 'pedidos')) r.pedidos = inteiro(b.pedidos)
    if (tem(b, 'avaliaram')) r.avaliaram = inteiro(b.avaliaram)
    if (tem(b, 'fila_enviados')) r.fila_enviados = inteiro(b.fila_enviados)   // o total que a fila do celular contou (a lista não vem)
  }
  r.atualizado_em = agora
  // a data do primeiro pedido fica guardada (o lembrete "uma semana depois" parte dela)
  const pedidos = (x: any) => (+x.pedidos || 0) + (+x.fila_enviados || 0)
  if (!r.primeiro_pedido_em && pedidos(r) > 0) r.primeiro_pedido_em = agora
  await db.atualiza('alunos', { id: a.id }, { resultado: r })

  const novas = (x: any) => (x.inicio_total != null && x.agora_total != null ? Math.max(0, x.agora_total - x.inicio_total) : 0)
  if (pedidos(r) > 0 && !(pedidos(antes) > 0)) await db.evento('primeiro_pedido', { aluno_id: a.id }, { pedidos: pedidos(r) })
  if (novas(r) > 0 && !(novas(antes) > 0)) await db.evento('primeira_avaliacao', { aluno_id: a.id }, { novas: novas(r) })
  if (novas(r) >= cfg.meta.avaliacoes && novas(antes) < cfg.meta.avaliacoes) await db.evento('meta_batida', { aluno_id: a.id }, { novas: novas(r), inicio_em: r.inicio_em })
  return resposta({ ok: true, resultado: r, ficha })
}
