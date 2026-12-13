// Clientes de Volta: o que acontece quando um pedido é pago. Chamado pelo aviso do Asaas (/pagamento), pelo status (página de obrigado)
// e pela varredura do cron (/varre): quem chegar primeiro marca; os outros veem que já está pago e só devolvem o link de acesso.
// Passos: marca pago (só se ainda estava esperando, é a trava contra fazer duas vezes) → cria o aluno com token longo (ou reaproveita o do
// mesmo e-mail) → e-mail de acesso → Purchase pra Meta (event_id = código) → aviso no celular do Guto → financeiro (só com CDV_FINANCEIRO=1).
// Pedido de teste (origem.teste) não manda Meta, não avisa e não lança no financeiro.
import { randomBytes } from 'crypto'
import { cdvDb as db } from './db'
import { cdvConfig, linkAcesso, reais } from './config'
import { enviaEmail, emailAcesso, emailBump } from './email'
import { enviaMeta } from './capi'
import { lancaVendaCdv, financeiroLigado } from './financeiro'

export const novoToken = () => randomBytes(24).toString('base64url')   // 32 caracteres
type Info = { forma?: string | null; taxa?: number | null; fonte: 'aviso' | 'status' | 'varre' | 'teste' }
export type Resultado = { ok: boolean; status: string; acesso_url?: string; ja?: boolean; erro?: string }

async function linkDoPedido(p: any): Promise<string | undefined> {
  if (!p.aluno_id) return undefined
  const a = await db.um('alunos', { id: p.aluno_id })
  return a ? linkAcesso(a.token) : undefined
}

export async function marcaPago(codigo: string, info: Info): Promise<Resultado> {
  const p = await db.um('pedidos', { codigo })
  if (!p) return { ok: false, status: 'nao_encontrado', erro: 'pedido não encontrado' }
  if (p.status !== 'aguardando_pagamento') return { ok: true, status: p.status, ja: true, acesso_url: await linkDoPedido(p) }

  const agora = new Date().toISOString()
  const marcados = await db.atualiza('pedidos', { id: p.id, status: 'aguardando_pagamento' }, { status: 'pago', pago_em: agora, forma_pagamento: info.forma || null, taxa_gateway: info.taxa ?? null })
  if (!marcados.length) { const de = await db.um('pedidos', { id: p.id }); return { ok: true, status: de?.status || 'pago', ja: true, acesso_url: de ? await linkDoPedido(de) : undefined } }
  await db.evento('pago', { pedido_id: p.id }, { forma: info.forma || null, fonte: info.fonte })

  const ct = p.contato || {}, teste = !!p.origem?.teste
  let aluno: any = null
  if (p.tipo === 'bump') {
    // compra só do bump, feita de dentro da área do aluno: libera a missão extra pro aluno que comprou
    aluno = p.aluno_id ? await db.um('alunos', { id: p.aluno_id }) : null
    if (aluno) await db.atualiza('alunos', { id: aluno.id }, { bump: true })
  } else {
    // o mesmo e-mail já é aluno (comprou de novo): reaproveita, pra a pessoa não ter duas áreas com progresso separado
    aluno = ct.email ? await db.um('alunos', { email: String(ct.email).toLowerCase() }) : null
    if (aluno) { if (p.bump && !aluno.bump) await db.atualiza('alunos', { id: aluno.id }, { bump: true }) }
    else aluno = await db.insere('alunos', { token: novoToken(), email: String(ct.email || '').toLowerCase(), nome: ct.nome || '', whatsapp: ct.whatsapp || '', pedido_id: p.id, bump: !!p.bump,
      perfil: {}, progresso: {}, entregas: {}, resultado: {}, mensagens_usadas: 0 })
    await db.atualiza('pedidos', { id: p.id }, { aluno_id: aluno.id })
  }
  const acesso_url = aluno ? linkAcesso(aluno.token) : undefined
  if (aluno) await db.evento('aluno', { pedido_id: p.id, aluno_id: aluno.id }, { tipo: p.tipo || 'produto', bump: !!p.bump })

  // efeitos fora do banco: cada um falha sozinho, sem travar os outros (fica no histórico do pedido)
  const tarefas: Promise<any>[] = []
  if (acesso_url && ct.email) tarefas.push(enviaEmail(ct.email,
    p.tipo === 'bump' ? `Missão extra liberada: ${cdvConfig.bump.nome}` : 'Seu acesso ao Clientes de Volta',
    p.tipo === 'bump' ? emailBump(ct.nome, acesso_url) : emailAcesso(ct.nome, acesso_url)).then(r => db.evento('email_acesso', { pedido_id: p.id }, r)))
  if (!teste && +p.preco > 0) {
    tarefas.push(enviaMeta('Purchase', { id: p.id, codigo: p.codigo, tipo: p.tipo, bump: p.bump, preco: +p.preco, contato: ct, origem: p.origem }))
    tarefas.push((async () => {
      // reaproveita o aviso do Recado (ntfy + WhatsApp do Guto + e-mail), que já está configurado na Vercel
      const { avisaDono } = await import('@/lib/recado/avisa-dono')
      const oque = p.tipo === 'bump' ? 'só o bump' : p.bump ? 'produto + bump' : 'produto'
      await avisaDono('VENDA Clientes de Volta', `${reais(+p.preco)} · ${oque}${info.forma ? ' (' + info.forma + ')' : ''}\n${ct.nome || ''} · ${ct.email || ''}\nCampanha: ${p.origem?.utm_campaign || '(direto/orgânico)'}\nPedido ${p.codigo}`, 'moneybag')
    })().catch(e => db.evento('aviso_erro', { pedido_id: p.id }, { erro: String(e?.message || e).slice(0, 200) })))
    if (financeiroLigado()) tarefas.push(lancaVendaCdv({ codigo: p.codigo, tipo: p.tipo, bump: p.bump, preco: +p.preco }, info.forma || null, info.taxa ?? null)
      .then(f => (f.ok ? null : db.evento('financeiro_erro', { pedido_id: p.id }, f)))
      .catch(e => db.evento('financeiro_erro', { pedido_id: p.id }, { erro: String(e?.message || e).slice(0, 200) })))
  }
  await Promise.allSettled(tarefas)
  return { ok: true, status: 'pago', acesso_url }
}
