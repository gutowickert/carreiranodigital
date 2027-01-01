// Maia: a API do painel de operação da equipe (03/11). Senha no cabeçalho x-senha (lib/maia/acesso.ts).
//   GET  ?acao=resumo | negocios | negocio&id= | fila | pecas&negocio= | leads&negocio= | conversas&negocio= | msgs&conversa= | campanhas&negocio= | numeros&negocio=&de=&ate=
//   POST {acao, ...}: criar_negocio, atualizar_negocio, gerar_anuncios, aprovar_peca, ajustar_peca, descartar_peca, pedir_joinha,
//        criar_campanha, ativar_campanha, pausar_campanha, anuncio_status e ordem_anuncio (09/12), lead_novo, lead_etapa, lead_ganho, lead_perdido,
//        mandar_ao_dono, assumir, devolver, simular_dono, simular_cliente, rodar_rotina,
//        limites (12/11: o retrato dos tetos de um negócio, lib/maia/limites.ts),
//        link_conectar, atendimento_clientes, criar_modelo_dono (05/11). GET também: modelos, chamadas
//   07/11 (painel do dono): POST link_painel_dono, painel_dono_revogar
//   06/11 (demonstração grátis): GET amostras · POST simular_demo, rodar_demo, teste_demo_sumiu (só no modo de teste)
//   13/11: GET falta_ligar[&negocio=] (o que falta pra ligar, lib/maia/ligar.ts) · POST conferir_whatsapp
//   01/12: GET metricas_campanha&campanha_id=&periodo= (números do Facebook da campanha, ao vivo, lib/maia/campanha-numeros.ts)
//          funil_anuncio&negocio=&p=hoje|7d|30d|desde (cliques → página → WhatsApp → conversou → comprou, lib/maia/funil-anuncio.ts)
import { maiaDb as db } from '@/lib/maia/db'
import { equipeOk, naoAutorizado } from '@/lib/maia/acesso'
import { equipeAprova, equipeAjuste, descarta, pedeJoinha } from '@/lib/maia/aprovacao'
import { geraAnuncios } from '@/lib/maia/pecas'
import { criaCampanhaPausada, adicionaNaCampanha, ativa, pausa, metaReal, mudaStatusAnuncio, enfileiraOrdem } from '@/lib/maia/meta'
import { novoLead, mudaEtapa, ganhou, perdeu, numeros, vendasDe, eventosDeVenda, type Etapa } from '@/lib/maia/funil'
import { conversaDoDono, mandaTexto, foneDono } from '@/lib/maia/canal'
import { comoDono, comoCliente, ESPERA_WEBHOOK_MS } from '@/lib/maia/simula'
import { roda } from '@/lib/maia/rotina'
import { fone } from '@/lib/oito/wa'
import { ehDemo, painelAmostras, vagasDaSemana } from '@/lib/maia/demo-amostra'
import { cifra, semChaves } from '@/lib/maia/segredo'

export const maxDuration = 300
const ok = (d: any) => Response.json(d)
const erro = (m: string, s = 400) => Response.json({ erro: m }, { status: s })

async function comLinks(pecas: any[]) {
  // 10/12: um arquivo sumido do armazenamento (Object not found) derrubava a aba Peças inteira; agora só essa peça fica sem prévia
  return Promise.all(pecas.map(async p => ({ ...p, arquivo_url: await db.link(p.arquivo_path).catch(() => null) })))
}

// as chaves do negócio (WhatsApp e social) nunca saem pro painel (07/11: a do social também)
const semChave = semChaves
// o meta que veio do painel, sem deixar ele trocar nem apagar as chaves guardadas: a do WhatsApp só vem da conexão;
// a do social só muda se vier uma nova de verdade (e vai cifrada)
function metaSeguro(novo: any, atual: any) {
  const m: any = { ...(novo || {}) }
  if (atual?.wa) m.wa = atual.wa; else delete m.wa
  // 07/11 (piloto): o jeito de atender (tom, aviso de privacidade, franquia, fuso) só muda pela ação config_atendimento
  if (atual?.atendimento) m.atendimento = atual.atendimento; else delete m.atendimento
  // 13/11 (cobranca.ts): o financeiro (cliente no CRM, Asaas, baixas e avisos) só muda pelas ações de cobrança
  if (atual?.financeiro) m.financeiro = atual.financeiro; else delete m.financeiro
  const st = typeof m.social_token === 'string' ? m.social_token.trim() : ''
  if (st && st !== '(guardada)') m.social_token = cifra(st)
  else if (atual?.social_token) m.social_token = atual.social_token
  else delete m.social_token
  // 07/11: a versão dos links do painel do dono só muda pela ação painel_dono_revogar (senão salvar o formulário reviveria links revogados)
  if (atual?.painel_versao != null) m.painel_versao = atual.painel_versao; else delete m.painel_versao
  // 12/11 (limites.ts): os tetos do negócio (meta.limites) só saem se vierem de propósito no pedido; o formulário que não conhece o
  // campo não apaga um teto que a equipe pôs. Pra voltar ao padrão: mandar limites: {}
  if (!('limites' in (novo || {})) && atual?.limites) m.limites = atual.limites
  // 14/11 (recado.ts): o custo por mensagem e o lote do recado pra base só mudam pela ação base_config
  if (atual?.recado) m.recado = atual.recado; else delete m.recado
  return m
}

export async function GET(req: Request) {
  if (!equipeOk(req)) return naoAutorizado()
  const u = new URL(req.url), q = (k: string) => u.searchParams.get(k) || ''
  const acao = q('acao') || 'resumo'
  try {
    if (acao === 'resumo') {
      const [todosNegs, todasPecas, leads, camps] = await Promise.all([db.lista('negocios'), db.lista('pecas'), db.lista('leads'), db.lista('campanhas')])
      // 06/11: as amostras da demonstração moram em negócios marcados (contexto.demo): contam só no que é da equipe aprovar
      const demo = new Set(todosNegs.filter(ehDemo).map(n => n.id))
      // 13/11: negócio arquivado (status cancelado) some do painel: não conta em nada
      const arquivados = new Set(todosNegs.filter(n => n.status === 'cancelado').map(n => n.id))
      const negs = todosNegs.filter(n => !demo.has(n.id) && !arquivados.has(n.id)), pecas = todasPecas.filter(p => !demo.has(p.negocio_id) && !arquivados.has(p.negocio_id))
      const semana = new Date(Date.now() - 7 * 86400e3).toISOString()
      return ok({
        modo: db.modo(), meta_real: metaReal(),
        // 08/11 (T16): qual banco a Maia está usando (local, proprio = MAIA_SUPABASE_URL, escola = o de sempre)
        banco: (await import('@/lib/maia/db')).bancoDaMaia(),
        negocios: negs.length, ativos: negs.filter(n => n.status === 'ativo').length,
        pra_equipe: todasPecas.filter(p => p.status === 'revisao_equipe' && !arquivados.has(p.negocio_id)).length,
        amostras_semana: await vagasDaSemana(),
        com_dono: pecas.filter(p => p.status === 'com_dono').length,
        pra_ligar: pecas.filter(p => p.status === 'aprovada' && (p.tipo === 'anuncio_imagem' || p.tipo === 'anuncio_video') && !p.campanha_id).length,
        campanhas_pausadas: camps.filter(c => c.status === 'criada_pausada').length,
        campanhas_ativas: camps.filter(c => c.status === 'ativa').length,
        leads_semana: leads.filter(l => l.criado_em >= semana).length,
        // 08/12: cada compra é uma venda (eventos 'ganho'), não 1 lead = 1 venda com o último valor
        ...await (async () => { const v = vendasDe(leads, await eventosDeVenda(null)).filter(x => x.em >= semana); return { vendas_semana: v.length, receita_semana: Math.round(v.reduce((s, x) => s + x.valor, 0) * 100) / 100 } })(),
        retomadas_vencidas: leads.filter(l => l.proximo_followup_em && l.proximo_followup_em <= new Date().toISOString() && !['ganho', 'perdido'].includes(l.etapa)).length,
      })
    }
    if (acao === 'negocios') {
      const [negs, pecas, leads] = await Promise.all([db.lista('negocios', {}, { ordem: 'criado_em', desc: true }), db.lista('pecas'), db.lista('leads')])
      // 13/11: os arquivados (cancelado) só aparecem com ?todos=1
      return ok(negs.filter(n => !ehDemo(n) && (q('todos') === '1' || n.status !== 'cancelado')).map(n => ({ ...semChave(n), pra_equipe: pecas.filter(p => p.negocio_id === n.id && p.status === 'revisao_equipe').length, leads: leads.filter(l => l.negocio_id === n.id).length, ganhos: leads.filter(l => l.negocio_id === n.id && l.etapa === 'ganho').length })))
    }
    if (acao === 'negocio') return ok(semChave(await db.um('negocios', { id: q('id') })))
    // 13/11 (cobranca.ts): a situação da cobrança do negócio (a guardada; ?conferir=1 vai no Asaas agora)
    if (acao === 'cobranca') {
      const c = await import('@/lib/maia/cobranca')
      let n = await db.um('negocios', { id: q('negocio') })
      if (!n) return erro('negócio não existe', 404)
      if (q('conferir') === '1') { await c.confereNegocio(n); n = await db.um('negocios', { id: n.id }) }
      return ok(c.situacaoDo(n))
    }
    // 13/11 (material.ts): os arquivos do cliente (banco de mídias) e as pautas de captação que a Maia pediu
    if (acao === 'material') {
      const m = await import('@/lib/maia/material')
      const n = await db.um('negocios', { id: q('negocio') })
      if (!n) return erro('negócio não existe', 404)
      return ok({ banco: await m.bancoDoNegocio(n), pautas: (await m.pautas(n.id)).map(e => ({ id: e.id, criado_em: e.criado_em, ...e.detalhe })), produto: m.produtoDaVez(n) })
    }
    // 01/12 (pauta-semana.ts + material.ts): a aba PAUTAS do negócio: a pauta de gravação da semana e o pedido de material pros
    // anúncios, cada um com o link da página e o que está esperando a equipe aprovar
    if (acao === 'pautas') {
      const n = await db.um('negocios', { id: q('negocio') })
      if (!n) return erro('negócio não existe', 404)
      const P = await import('@/lib/maia/pauta-semana'), M = await import('@/lib/maia/material')
      return ok({ pauta_ligada: P.pautaLigada(n), social_ok: !!(n.meta?.page_id && n.meta?.ig_id), captacao: n.meta?.captacao !== false, captacao_modo: n.meta?.captacao_modo || 'dias', operacao: n.meta?.operacao?.nome || null,
        pautas: await P.pautasDoPainel(n), pedidos: await M.pedidosDoPainel(n) })
    }
    // 14/11 (recado.ts): a base de contatos e os recados pra base de um negócio (sem o SQL: disponivel false e o motivo)
    if (acao === 'base') {
      const R = await import('@/lib/maia/recado')
      const n = await db.um('negocios', { id: q('negocio') })
      if (!n) return erro('negócio não existe', 404)
      if (!(await R.baseDisponivel())) return ok({ disponivel: false, erro: R.INDISPONIVEL })
      const fotos = (await db.lista('midias', { negocio_id: n.id }, { ordem: 'criado_em', desc: true, limite: 40 })).filter(m => m.tipo === 'foto').map(m => ({ id: m.id, descricao: String(m.descricao || '').slice(0, 80) }))
      return ok({ disponivel: true, base: await R.baseDoNegocio(n, 500), recados: await R.painelRecados(n), custo_msg: R.custoMsg(n), lote: n.meta?.recado?.lote || R.LOTE_PADRAO, fotos, local: db.modo() === 'local' })
    }
    // 22/11 (estrategia.ts): as estratégias de 15 dias de um negócio (histórico) e o calendário de datas (o que pesa agora)
    if (acao === 'estrategia') {
      const E = await import('@/lib/maia/estrategia')
      const n = await db.um('negocios', { id: q('negocio') })
      if (!n) return erro('negócio não existe', 404)
      return ok({ ...(await E.painelEquipe(n)), local: db.modo() === 'local' })
    }
    // 13/11 (ligar.ts): o que falta pra ligar cada negócio (lista de conferência; só leitura). ?negocio= um só; sem ele, todos
    if (acao === 'falta_ligar') {
      const { faltaLigar } = await import('@/lib/maia/ligar')
      if (q('negocio')) { const n = await db.um('negocios', { id: q('negocio') }); return n ? ok(await faltaLigar(n)) : erro('negócio não existe', 404) }
      const [negs, pecas] = await Promise.all([db.lista('negocios', {}, { ordem: 'criado_em', desc: true }), db.lista('pecas')])
      return ok(await Promise.all(negs.filter(n => !ehDemo(n) && n.status !== 'cancelado').map(n => faltaLigar(n, { pecas }))))
    }
    // 13/11: o placar das conversões devolvidas pra Meta (LeadSubmitted e Purchase) de um negócio, e se a chave está ligada
    if (acao === 'capi') { const c = await import('@/lib/maia/conversoes'); return ok({ ligado: c.capiLigado(await db.um('negocios', { id: q('negocio') })), ...(await c.placarCapi(q('negocio'))) }) }
    // 05/11: situação dos modelos de mensagem (do número da Maia, ou de um negócio com ?negocio=) e o placar das 500 chamadas
    if (acao === 'modelos') {
      const { statusModelos } = await import('@/lib/maia/modelos')
      const { waDoNegocio } = await import('@/lib/maia/wa-negocio')
      const n = q('negocio') ? await db.um('negocios', { id: q('negocio') }) : null
      const w = n ? waDoNegocio(n) : null
      return ok(await statusModelos(w && w.waba ? { token: w.token, waba: w.waba } : null))
    }
    if (acao === 'custo_ia') { const { custoIA } = await import('@/lib/maia/custo'); return ok(await custoIA(+(q('dias') || 30))) }
    // 07/11 (piloto): conversas do mês x franquia e custo de IA do mês (um negócio com ?negocio=, ou todos)
    if (acao === 'uso_mes') {
      const { usoDoMes } = await import('@/lib/maia/uso')
      if (q('negocio')) { const n = await db.um('negocios', { id: q('negocio') }); return n ? ok(await usoDoMes(n)) : erro('negócio não existe', 404) }
      const negs = (await db.lista('negocios')).filter(n => !ehDemo(n) && n.status !== 'cancelado')
      return ok(await Promise.all(negs.map(n => usoDoMes(n))))
    }
    if (acao === 'chamadas') { const { placarChamadas } = await import('@/lib/maia/chamadas'); return ok(await placarChamadas()) }
    // 13/11 (pendencias.ts): o que a equipe aprova antes de chegar no dono (pedido de verba, recado de problema técnico)
    if (acao === 'pendentes_equipe') { const { pendentesDaEquipe } = await import('@/lib/maia/pendencias'); return ok(await pendentesDaEquipe()) }
    // 13/11: o que está esperando o dono de um negócio (a análise de 2 dias usa a mesma lista: pendenciasDoDono)
    if (acao === 'pendencias_dono') { const { pendenciasDoDono } = await import('@/lib/maia/pendencias'); const n = await db.um('negocios', { id: q('negocio') }); return n ? ok(await pendenciasDoDono(n)) : erro('negócio não existe', 404) }
    if (acao === 'fila') {
      const negs = await db.lista('negocios'), nome = (id: string) => negs.find(n => n.id === id)?.nome || '?'
      // 06/11: a peça de amostra da demonstração vai marcada, com o nome do lead
      const demo = (id: string) => { const n = negs.find(x => x.id === id); return ehDemo(n) ? { lead: n!.contexto.demo.lead, telefone: n!.contexto.demo.telefone, entrega: n!.contexto.demo.entrega } : null }
      // 03/12 (vitrine.ts): as peças do negócio de demonstração não entram na fila da equipe (a revisão lá é simulada)
      const pecas = (await db.lista('pecas', {}, { ordem: 'criado_em' })).filter(p => ['revisao_equipe', 'gerando', 'ajuste_equipe', 'ajuste_dono', 'erro'].includes(p.status) && negs.find(n => n.id === p.negocio_id)?.status !== 'cancelado' && !negs.find(n => n.id === p.negocio_id)?.contexto?.demo?.vitrine)
      return ok((await comLinks(pecas)).map(p => ({ ...p, negocio_nome: nome(p.negocio_id), demo: demo(p.negocio_id) })))
    }
    if (acao === 'amostras') return ok(await painelAmostras())
    if (acao === 'pecas') return ok(await comLinks(await db.lista('pecas', { negocio_id: q('negocio') }, { ordem: 'criado_em', desc: true })))
    if (acao === 'leads') return ok(await db.lista('leads', { negocio_id: q('negocio') }, { ordem: 'atualizado_em', desc: true }))
    if (acao === 'conversas') return ok(await db.lista('conversas', { negocio_id: q('negocio') }, { ordem: 'ultima_msg_em', desc: true }))
    if (acao === 'msgs') return ok(await db.lista('msgs', { conversa_id: q('conversa') }, { ordem: 'criado_em' }))
    if (acao === 'campanhas') return ok(await db.lista('campanhas', { negocio_id: q('negocio') }, { ordem: 'criado_em', desc: true }))
    // 01/12 (campanha-numeros.ts): os números do Facebook de uma campanha, ao vivo da Meta (só leitura, cache de 5 min)
    //   ?acao=metricas_campanha&campanha_id=&periodo=hoje|ontem|7d|30d|total[&forcar=1]
    // 15/12: onde a campanha está apontada (cidade, estado, raio ou ponto), conferido na Meta (meta.ts, publicoDaCampanha)
    if (acao === 'publico_campanha') {
      const { publicoDaCampanha } = await import('@/lib/maia/meta')
      const id = q('campanha_id') || q('campanha')
      if (!id) return erro('falta a campanha')
      return ok(await publicoDaCampanha(id))
    }
    if (acao === 'metricas_campanha') {
      const { numerosDaCampanha } = await import('@/lib/maia/campanha-numeros')
      const id = q('campanha_id') || q('campanha')
      if (!id) return erro('falta a campanha')
      return ok(await numerosDaCampanha(id, q('periodo') || '7d', { forcar: q('forcar') === '1' }))
    }
    // 01/12 (funil-anuncio.ts): o funil do anúncio que leva pro site (o mesmo do painel do dono)
    if (acao === 'funil_anuncio') {
      const n = await db.um('negocios', { id: q('negocio') })
      if (!n) return erro('negócio não existe', 404)
      const { funilDoAnuncio } = await import('@/lib/maia/funil-anuncio')
      return ok(await funilDoAnuncio(n, q('p') || '7d', { forcar: q('forcar') === '1' }))
    }
    if (acao === 'numeros') {
      const ate = q('ate') || new Date().toISOString(), de = q('de') || new Date(Date.now() - 30 * 86400e3).toISOString()
      return ok(await numeros(q('negocio'), de, ate))
    }
    return erro('ação desconhecida')
  } catch (e: any) { return erro(e.message, 500) }
}

export async function POST(req: Request) {
  if (!equipeOk(req)) return naoAutorizado()
  const b = await req.json().catch(() => ({}))
  const por = String(b.por || 'equipe')
  try {
    switch (b.acao) {
      case 'criar_negocio': {
        if (!b.nome || !b.dono_whatsapp) return erro('nome e WhatsApp do dono são obrigatórios')
        const n = await db.insere('negocios', {
          nome: b.nome, nicho: b.nicho || null, cidade: b.cidade || null, regiao: b.regiao || (b.cidade ? b.cidade + ' e região' : null),
          dono_nome: b.dono_nome || null, dono_whatsapp: foneDono(b.dono_whatsapp), plano: 'completa',   // 08/11: plano único (R$ 997); no banco fica 'completa' (o 'essencial' antigo vale igual)
          contexto: b.contexto || {}, marca: b.marca || {}, meta: metaSeguro(b.meta, null), verba_dia: b.verba_dia || null,
        })
        await db.evento('negocio_criado', n.id, { por })
        return ok(semChave(n))
      }
      case 'atualizar_negocio': {
        const campos: any = {}
        for (const k of ['nome', 'nicho', 'cidade', 'regiao', 'dono_nome', 'plano', 'status', 'contexto', 'marca', 'meta', 'verba_dia', 'aprovacao_equipe', 'ativa_sozinha', 'equipe_whatsapp']) if (k in b) campos[k] = b[k]
        if (b.dono_whatsapp) campos.dono_whatsapp = foneDono(b.dono_whatsapp)
        // 05/11: a conexão do WhatsApp (com a chave) não vem do painel: mantém a que está guardada
        if ('meta' in campos) { const atual = await db.um('negocios', { id: b.id }); campos.meta = metaSeguro(campos.meta, atual?.meta) }
        const atualizado = (await db.atualiza('negocios', { id: b.id }, campos))[0]
        // 22/11 (estrategia.ts): virou ativo pela tela: guarda o dia (conta o ciclo de 15 dias); quem já tinha, fica como estava
        if (campos.status === 'ativo' && atualizado) await import('@/lib/maia/estrategia').then(E => E.marcaAtivacao(atualizado)).catch(() => null)
        return ok(semChave(atualizado))
      }
      // 13/11 (resumo-semana.ts): o resumo dos últimos 7 dias de um negócio. Sem gerar: só a prévia do texto (não grava nem manda).
      // gerar: true cria a peça pra equipe aprovar (o mesmo da segunda 7h)
      // 13/11 (cobranca.ts): a parte administrativa. Cliente no CRM da escola, implantação e mensalidade pelo Asaas
      case 'cobranca_ligar': {
        const c = await import('@/lib/maia/cobranca')
        return ok(await c.ligaCliente(b.negocio_id, { documento: b.documento, email: b.email, nome: b.nome, projeto_id: b.projeto_id || null, por }))
      }
      case 'cobranca_implantacao': { const c = await import('@/lib/maia/cobranca'); return ok(await c.cobraImplantacao(b.negocio_id, { vence: String(b.vence || ''), valor: Number(b.valor) || undefined, por })) }
      case 'cobranca_assinatura': { const c = await import('@/lib/maia/cobranca'); return ok(await c.abreAssinatura(b.negocio_id, { primeira: String(b.primeira || ''), valor: Number(b.valor) || undefined, por })) }
      case 'cobranca_conferir': {
        const c = await import('@/lib/maia/cobranca')
        if (!b.negocio_id) return ok(await c.confereCobrancas())
        const n = await db.um('negocios', { id: b.negocio_id }); if (!n) return erro('negócio não existe')
        await c.confereNegocio(n); return ok(c.situacaoDo(await db.um('negocios', { id: n.id })))
      }
      case 'cobranca_simular_pagamento': {
        const c = await import('@/lib/maia/cobranca')
        const n = await db.um('negocios', { id: b.negocio_id }); if (!n) return erro('negócio não existe')
        await c.simulaPagamento(n, b.qual === 'implantacao' ? 'implantacao' : 'mensalidade'); await c.confereNegocio(n)
        return ok(c.situacaoDo(await db.um('negocios', { id: n.id })))
      }
      case 'resumo_semana': {
        const n = await db.um('negocios', { id: b.negocio_id })
        if (!n) return erro('negócio não existe')
        const rs = await import('@/lib/maia/resumo-semana')
        const ate = new Date(), de = new Date(ate.getTime() - 7 * 86400e3)
        if (b.gerar === true) { const g = await rs.geraResumoSemana(n, de, ate); return ok({ peca: g.peca, texto: g.peca.texto }) }
        const d = await rs.dadosDaSemana(n, de, ate)
        return ok({ texto: rs.textoResumo(n, d), dados: d })
      }
      // 13/11 (relatorios.ts): a análise dos anúncios (de 2 em 2 dias) e o relatório do mês. Sem gerar: só a prévia (não grava).
      //   analise_anuncios {negocio_id, gerar?, de?, ate?} · relatorio_mes {negocio_id, mes?: 'AAAA-MM', gerar?, aviso?, forcar?, ia?}
      //   rodar_relatorios {agora?} (a agenda; `agora` só no modo de teste) · pedido_dono {negocio_id, qual} (o que a ferramenta do WhatsApp devolve)
      case 'analise_anuncios': {
        const n = await db.um('negocios', { id: b.negocio_id })
        if (!n) return erro('negócio não existe')
        const rl = await import('@/lib/maia/relatorios'), C = await import('@/lib/maia/relatorios-conta')
        const agoraT = db.modo() === 'local' && b.agora && !isNaN(Date.parse(b.agora)) ? new Date(b.agora) : new Date()
        if (b.gerar === true) { const g = await rl.geraAnalise(n, { agora: agoraT, de: b.de, ate: b.ate }); return ok({ peca: g.peca, texto: g.peca.texto, dados: g.dados }) }
        const p = b.de && b.ate ? { de: String(b.de), ate: String(b.ate) } : await rl.periodoDaAnalise(n, agoraT)
        const d = await rl.dadosDaAnalise(n, p.de, p.ate, agoraT)
        return ok({ texto: C.textoAnalise(d), dados: d })
      }
      case 'relatorio_mes': {
        const n = await db.um('negocios', { id: b.negocio_id })
        if (!n) return erro('negócio não existe')
        const rl = await import('@/lib/maia/relatorios'), C = await import('@/lib/maia/relatorios-conta')
        const mes = /^\d{4}-\d{2}$/.test(String(b.mes || '')) ? String(b.mes) : rl.mesAnteriorDe(new Date())
        if (b.aviso === true) return ok(await rl.geraAvisoMes(n, mes))
        if (b.gerar === true) return ok(await rl.geraRelatorioMes(n, mes, { forcar: !!b.forcar, ia: b.ia === true ? true : b.ia === false ? false : undefined }))
        const d = await rl.dadosDoMes(n, mes), c = await rl.conclusoesDoMes(n, d, b.ia === true)
        return ok({ dados: d, conclusoes: c, texto: C.textoRelatorioWhats(d, c), aviso: C.textoAviso(d, C.tomDoMes(d)), tom: C.tomDoMes(d), projecao: C.projecao(d), html: C.htmlRelatorio(d, c, { gerado_em: new Date().toISOString(), imagens: await rl.imagensDoRelatorio(d, true) }) })
      }
      case 'rodar_relatorios': {
        const { rotinaRelatorios } = await import('@/lib/maia/relatorios')
        return ok(await rotinaRelatorios({ agora: db.modo() === 'local' && b.agora && !isNaN(Date.parse(b.agora)) ? new Date(b.agora) : undefined, forcar: db.modo() === 'local' && !!b.forcar }))
      }
      case 'pedido_dono': {
        const n = await db.um('negocios', { id: b.negocio_id })
        if (!n) return erro('negócio não existe')
        const { pedidoDoDono } = await import('@/lib/maia/relatorios')
        return ok(await pedidoDoDono(n, b.qual === 'relatorio_mes' ? 'relatorio_mes' : 'analise'))
      }
      // 13/11 (ligar.ts): a equipe conferiu (no botão de um anúncio de teste) que o número do WhatsApp dos anúncios é o certo.
      // numero (opcional) grava em contexto.whatsapp, o número que vai no anúncio quando o WhatsApp do negócio ainda não conectou
      case 'conferir_whatsapp': {
        const n = await db.um('negocios', { id: b.negocio_id })
        if (!n) return erro('negócio não existe')
        const { numeroDosAnuncios } = await import('@/lib/maia/ligar')
        const campos: any = {}
        let ctx = n.contexto || {}
        if (b.numero !== undefined) {
          let num = fone(String(b.numero || ''))
          if (num && !num.startsWith('55')) num = '55' + num
          if (num && !/^55\d{10,11}$/.test(num)) return erro('número estranho: manda com DDD (ex.: 51 99999-9999)')
          ctx = { ...ctx }; if (num) ctx.whatsapp = num; else delete ctx.whatsapp
          campos.contexto = ctx
        }
        const numero = numeroDosAnuncios({ ...n, contexto: ctx })
        const meta: any = { ...(n.meta || {}) }
        if (b.conferido === false) delete meta.whatsapp_conferido
        else { if (!numero) return erro('falta o número do WhatsApp dos anúncios'); meta.whatsapp_conferido = { numero, em: new Date().toISOString(), por } }
        campos.meta = meta
        const [atual] = await db.atualiza('negocios', { id: n.id }, campos)
        await db.evento('whatsapp_conferido', n.id, { por, numero, conferido: b.conferido !== false })
        return ok(semChave(atual))
      }
      // 08/11 (teste completo, 8b): o logo do negócio (vai na barra da arte e no cartão final do vídeo)
      case 'subir_logo': {
        const n = await db.um('negocios', { id: b.negocio_id })
        if (!n) return erro('negócio não existe')
        const mime = String(b.mime || '')
        if (!/^image\/(png|jpeg|webp)$/.test(mime) || !b.arquivo_b64) return erro('manda o logo em PNG, JPG ou WEBP')
        const buf = Buffer.from(String(b.arquivo_b64), 'base64')
        if (buf.length > 5 * 1024 * 1024) return erro('logo grande demais (máx. 5 MB)')
        const caminho = await db.sobe(`${n.id}/marca/logo-${Date.now().toString(36)}.${mime.split('/')[1].replace('jpeg', 'jpg')}`, buf, mime)
        const [atual] = await db.atualiza('negocios', { id: n.id }, { marca: { ...(n.marca || {}), logo_path: caminho } })
        await db.evento('logo_novo', n.id, { por })
        return ok(semChave(atual))
      }
      // 13/11 (material.ts): arquivos do cliente. Pequeno (até ~4 MB) vem em base64; grande vai direto pro armazenamento
      // (material_envio devolve o link; depois material_registrar com o mesmo caminho). A implantação (importar.mjs) usa os dois
      case 'material_subir': {
        const n = await db.um('negocios', { id: b.negocio_id })
        if (!n) return erro('negócio não existe')
        if (!b.arquivo_b64) return erro('falta o arquivo')
        const m = await import('@/lib/maia/material')
        return ok(await m.sobeMidia(n, { buf: Buffer.from(String(b.arquivo_b64), 'base64'), mime: b.mime, nome: b.nome || null, legenda: b.legenda || null, por }))
      }
      case 'material_envio': {
        const n = await db.um('negocios', { id: b.negocio_id })
        if (!n) return erro('negócio não existe')
        const m = await import('@/lib/maia/material')
        return ok(await m.linkDeEnvio(n, b.mime))
      }
      case 'material_registrar': {
        const n = await db.um('negocios', { id: b.negocio_id })
        if (!n) return erro('negócio não existe')
        const m = await import('@/lib/maia/material')
        return ok(await m.registraMidia(n, { caminho: b.caminho, mime: b.mime, nome: b.nome || null, legenda: b.legenda || null, por }))
      }
      case 'material_nao_usar': { const m = await import('@/lib/maia/material'); return ok(await m.marcaNaoUsar(b.midia_id, b.nao !== false, por)) }
      case 'material_pauta': {
        const n = await db.um('negocios', { id: b.negocio_id })
        if (!n) return erro('negócio não existe')
        const m = await import('@/lib/maia/material')
        const lote = ['inicio', 'meio', 'implantacao'].includes(b.lote) ? b.lote : 'implantacao'
        return ok(await m.pedePauta(n, { lote, por }))
      }
      // 30/11 (pauta-semana.ts): a PAUTA DE GRAVAÇÃO na mão. pauta_semana {negocio_id, semana?: 'proxima' | 'esta', previa?, forcar?}
      //   'esta' = a pauta curta extra, só dos dias de post que ainda vêm nesta semana. previa: só devolve o texto, não manda nem grava
      //   Não precisa do meta.manha.pauta (a rotina é que precisa), só da página + Instagram ligados
      case 'pauta_semana': {
        const n = await db.um('negocios', { id: b.negocio_id })
        if (!n) return erro('negócio não existe')
        const P = await import('@/lib/maia/pauta-semana')
        return ok(await P.pautaDaSemana(n, { semana: b.semana === 'esta' ? 'esta' : 'proxima', previa: b.previa === true, forcar: b.forcar === true, por }))
      }
      // 01/12: a pauta da semana espera a equipe: aprovar (manda o link pra loja), editar os itens, refazer (IA de novo) ou descartar
      case 'pauta_aprovar': { const P = await import('@/lib/maia/pauta-semana'); return ok(await P.equipeAprovaPauta(b.pauta_id, por)) }
      case 'pauta_editar': { const P = await import('@/lib/maia/pauta-semana'); return ok(await P.equipeEditaPauta(b.pauta_id, Array.isArray(b.itens) ? b.itens : [], por)) }
      case 'pauta_refazer': { const P = await import('@/lib/maia/pauta-semana'); return ok(await P.refazPauta(b.pauta_id, por, String(b.nota || ''))) }
      case 'pauta_descartar': { const P = await import('@/lib/maia/pauta-semana'); return ok(await P.descartaPauta(b.pauta_id, por)) }
      // 01/12: o pedido de material por performance (material.ts): o mesmo caminho, e "pedir agora" na mão
      case 'pedido_aprovar': { const M = await import('@/lib/maia/material'); return ok(await M.equipeAprovaPedido(b.pauta_id, por)) }
      case 'pedido_editar': { const M = await import('@/lib/maia/material'); return ok(await M.equipeEditaPedido(b.pauta_id, Array.isArray(b.itens) ? b.itens : [], por)) }
      case 'pedido_refazer': { const M = await import('@/lib/maia/material'); return ok(await M.refazPedido(b.pauta_id, por, String(b.nota || ''))) }
      case 'pedido_descartar': { const M = await import('@/lib/maia/material'); return ok(await M.descartaPedido(b.pauta_id, por)) }
      case 'pedido_agora': {
        const n = await db.um('negocios', { id: b.negocio_id })
        if (!n) return erro('negócio não existe')
        const M = await import('@/lib/maia/material')
        return ok(await M.pedidoPerformanceAgora(n, por))
      }
      // 30/11 (pedido-boloes.ts): o pedido dos bolões do dia na mão (forcar: manda agora, mesmo fora das 7h45)
      case 'pedido_boloes': {
        const n = await db.um('negocios', { id: b.negocio_id })
        if (!n) return erro('negócio não existe')
        const P = await import('@/lib/maia/pedido-boloes')
        if (b.previa === true) return ok({ texto: P.textoPedido(n), lembrete: P.textoLembrete(n), destinos: P.destinosDoPedido(n).map(t => '…' + t.slice(-4)) })
        return ok(await P.pedidoBoloes(n, new Date(), { forcar: true }))
      }
      // 14/11 (recado.ts): o RECADO PRA BASE. base_importar {negocio_id, texto, incluir?, etiquetas?} · base_contato {negocio_id, id, optout?, etiquetas?, apagar?}
      //   base_config {negocio_id, custo_msg?, lote?} · recado_criar {negocio_id, pedido, etiquetas?, midia_id?, quando?, titulo?}
      //   recado_aprovar {recado_id} · recado_ajustar {recado_id, nota} · recado_editar {recado_id, texto?, titulo?, etiquetas?, quando?}
      //   recado_cancelar {recado_id} · recado_meta {recado_id} (pedir o modelo de novo) · recado_meta_simular {recado_id, status} (só teste)
      //   recado_rodar {relogio?} (o envio agora; relogio só no modo de teste)
      case 'base_importar': case 'base_contato': case 'base_config': case 'recado_criar': {
        const R = await import('@/lib/maia/recado')
        const n = await db.um('negocios', { id: b.negocio_id })
        if (!n) return erro('negócio não existe')
        if (b.acao === 'base_importar') return ok(await R.importaBase(n, { texto: String(b.texto || ''), incluir: b.incluir === 'compraram' || b.incluir === 'todos' ? b.incluir : null, etiquetas: b.etiquetas || null, origem: 'importado', por }))
        if (b.acao === 'base_contato') return ok(await R.mudaContato(n, String(b.id || ''), { optout: b.optout, etiquetas: b.etiquetas, apagar: b.apagar === true }, por))
        if (b.acao === 'base_config') {
          const rc: any = { ...(n.meta?.recado || {}) }
          if (b.custo_msg !== undefined) { const v = Number(String(b.custo_msg).replace(',', '.')); if (!(v > 0 && v < 10)) return erro('custo por mensagem inválido'); rc.custo_msg = v }
          if (b.lote !== undefined) { const v = Math.round(Number(b.lote)); if (!(v >= 10 && v <= 1000)) return erro('lote entre 10 e 1000'); rc.lote = v }
          await db.atualiza('negocios', { id: n.id }, { meta: { ...(n.meta || {}), recado: rc } })
          return ok({ ok: true, recado: rc })
        }
        return ok(await R.criaRecado(n, { pedido: String(b.pedido || ''), etiquetas: b.etiquetas || null, midia_id: b.midia_id || null, quando: b.quando || null, titulo: b.titulo || null, por }))
      }
      case 'recado_aprovar': { const R = await import('@/lib/maia/recado'); return ok(await R.equipeAprovaRecado(b.recado_id, por)) }
      case 'recado_ajustar': { const R = await import('@/lib/maia/recado'); return ok(await R.equipeAjustaRecado(b.recado_id, String(b.nota || ''), por)) }
      case 'recado_editar': { const R = await import('@/lib/maia/recado'); return ok(await R.equipeEditaRecado(b.recado_id, { texto: b.texto, titulo: b.titulo, etiquetas: b.etiquetas, quando: b.quando }, por)) }
      case 'recado_cancelar': { const R = await import('@/lib/maia/recado'); return ok(await R.cancelaRecado(b.recado_id, por)) }
      case 'recado_meta': { const R = await import('@/lib/maia/recado'); return ok(await R.pedeModeloDeNovo(b.recado_id, por)) }
      case 'recado_meta_simular': { const R = await import('@/lib/maia/recado'); return ok(await R.statusMetaSimulado(b.recado_id, b.status === 'REJECTED' ? 'REJECTED' : b.status === 'PENDING' ? 'PENDING' : 'APPROVED', b.motivo)) }
      case 'recado_rodar': {
        const R = await import('@/lib/maia/recado')
        return ok(await R.rotinaRecados(db.modo() === 'local' && b.relogio && !isNaN(Date.parse(b.relogio)) ? new Date(b.relogio) : new Date()))
      }
      // 22/11 (estrategia.ts): o CICLO DE ESTRATÉGIA DE 15 DIAS. estrategia_gerar {negocio_id, relogio?} (proposta agora: consulta o
      //   calendário; relogio só no modo de teste) · estrategia_aprovar {estrategia_id} (vai pro dono) · estrategia_editar {estrategia_id, texto}
      //   estrategia_cancelar {estrategia_id, nota?} · calendario_data {negocio_id, nome, dia, antecedencia_dias?, porque?} · calendario_tirar {negocio_id, indice}
      case 'estrategia_gerar': case 'calendario_data': case 'calendario_tirar': {
        const E = await import('@/lib/maia/estrategia')
        const n = await db.um('negocios', { id: b.negocio_id })
        if (!n) return erro('negócio não existe')
        if (b.acao === 'calendario_data') { const r = await E.adicionaData(n, { nome: b.nome, dia: b.dia, antecedencia_dias: b.antecedencia_dias === '' || b.antecedencia_dias == null ? null : Number(b.antecedencia_dias), porque: b.porque || null, ate: b.ate || null }, por); return r.ok ? ok(r) : erro(r.erro || 'não deu') }
        if (b.acao === 'calendario_tirar') { const r = await E.tiraData(n, Number(b.indice), por); return r.ok ? ok(r) : erro(r.erro || 'não deu') }
        const agora = db.modo() === 'local' && b.relogio && !isNaN(Date.parse(b.relogio)) ? new Date(b.relogio) : new Date()
        const r: any = await E.propoeEstrategia(n, { agora, motivo: b.motivo === 'inicial' ? 'inicial' : 'pedido', por, forcar: true })
        return ok({ ok: true, id: r.estrategia?.id, texto: r.texto })
      }
      case 'estrategia_aprovar': { const E = await import('@/lib/maia/estrategia'); return ok(await E.equipeAprovaEstrategia(b.estrategia_id, por)) }
      case 'estrategia_editar': { const E = await import('@/lib/maia/estrategia'); return ok(await E.equipeEditaEstrategia(b.estrategia_id, String(b.texto || ''), por)) }
      case 'estrategia_cancelar': { const E = await import('@/lib/maia/estrategia'); return ok(await E.cancelaEstrategia(b.estrategia_id, por, b.nota)) }
      case 'gerar_anuncios': return ok(await geraAnuncios(await db.um('negocios', { id: b.negocio_id }), { quantidade: b.quantidade, tema: b.tema, midia_ids: b.midia_ids }))
      case 'aprovar_peca': return ok(await equipeAprova(b.peca_id, por))
      case 'ajustar_peca': if (!b.nota) return erro('escreve o ajuste'); return ok(await equipeAjuste(b.peca_id, b.nota, por))
      case 'descartar_peca': return ok(await descarta(b.peca_id, por))
      case 'pedir_joinha': await pedeJoinha(b.negocio_id); return ok({ ok: true })
      case 'criar_campanha': return ok(await criaCampanhaPausada(b.negocio_id, { peca_ids: b.peca_ids, verba_dia: b.verba_dia, raio_km: b.raio_km, idade_min: b.idade_min, idade_max: b.idade_max, objetivo: b.objetivo === 'vendas' ? 'vendas' : b.objetivo === 'leads' ? 'leads' : null, destino: b.destino === 'whatsapp' ? 'whatsapp' : null, por }))
      case 'adicionar_na_campanha': return ok(await adicionaNaCampanha(b.campanha_id, { peca_ids: b.peca_ids, por }))   // 02/12: anúncio novo numa campanha que já existe
      case 'ativar_campanha': return ok(await ativa(b.campanha_id, por))
      // 12/11 (limites.ts): o retrato dos tetos de um negócio (verba, IA do dia, contatos novos na hora). Só leitura
      case 'limites': {
        const n = await db.um('negocios', { id: b.negocio_id })
        if (!n) return erro('negócio não existe')
        const { limitesDoNegocio } = await import('@/lib/maia/limites')
        return ok(await limitesDoNegocio(n))
      }
      case 'pausar_campanha': return ok(await pausa(b.campanha_id, por))
      // 15/12 (Guto, Zart: '10 km de Estrela'): muda o raio da campanha na Meta. Abaixo de 17 km vira um ponto no centro da cidade
      case 'mudar_raio': { const { mudaRaioCampanha } = await import('@/lib/maia/meta'); if (!b.campanha_id || !b.raio_km) return erro('falta a campanha ou o raio'); return ok(await mudaRaioCampanha(String(b.campanha_id), Number(b.raio_km), por)) }
      // 15/12 (Zart): manda UM cartão de Pix de teste (botão Copiar código Pix) numa conversa com janela aberta. {conversa_id, valor}
      case 'teste_pix_cartao': {
        const cv = b.conversa_id ? await db.um('conversas', { id: String(b.conversa_id) }) : null
        if (!cv) return erro('conversa não existe', 404)
        const P = await import('@/lib/maia/pix'); const neg = await db.um('negocios', { id: cv.negocio_id }); const pag = P.paginaPixDo(neg)
        if (!pag) return erro('negócio sem página de Pix')
        const { mandaPixCliente } = await import('@/lib/maia/canal')
        return ok(await mandaPixCliente(cv, P.cartaoPix(pag, Number(b.valor) || 1, String(b.item || 'Teste do Pix'))))
      }
      // 09/12 (Guto, Zart): pausa ou liga UM anúncio de uma campanha do negócio, na hora (meta.ts, mudaStatusAnuncio: confere o dono do
      // anúncio e lê de volta a situação na Meta). {negocio_id, ad_id, status: 'PAUSED'|'ACTIVE'}
      case 'anuncio_status': {
        if (!b.negocio_id || !b.ad_id) return erro('falta o negócio ou o anúncio')
        const st = b.status === 'ACTIVE' ? 'ACTIVE' : b.status === 'PAUSED' ? 'PAUSED' : null
        if (!st) return erro('status tem que ser PAUSED ou ACTIVE')
        return ok(await mudaStatusAnuncio(String(b.negocio_id), String(b.ad_id), st, por))
      }
      // 09/12: a ordem fica na fila e a rotina de hora em hora executa (o mesmo que dá pra gravar direto no banco, evento ordem_anuncio)
      case 'ordem_anuncio': {
        if (!b.negocio_id) return erro('falta o negócio')
        return ok(await enfileiraOrdem(String(b.negocio_id), { ad_id: b.ad_id || undefined, campanha_id: b.campanha_id || undefined, status: b.status === 'ACTIVE' ? 'ACTIVE' : 'PAUSED', por, nome: b.nome || undefined, motivo: b.motivo || undefined }))
      }
      case 'lead_novo': return ok(await novoLead(b.negocio_id, { nome: b.nome, telefone: b.telefone, origem: b.origem || 'outro', produto: b.produto }, 'equipe'))
      case 'lead_etapa': { const l = await db.um('leads', { id: b.lead_id }); return ok(await mudaEtapa(l, b.etapa as Etapa, 'equipe', { valor: b.valor, produto: b.produto })) }
      case 'lead_ganho': { const l = await db.um('leads', { id: b.lead_id }); return ok(await ganhou(l, b.valor, b.produto, 'equipe')) }
      case 'lead_perdido': { const l = await db.um('leads', { id: b.lead_id }); return ok(await perdeu(l, b.motivo || 'sem motivo', 'equipe')) }
      // 17/12 (Resolve): manda de novo pra equipe o pedido de aprovação dos stories de hoje (o lote mais novo ainda não postado)
      case 'reenviar_stories': {
        const neg = await db.um('negocios', { id: b.negocio_id }); if (!neg) return erro('negócio não existe', 404)
        const hoje = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10)
        const lotes = (await db.lista('eventos', { negocio_id: neg.id, tipo: 'story_lote' }, { ordem: 'criado_em', desc: true, limite: 10 })).filter((e: any) => e.detalhe?.data === hoje && !['postado', 'postando', 'repetido', 'vencido', 'recusado'].includes(e.detalhe?.status))
        const ev = lotes.find((e: any) => !b.lote || e.detalhe?.lote === b.lote)
        if (!ev) return erro('sem lote de stories de hoje pra reenviar', 404)
        const imgs = (ev.detalhe.imgs || []).map((im: any) => ({ ...im, ja_mostrada: false }))
        const { pedeAprovacao } = await import('@/lib/maia/stories')
        return ok(await pedeAprovacao(neg, { ...ev, detalhe: { ...ev.detalhe, imgs } }))
      }
      // 18/12: continua agora os lotes de stories de hoje que pararam no meio (o mesmo que a rotina de hora em hora faz)
      case 'continuar_stories': {
        const { continuaLotesParados } = await import('@/lib/maia/stories')
        return ok(await continuaLotesParados(b.negocio_id ? String(b.negocio_id) : undefined))
      }
      // 01/01: apaga um story que já saiu (lote + título da imagem)
      case 'apagar_story': {
        if (!b.negocio_id || !b.lote || !b.titulo) return erro('falta o negócio, o lote ou o título')
        const { apagaStory } = await import('@/lib/maia/social')
        return ok(await apagaStory(String(b.negocio_id), b.lote, String(b.titulo), por))
      }
      case 'mandar_ao_dono': {
        const neg = await db.um('negocios', { id: b.negocio_id }); const cv = await conversaDoDono(neg)
        return ok(await mandaTexto(cv, String(b.texto || ''), 'equipe'))
      }
      // 07/11 (piloto): a equipe responde o cliente pelo WhatsApp do negócio. Depois de 24 h vai pelo modelo maia_resposta (fila)
      case 'mandar_ao_cliente': {
        const cv = await db.um('conversas', { id: b.conversa_id })
        if (!cv || cv.canal !== 'cliente') return erro('conversa de cliente não existe')
        if (b.negocio_id && cv.negocio_id !== b.negocio_id) return erro('essa conversa é de outro negócio')
        const t = String(b.texto || '').trim()
        if (!t) return erro('escreve a mensagem')
        const { mandaRespostaCliente } = await import('@/lib/maia/canal')
        const r = await mandaRespostaCliente(cv, t, 'equipe')
        // a equipe respondeu: a pergunta que esperava o dono não precisa mais de lembrete
        if (cv.lead_id) await db.insere('lead_eventos', { negocio_id: cv.negocio_id, lead_id: cv.lead_id, tipo: 'pergunta_respondida', autor: 'equipe', detalhe: { como: r.como } })
        return ok(r)
      }
      // 07/11 (piloto): assumir anota quando (a conversa volta pra Maia sozinha depois de 24 h sem o dono/equipe falar)
      // 07/11 (piloto, LGPD): apaga os dados de um contato SÓ do negócio dele (conversa, mensagens, funil, mídias). Pede confirmar: true
      case 'apagar_contato': {
        if (!b.negocio_id) return erro('falta o negócio')
        if (b.confirmar !== true) return erro('confirma o pedido (confirmar: true)')
        const { apagaContato } = await import('@/lib/maia/lgpd')
        return ok(await apagaContato(String(b.negocio_id), { conversa_id: b.conversa_id || null, lead_id: b.lead_id || null }, por))
      }
      case 'assumir': { const [c] = await db.atualiza('conversas', { id: b.conversa_id }, { modo: 'humano' }); if (c) await db.evento('modo_humano', c.negocio_id, { conversa_id: c.id, por }); return ok(c) }
      case 'devolver': { const [c] = await db.atualiza('conversas', { id: b.conversa_id }, { modo: 'ia' }); if (c) await db.evento('conversa_devolvida', c.negocio_id, { conversa_id: c.id, motivo: 'painel', por }); return ok(c) }
      // só no modo de teste: faz de conta que a conversa foi assumida há 25 h
      case 'teste_humano_antigo': {
        if (db.modo() !== 'local') return erro('só no modo de teste')
        const antes = new Date(Date.now() - 25 * 3600e3).toISOString()
        for (const e of (await db.lista('eventos', { tipo: 'modo_humano' })).filter(e => e.detalhe?.conversa_id === b.conversa_id)) await db.atualiza('eventos', { id: e.id }, { criado_em: antes })
        for (const m of (await db.lista('msgs', { conversa_id: b.conversa_id })).filter(m => m.autor === 'dono' || m.autor === 'equipe')) await db.atualiza('msgs', { id: m.id }, { criado_em: antes })
        return ok({ ok: true })
      }
      // 13/11 (pendencias.ts): a equipe aprova (ou não) o pedido de verba do dono e o recado de problema técnico pro dono
      case 'verba_decidir': {
        const { decideVerba } = await import('@/lib/maia/pendencias')
        try { return ok(await decideVerba(String(b.id || ''), b.aprova === true, por, b.motivo ? String(b.motivo).slice(0, 200) : null)) } catch (e: any) { return erro(e.message) }
      }
      case 'aviso_dono_decidir': {
        const { decideAvisoDono } = await import('@/lib/maia/pendencias')
        try { return ok(await decideAvisoDono(String(b.id || ''), b.aprova === true, por, b.texto ? String(b.texto).slice(0, 1000) : null)) } catch (e: any) { return erro(e.message) }
      }
      // 08/12 (pendencias.ts): a equipe resolveu por fora o pedido que o dono passou (aí a Maia não avisa de novo em 24 h)
      case 'pedido_equipe_resolvido': {
        const { resolvePedidoEquipe } = await import('@/lib/maia/pendencias')
        try { return ok(await resolvePedidoEquipe(String(b.id || ''), por)) } catch (e: any) { return erro(e.message) }
      }
      // 13/11, só no modo de teste: o dono respondeu o cliente direto pelo celular (o eco do webhook); um problema técnico;
      // e deixar velhos os eventos (passagem pro dono, cobrança) pra testar a cobrança de 1 h e do dia seguinte
      case 'teste_eco_dono': {
        if (db.modo() !== 'local') return erro('só no modo de teste')
        const n = await db.um('negocios', { id: b.negocio_id }); if (!n) return erro('negócio não existe', 404)
        const { ecoDoDono } = await import('@/lib/maia/humano')
        return ok(await ecoDoDono(n, { to: String(b.telefone), id: 'eco-' + Date.now(), texto: String(b.texto || 'ok') }))
      }
      case 'teste_problema_tecnico': {
        if (db.modo() !== 'local') return erro('só no modo de teste')
        const n = await db.um('negocios', { id: b.negocio_id }); if (!n) return erro('negócio não existe', 404)
        const { problemaTecnico } = await import('@/lib/maia/pendencias')
        return ok(await problemaTecnico(n, { tipo: String(b.tipo || 'teste'), equipe: String(b.equipe || 'teste'), dono: String(b.dono || 'teste') }))
      }
      case 'teste_eventos_antigos': {
        if (db.modo() !== 'local') return erro('só no modo de teste')
        const antes = new Date(Date.now() - (Number(b.horas) || 2) * 3600e3).toISOString()
        const evs = (await db.lista('eventos', { negocio_id: b.negocio_id })).filter(e => (b.tipos || []).includes(e.tipo))
        for (const e of evs) await db.atualiza('eventos', { id: e.id }, { criado_em: antes })
        return ok({ eventos: evs.length })
      }
      // só no modo de teste: faz as perguntas pro dono ficarem velhas (h horas)
      case 'teste_pergunta_antiga': {
        if (db.modo() !== 'local') return erro('só no modo de teste')
        const antes = new Date(Date.now() - (Number(b.horas) || 4) * 3600e3).toISOString()
        const ps = (await db.lista('lead_eventos', { negocio_id: b.negocio_id, tipo: 'pergunta_cliente' }))
        for (const e of ps) await db.atualiza('lead_eventos', { id: e.id }, { criado_em: antes })
        return ok({ perguntas: ps.length })
      }
      case 'simular_dono': {
        const arquivo = b.arquivo_b64 ? { buf: Buffer.from(b.arquivo_b64, 'base64'), mime: b.mime || 'image/jpeg', legenda: b.legenda } : undefined
        return ok(await comoDono(b.negocio_id, { texto: b.texto, arquivo, reacao: b.reacao, botao: b.botao && b.botao.id ? { id: String(b.botao.id), titulo: String(b.botao.titulo || '') } : undefined }))
      }
      case 'simular_cliente': {
        // 07/11 (piloto): áudio ou foto do cliente simulado (arquivo_b64 + mime). `simulado` (transcrição/descrição de mentira) só vale no modo de teste
        const arquivo = b.arquivo_b64 ? { buf: Buffer.from(b.arquivo_b64, 'base64'), mime: b.mime || 'image/jpeg', legenda: b.legenda, simulado: b.simulado || null } : undefined
        return ok(await comoCliente(b.negocio_id, { telefone: b.telefone || '5500011112222', nome: b.nome, texto: b.texto || '', anuncio: b.anuncio || (b.origem === 'anuncio' ? 'simulado' : null), ctwa_clid: b.ctwa_clid ? String(b.ctwa_clid) : null, arquivo,
          // 08/11: esperar: true = a espera de 12 s do webhook de verdade (junta as mensagens picadas numa resposta só)
          esperar_ms: b.esperar === true ? ESPERA_WEBHOOK_MS : Number(b.esperar) > 0 ? Math.min(Number(b.esperar), 30000) : null }))
      }
      // 27/11 (historico.ts): o histórico do app WhatsApp Business na coexistência.
      //   inscrever_webhooks_historico → inscreve o app nos campos history, smb_message_echoes, smb_app_state_sync (e account_update),
      //     lendo os campos atuais e mandando a união (nunca tira campo). conferir_webhooks_historico → só lê.
      //   pedir_historico {negocio_id} → contatos e depois mensagens (smb_app_data). Uma vez só, até 24 h depois da conexão
      case 'inscrever_webhooks_historico': { const H = await import('@/lib/maia/historico'); const r = await H.garanteInscricaoApp(); return r.ok ? ok(r) : Response.json(r, { status: 400 }) }
      case 'conferir_webhooks_historico': { const H = await import('@/lib/maia/historico'); const r = await H.confereInscricaoApp(); return r.ok ? ok(r) : Response.json(r, { status: 400 }) }
      case 'pedir_historico': {
        if (!b.negocio_id) return erro('falta o negocio_id')
        const H = await import('@/lib/maia/historico')
        // o relógio só pode ser trocado no modo de teste (pra conferir a regra das 24 h)
        const agoraT = db.modo() === 'local' && b.agora && !isNaN(Date.parse(b.agora)) ? new Date(b.agora) : new Date()
        // antes de pedir, garante que o app recebe os campos do histórico: sem isso a Meta manda e ninguém guarda
        if (db.modo() !== 'local') {
          const insc: any = await H.garanteInscricaoApp()
          if (!insc.ok) return Response.json({ ok: false, erro: 'não pedi o histórico: o recebimento não ficou ligado. ' + (insc.erro || '') }, { status: 400 })
        }
        const r = await H.pedeHistorico(String(b.negocio_id), agoraT)
        if (r.ok) await db.evento('historico_pedido_por', String(b.negocio_id), { por })
        return r.ok ? ok(r) : Response.json(r, { status: 400 })
      }
      // 10/12 (capi-site.ts): manda um Lead de TESTE pro pixel do site do negócio, com o código do Gerenciador de Eventos
      // (aba Testar eventos). Não precisa do atendimento ligado; não conta pra campanha. Devolve se a Meta recebeu.
      case 'capi_site_teste': {
        const n = await db.um('negocios', { id: String(b.negocio_id || '') })
        if (!n) return erro('negócio não existe', 404)
        const codigo = String(b.codigo || '').trim()
        if (!/^TEST\w+$/i.test(codigo)) return erro('manda o código de teste do Gerenciador de Eventos (começa com TEST)', 400)
        const { enviaSite } = await import('@/lib/maia/capi-site')
        const r = await enviaSite(n, { id: 'teste-' + Date.now(), telefone: '' }, { nome: 'Lead', event_id: 'teste-' + Date.now(), teste: codigo })
        return r.ok ? ok(r) : Response.json(r, { status: 400 })
      }
      // 23/12 (Zart e Fachini): manda pra Meta as vendas marcadas nos últimos 7 dias que ainda não foram (a Meta recusa mais antigas).
      // Só quem veio de anúncio; quem já foi não vai de novo (event_id). Sem confirmar: true só lista, não manda nada.
      case 'capi_vendas_recentes': {
        const n = await db.um('negocios', { id: String(b.negocio_id || '') })
        if (!n) return erro('negócio não existe', 404)
        const { vendaNaMeta, ultimoClique } = await import('@/lib/maia/conversoes')
        const { vendaNoPixel } = await import('@/lib/maia/capi-site')
        const limite = Date.now() - 7 * 864e5 + 36e5
        const vendas = (await db.lista('lead_eventos', { negocio_id: n.id, tipo: 'ganho' }, { ordem: 'criado_em' })).filter(e => Date.parse(e.criado_em) > limite && Number(e.valor) > 0)
        const saida: any[] = []
        for (const e of vendas) {
          const lead = await db.um('leads', { id: e.lead_id })
          if (!lead || lead.etapa !== 'ganho') { saida.push({ lead_id: e.lead_id, valor: e.valor, pulou: 'não está mais como venda' }); continue }
          if (!b.confirmar) { saida.push({ lead_id: e.lead_id, valor: e.valor, em: e.criado_em, whatsapp: !!(await ultimoClique(lead.id)) }); continue }
          // a última venda do cliente usa o ganho_em do lead: o mesmo event_id do envio automático
          const quando = Math.abs(Date.parse(lead.ganho_em) - Date.parse(e.criado_em)) < 60e3 ? lead.ganho_em : e.criado_em
          const l = { ...lead, ganho_em: quando }
          saida.push({ lead_id: e.lead_id, valor: e.valor, em: quando, whatsapp: await vendaNaMeta(l, e.valor), site: await vendaNoPixel(l, e.valor) })
        }
        if (b.confirmar) await db.evento('capi_vendas_recentes', n.id, { por: b.por || null, vendas: saida.length })
        return ok({ ok: true, vendas: saida })
      }
      // 05/11 (Tech Provider): o link que o dono abre pra conectar o WhatsApp do negócio
      case 'link_conectar': {
        const { assinaLink } = await import('@/lib/maia/conectar')
        const base = process.env.MAIA_URL_PUBLICA || new URL(req.url).origin
        return ok({ link: `${base}/maia/conectar?n=${b.negocio_id}&t=${assinaLink(b.negocio_id)}`, vale_dias: 14 })
      }
      // 07/11: o painel do dono. O link mágico (vale 30 dias) e o "trocar link", que invalida todos os links antigos desse negócio
      case 'link_painel_dono': {
        // 10/12: o link FIXO (carreiranodigital.com/painel/<nome>-<código>), que não vence. "Trocar link" invalida e gera outro
        const { linkPainel, garanteLinkFixo } = await import('@/lib/maia/painel-dono')
        const n0 = await db.um('negocios', { id: b.negocio_id })
        if (!n0) return erro('negócio não existe')
        const n = await garanteLinkFixo(n0)
        return ok({ link: linkPainel(n, process.env.MAIA_URL_PUBLICA || new URL(req.url).origin), fixo: true })
      }
      case 'painel_dono_revogar': {
        const { revogaLinks, linkPainel, garanteLinkFixo } = await import('@/lib/maia/painel-dono')
        const n = await garanteLinkFixo(await revogaLinks(b.negocio_id, por))
        return ok({ revogado: true, versao: n.meta.painel_versao, link: linkPainel(n, process.env.MAIA_URL_PUBLICA || new URL(req.url).origin), fixo: true })
      }
      // liga ou desliga o atendimento dos clientes pelo WhatsApp do negócio (começa desligado depois de conectar)
      case 'atendimento_clientes': {
        const n = await db.um('negocios', { id: b.negocio_id })
        if (!n) return erro('negócio não existe')
        if (b.ligado && !n.wa_phone_id) return erro('o WhatsApp desse negócio ainda não foi conectado')
        await db.atualiza('negocios', { id: n.id }, { meta: { ...(n.meta || {}), wa: { ...(n.meta?.wa || {}), atende: !!b.ligado } } })
        await db.evento(b.ligado ? 'atendimento_ligado' : 'atendimento_desligado', n.id, { por: b.por || null })
        return ok({ atende: !!b.ligado, chave_geral: process.env.MAIA_CLIENTES_LIGADO === '1' })
      }
      // 07/11 (piloto): o jeito de atender os clientes do negócio (fica em meta.atendimento; sem coluna nova)
      case 'config_atendimento': {
        const n = await db.um('negocios', { id: b.negocio_id })
        if (!n) return erro('negócio não existe')
        const { tomValido } = await import('@/lib/maia/tom')
        const at: any = { ...(n.meta?.atendimento || {}) }
        if (b.tom) at.tom = tomValido(b.tom)
        if (b.privacidade) { const { privacidadeValida } = await import('@/lib/maia/lgpd'); at.privacidade = privacidadeValida(b.privacidade) }
        if (b.guarda_meses !== undefined) { const g = Math.round(Number(b.guarda_meses)); if (g >= 1 && g <= 60) at.guarda_meses = g; else delete at.guarda_meses }
        // 08/11 (teste completo): os dias que o negócio abre (0 = domingo … 6 = sábado). Sem isso a Maia lê do horário da base
        if (b.dias !== undefined) { const d = Array.isArray(b.dias) ? [...new Set(b.dias.map(Number).filter((x: number) => Number.isInteger(x) && x >= 0 && x <= 6))] : []; if (d.length) at.dias = d.sort(); else delete at.dias }
        if (b.franquia !== undefined) { const f = Math.round(Number(b.franquia)); if (f > 0) at.franquia = f; else delete at.franquia }
        await db.atualiza('negocios', { id: n.id }, { meta: { ...(n.meta || {}), atendimento: at } })
        await db.evento('config_atendimento', n.id, { por, mudou: Object.keys(b).filter(k => !['acao', 'negocio_id', 'por'].includes(k)) })
        return ok({ atendimento: at })
      }
      case 'criar_modelo_dono': { const { criaModeloDoDono } = await import('@/lib/maia/modelos'); return ok(await criaModeloDoDono()) }
      case 'criar_modelo_retomada_ligacao': { const { criaModeloRetomadaLigacao } = await import('@/lib/maia/modelos'); return ok(await criaModeloRetomadaLigacao()) }
      case 'criar_modelos_venda': { const { criaModelosVenda } = await import('@/lib/maia/modelos'); return ok(await criaModelosVenda()) }
      // 08/11 (T2): pede de novo os modelos do negócio (as versões "tu" e "você") pra quem já conectou o WhatsApp antes deles
      // existirem. No modo local nada vai pra Meta (volta "simulado")
      case 'pedir_modelos_negocio': {
        const n = await db.um('negocios', { id: b.negocio_id })
        if (!n) return erro('negócio não existe')
        const { criaModelosDoNegocio } = await import('@/lib/maia/modelos')
        const { waDoNegocio } = await import('@/lib/maia/wa-negocio')
        const w = waDoNegocio(n)
        if (db.modo() !== 'local' && !w?.waba) return erro('o WhatsApp desse negócio ainda não foi conectado')
        const modelos = await criaModelosDoNegocio(w?.waba ? { token: w.token, waba: w.waba } : null, n)
        await db.evento('pedir_modelos_negocio', n.id, { por })
        return ok({ modelos })
      }
      // 07/11 (piloto): `relogio` (a hora da janela das 9h às 20h) só vale no modo de teste
      case 'rodar_rotina': return ok(await roda({ forcarRelatorio: !!b.forcar_relatorio, forcarGuarda: db.modo() === 'local' && !!b.forcar_guarda, relogio: db.modo() === 'local' && b.relogio && !isNaN(Date.parse(b.relogio)) ? new Date(b.relogio) : undefined }))
      // 08/11 (teste completo): só no modo de teste: as regras sem IA das correções, pra conferir sem gastar IA
      case 'teste_funcoes': {
        if (db.modo() !== 'local') return erro('só no modo de teste')
        const at = await import('@/lib/maia/atendente'), tom = await import('@/lib/maia/tom'), hor = await import('@/lib/maia/horario')
        const neg = b.negocio_id ? await db.um('negocios', { id: b.negocio_id }) : { meta: { atendimento: { tom: b.tom || {} } }, contexto: b.contexto || {} }
        const t = String(b.texto || '')
        return ok({
          gatilho: at.gatilhoHumano(t), passou: at.respostaPassou(t, !!b.perguntou), recusou: at.recusou(t), interna: at.perguntaInterna(t),
          motivo_claro: at.motivoClaro(t), motivo_passagem: at.motivoDePassagem(t), nao_sabe: at.naoSabe(t), quer_comprar: at.querComprar(t, neg), recusa_firme: at.recusaFirme(t), sem_detalhe: at.semPedirDetalhes(t), parecidas: b.outro ? at.parecidas(t, String(b.outro)) : null,
          fora_do_tom: tom.foraDoTom(neg, t), acerta_tom: tom.acertaTom(neg, t), cta: tom.ctaNoTom(neg, t),
          dias_texto: hor.diasDoTexto(t), dias: hor.diasDoNegocio(neg, b.agora ? new Date(b.agora) : new Date()),
          modelo_retomada: (await import('@/lib/maia/modelos')).nomeDoModelo(neg, 'maia_retomada'),
          aviso: (await import('@/lib/maia/lgpd')).avisoPrivacidade({ nome: 'Negócio Teste', ...neg }), ja_avisa: (await import('@/lib/maia/lgpd')).respostaJaAvisa(t),
          voz_ligada: (await import('@/lib/maia/voz')).vozLigada(), tira_nome: b.nome ? (await import('@/lib/maia/lgpd')).tiraNome(String(b.nome), b.outros || []).troca(t) : null,
          pergunta_preco: at.perguntaPreco(t), preco_antes: (await import('@/lib/maia/preco')).precoAntesDoValor(t),
          // 08/11: plano único (a oferta da demonstração e os números dela)
          oferta: (await import('@/lib/maia/oferta')).oferta(), oferta_texto: (await import('@/lib/maia/oferta')).textoOferta(),
          // 13/11 (cadastro.ts): o funil e os limites do cadastro como regra (sem IA)
          ...(await (async () => { const c = await import('@/lib/maia/cadastro'); return { regras_cadastro: c.regrasDoCadastro(neg), regras_retomada: c.regrasDaRetomada(neg), ficha: c.fichaParaAtender(neg), desconto_max: c.descontoMax(neg), desconto_acima: c.descontoAcima(neg, t), motivo_cadastro: c.motivoDoCadastro(neg, t), sem_desconto: c.semFrasesDeDesconto(t) } })()),
          // 13/11 (a Vendedora): quem fecha, o preço personalizado, a resposta fixa e a 1ª retomada (sem IA)
          ...(await (async () => {
            const c = await import('@/lib/maia/cadastro'), fx = await import('@/lib/maia/fixas'), fu = await import('@/lib/maia/funil')
            const agora = b.agora ? new Date(b.agora) : new Date()
            return { fechamento: c.fechamentoDo(neg), regra_fechamento: c.regraDoFechamento(neg), quer_fechar: at.querFechar(t, neg), preco_personalizado: c.precoPersonalizadoDo(neg),
              fixa: fx.respostaFixa(neg, t), followup_dias: fu.FOLLOWUP_DIAS, primeira_retomada: fu.quandoPrimeira(neg, agora) }
          })()),
        })
      }
      // 08/11 (T12), só no modo de teste: quem recebe o resumo da semana (sem gerar, sem IA)
      // 08/11 (T4), só no modo de teste: põe uma peça (com a foto ou o vídeo do dono) direto na fila da oficina, sem IA,
      // pra testar a entrega da oficina (link de envio direto e o modo antigo em base64)
      case 'teste_tarefa_oficina': {
        if (db.modo() !== 'local') return erro('só no modo de teste')
        const n = await db.um('negocios', { id: b.negocio_id })
        if (!n || !b.arquivo_b64) return erro('falta o negócio ou o arquivo')
        const video = /video/.test(String(b.mime || ''))
        const caminho = await db.sobe(`${n.id}/midias/teste-${Date.now().toString(36)}.${video ? 'mp4' : /png/.test(String(b.mime)) ? 'png' : 'jpg'}`, Buffer.from(String(b.arquivo_b64), 'base64'), String(b.mime || 'image/jpeg'))
        const m = await db.insere('midias', { negocio_id: n.id, tipo: video ? 'video' : 'foto', path: caminho, mime: b.mime || 'image/jpeg', descricao: 'teste da oficina' })
        const peca = await db.insere('pecas', { negocio_id: n.id, tipo: video ? 'anuncio_video' : 'anuncio_imagem', status: 'gerando', titulo: 'teste da oficina', gancho: b.gancho || 'Caixa com 6 cookies por R$ 45', texto: b.texto || 'Cookies artesanais feitos no dia.', cta: b.cta || 'Peça pelo WhatsApp', midia_ids: [m.id] })
        const t = await db.insere('tarefas', { negocio_id: n.id, tipo: video ? 'video' : 'arte', peca_id: peca.id, dados: { midia_id: m.id } })
        return ok({ peca_id: peca.id, tarefa_id: t.id })
      }
      // 13/11, só no modo de teste: um contato chega pelo clique no anúncio (ctwa_clid), sem IA: anota o clique e manda o LeadSubmitted
      case 'teste_clique': {
        if (db.modo() !== 'local') return erro('só no modo de teste')
        const n = await db.um('negocios', { id: b.negocio_id })
        if (!n) return erro('negócio não existe')
        const l = await novoLead(n.id, { telefone: b.telefone, nome: b.nome || null, origem: 'anuncio', anuncio_ref: b.anuncio || 'simulado' })
        const { anotaClique } = await import('@/lib/maia/conversoes')
        return ok({ lead: l, capi: await anotaClique(n, l, { ctwa_clid: b.ctwa_clid || null, source_id: b.anuncio || 'simulado' }) })
      }
      case 'teste_resumo_negocios': {
        if (db.modo() !== 'local') return erro('só no modo de teste')
        const { negociosDoResumo } = await import('@/lib/maia/rotina')
        return ok((await negociosDoResumo(new Date(Date.now() - 7 * 86400e3))).map(n => ({ id: n.id, status: n.status })))
      }
      // 08/11 (T12), só no modo de teste: gera o áudio de um texto com a ElevenLabs (o mesmo da resposta em áudio) e guarda o arquivo
      case 'teste_voz': {
        if (db.modo() !== 'local') return erro('só no modo de teste')
        const n = await db.um('negocios', { id: b.negocio_id })
        if (!n) return erro('negócio não existe')
        const { audioDaResposta } = await import('@/lib/maia/voz')
        return ok({ caminho: await audioDaResposta(n, { id: String(b.conversa_id || 'teste-voz') }, String(b.texto || '')) })
      }
      // 08/11 (T12), só no modo de teste: faz de conta que a Maia já respondeu N vezes hoje nessa conversa (pro limite de respostas)
      case 'teste_respostas_hoje': {
        if (db.modo() !== 'local') return erro('só no modo de teste')
        const cv = await db.um('conversas', { id: b.conversa_id })
        if (!cv) return erro('conversa não existe')
        for (let i = 0; i < Math.min(Number(b.n) || 40, 200); i++) {
          await db.insere('msgs', { conversa_id: cv.id, negocio_id: cv.negocio_id, autor: 'cliente', tipo: 'texto', texto: `(teste) pergunta ${i + 1}`, status: 'recebido' })
          await db.insere('msgs', { conversa_id: cv.id, negocio_id: cv.negocio_id, autor: 'maia', tipo: 'texto', texto: `(teste) resposta ${i + 1}`, status: 'enviado' })
        }
        return ok({ ok: true })
      }
      // 13/11, só no modo de teste: o texto da retomada N de um contato (a 3ª é a despedida), sem mandar nada (usa IA)
      case 'teste_retomada_texto': {
        if (db.modo() !== 'local') return erro('só no modo de teste')
        const n = await db.um('negocios', { id: b.negocio_id }), l = await db.um('leads', { id: b.lead_id, negocio_id: b.negocio_id })
        if (!n || !l) return erro('negócio ou contato não encontrado', 404)
        const { textoRetomada } = await import('@/lib/maia/atendente')
        return ok({ texto: await textoRetomada(n, l, Number(b.numero) || 1) })
      }
      // só no modo de teste: faz as retomadas marcadas vencerem agora, pra testar o follow-up sem esperar dias
      case 'teste_vencer_retomadas': {
        if (db.modo() !== 'local') return erro('só no modo de teste')
        const ls = (await db.lista('leads')).filter(l => l.proximo_followup_em)
        for (const l of ls) await db.atualiza('leads', { id: l.id }, { proximo_followup_em: new Date(Date.now() - 60e3).toISOString() })
        return ok({ vencidas: ls.length })
      }
      // 07/11 (piloto), só no modo de teste: fecha a janela de 24 h de uma conversa e anota o status dos modelos do negócio
      // 08/11, só no modo de teste: faz uma conversa (e as mensagens dela) ficar com N meses sem mensagem
      case 'teste_conversa_antiga': {
        if (db.modo() !== 'local') return erro('só no modo de teste')
        const antes = new Date(Date.now() - (Number(b.meses) || 13) * 31 * 86400e3).toISOString()
        await db.atualiza('conversas', { id: b.conversa_id }, { ultima_msg_em: antes, criado_em: antes })
        for (const m of await db.lista('msgs', { conversa_id: b.conversa_id })) await db.atualiza('msgs', { id: m.id }, { criado_em: antes })
        return ok({ ok: true })
      }
      case 'teste_fechar_janela': {
        if (db.modo() !== 'local') return erro('só no modo de teste')
        await db.atualiza('conversas', { id: b.conversa_id }, { janela_ate: new Date(Date.now() - 3600e3).toISOString() })
        return ok({ ok: true })
      }
      case 'teste_modelos_status': {
        if (db.modo() !== 'local') return erro('só no modo de teste')
        await db.evento('modelos_status', b.negocio_id, b.status || {})
        return ok({ ok: true })
      }
      // 06/11: a demonstração grátis simulada (telefone 55000..., nada sai pra Meta), pelo mesmo caminho do webhook do Oito
      case 'simular_demo': {
        const tel = String(b.telefone || '').replace(/\D/g, '')
        if (!/^55000\d{6,}$/.test(tel)) return erro('telefone de simulação começa com 55000')
        const { recebe } = await import('@/lib/oito/entrada')
        const { atendeConversa } = await import('@/lib/oito/vendedor')
        const { oitoDb } = await import('@/lib/oito/db')
        const arquivo = b.arquivo_b64 ? { buf: Buffer.from(b.arquivo_b64, 'base64'), mime: b.mime || 'image/jpeg' } : undefined
        const tipo = arquivo ? (/^video\//.test(arquivo.mime) ? 'video' : 'image') : 'text'
        const m: any = {
          id: 'sim-in-' + crypto.randomUUID(), from: tel, type: tipo,
          ...(tipo === 'text' ? { text: { body: String(b.texto || '') } } : tipo === 'video' ? { video: { caption: b.texto || '' } } : { image: { caption: b.texto || '' } }),
          ...(b.anuncio ? { referral: { source_type: 'ad', source_id: 'simulado' } } : {}),
        }
        const r = await recebe(m, b.nome || null, arquivo)
        if (!r) return erro('repetida', 409)
        const antes = (await oitoDb.lista('wa_msgs', { conversa_id: r.cv.id })).length
        if (r.responder && !b.sem_resposta) await atendeConversa(r.cv.id)
        const msgs = await oitoDb.lista('wa_msgs', { conversa_id: r.cv.id }, { ordem: 'criado_em' })
        const cv = await oitoDb.um('wa_conversas', { id: r.cv.id })
        return ok({ fase: cv?.fase, etapa: cv?.etapa, modo: cv?.modo, maia: cv?.rascunho?.maia, novas: msgs.slice(antes).map(x => ({ autor: x.autor, tipo: x.tipo, texto: x.texto })) })
      }
      case 'rodar_demo': { const { rotinaDemo } = await import('@/lib/maia/demo-amostra'); return ok(await rotinaDemo()) }
      // só no modo de teste: faz de conta que o lead sumiu há 22 h (pra testar a retomada única sem esperar)
      case 'teste_demo_sumiu': {
        if (db.modo() !== 'local') return erro('só no modo de teste')
        const { oitoDb } = await import('@/lib/oito/db')
        const cv = await oitoDb.um('wa_conversas', { telefone: String(b.telefone || '').replace(/\D/g, '') })
        if (!cv) return erro('conversa não existe')
        await oitoDb.atualiza('wa_conversas', { id: cv.id }, { janela_ate: new Date(Date.now() + 2 * 3600e3).toISOString() })
        return ok({ ok: true })
      }
      default: return erro('ação desconhecida')
    }
  } catch (e: any) { return erro(e.message, 500) }
}
