// Mais estrelas no Google: o que acontece quando um pedido é pago (cópia de lib/clientesdevolta/pago.ts, sem bump).
// Chamado pelo aviso do Asaas (/api/estrelas/pagamento ou o repasse do /api/recado/pagamento), pelo status (página de obrigado)
// e pela varredura do cron (/varre): quem chegar primeiro marca; os outros veem que já está pago e só devolvem o link de acesso.
// Passos: marca pago (só se ainda estava esperando, é a trava contra fazer duas vezes) → cria o aluno com token longo (ou reaproveita o do
// mesmo e-mail) → e-mail de acesso → Purchase pra Meta (event_id = código) → aviso no celular do Guto → financeiro.
// Se a pessoa usou a prévia grátis na página de vendas, o negócio e a contagem de avaliações daquele momento já entram no perfil e no painel.
// Pedido de teste (origem.teste) não manda Meta, não avisa e não lança no financeiro.
import { randomBytes } from 'crypto'
import { estDb as db } from './db'
import { estConfig, linkAcesso, reais } from './config'
import { enviaEmail, emailAcesso } from './email'
import { enviaMeta } from './capi'
import { lancaVendaEst, financeiroLigado } from './financeiro'

export const novoToken = () => randomBytes(24).toString('base64url')   // 32 caracteres
type Info = { forma?: string | null; taxa?: number | null; fonte: 'aviso' | 'status' | 'varre' | 'teste' }
export type Resultado = { ok: boolean; status: string; acesso_url?: string; ja?: boolean; erro?: string }

async function linkDoPedido(p: any): Promise<string | undefined> {
  if (!p.aluno_id) return undefined
  const a = await db.um('alunos', { id: p.aluno_id })
  return a ? linkAcesso(a.token) : undefined
}

// o que veio da prévia grátis (origem.previa) vira o começo do perfil e o "no começo" do painel de estrelas
function doPrevia(pv: any) {
  const perfil: any = {}, resultado: any = {}
  if (!pv || typeof pv !== 'object') return { perfil, resultado }
  if (pv.negocio) perfil.negocio = String(pv.negocio).slice(0, 120)
  if (pv.cidade) perfil.cidade = String(pv.cidade).slice(0, 120)
  if (pv.ramo) perfil.ramo = String(pv.ramo).slice(0, 120)
  if (Number.isFinite(+pv.total) && pv.total !== null && pv.total !== '') {
    resultado.inicio_total = Math.max(0, Math.floor(+pv.total))
    if (Number.isFinite(+pv.nota) && +pv.nota > 0) resultado.inicio_nota = Math.round(+pv.nota * 10) / 10
    resultado.inicio_em = new Date().toISOString()
    resultado.inicio_fonte = 'google'
    resultado.agora_total = resultado.inicio_total; resultado.agora_nota = resultado.inicio_nota ?? null; resultado.agora_em = resultado.inicio_em; resultado.agora_fonte = 'google'
    if (pv.nome_google) resultado.google_nome = String(pv.nome_google).slice(0, 120)
  }
  return { perfil, resultado }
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
  // o mesmo e-mail já é aluno (comprou de novo): reaproveita, pra a pessoa não ter duas áreas com progresso separado
  let aluno: any = ct.email ? await db.um('alunos', { email: String(ct.email).toLowerCase() }) : null
  if (!aluno) {
    const pv = doPrevia(p.origem?.previa)
    aluno = await db.insere('alunos', { token: novoToken(), email: String(ct.email || '').toLowerCase(), nome: ct.nome || '', whatsapp: ct.whatsapp || '', pedido_id: p.id,
      perfil: pv.perfil, progresso: {}, entregas: {}, resultado: pv.resultado, mensagens_usadas: 0 })
  }
  await db.atualiza('pedidos', { id: p.id }, { aluno_id: aluno.id })
  const acesso_url = linkAcesso(aluno.token)
  await db.evento('aluno', { pedido_id: p.id, aluno_id: aluno.id }, { previa: !!p.origem?.previa })

  // efeitos fora do banco: cada um falha sozinho, sem travar os outros (fica no histórico do pedido)
  const tarefas: Promise<any>[] = []
  if (ct.email) tarefas.push(enviaEmail(ct.email, `Teu acesso ao ${estConfig.marca}`, emailAcesso(ct.nome, acesso_url)).then(r => db.evento('email_acesso', { pedido_id: p.id }, r)))
  if (!teste && +p.preco > 0) {
    tarefas.push(enviaMeta('Purchase', { id: p.id, codigo: p.codigo, preco: +p.preco, contato: ct, origem: p.origem }))
    tarefas.push((async () => {
      // reaproveita o aviso do Recado (ntfy + WhatsApp do Guto + e-mail), que já está configurado na Vercel
      const { avisaDono } = await import('@/lib/recado/avisa-dono')
      const pv = p.origem?.previa
      const negocio = pv?.negocio ? `\nNegócio: ${pv.negocio}${pv.cidade ? ' (' + pv.cidade + ')' : ''}${pv.total != null ? ` · ${pv.total} avaliações` : ''}` : ''
      await avisaDono(`VENDA ${estConfig.marca}`, `${reais(+p.preco)}${info.forma ? ' (' + info.forma + ')' : ''}\n${ct.nome || ''} · ${ct.email || ''}${negocio}\nCampanha: ${p.origem?.utm_campaign || '(direto/orgânico)'}\nPedido ${p.codigo}`, 'moneybag')
    })().catch(e => db.evento('aviso_erro', { pedido_id: p.id }, { erro: String(e?.message || e).slice(0, 200) })))
    if (financeiroLigado()) tarefas.push(lancaVendaEst({ codigo: p.codigo, preco: +p.preco }, info.forma || null, info.taxa ?? null)
      .then(f => (f.ok ? null : db.evento('financeiro_erro', { pedido_id: p.id }, f)))
      .catch(e => db.evento('financeiro_erro', { pedido_id: p.id }, { erro: String(e?.message || e).slice(0, 200) })))
  }
  await Promise.allSettled(tarefas)
  return { ok: true, status: 'pago', acesso_url }
}
