// Maia: o caminho de tudo que ela gera (03/11). Regra do Guto: primeiro a EQUIPE aprova, depois vai pro DONO.
//   gerando → revisao_equipe → (equipe aprova) → com_dono → (👍 do dono) → aprovada → (equipe liga a campanha) → no_ar
//   a equipe pode pedir ajuste (ajuste_equipe → refaz → revisao_equipe) ou descartar; o dono pode pedir ajuste (ajuste_dono → refaz → revisão da equipe de novo)
// As respostas da Maia na conversa com o dono não passam por aqui: isso é conversa, na hora. Passa por aqui o que é ENTREGA.
import { maiaDb as db } from './db'
import { conversaDoDono, conversaDaOperacao, nomeDaOperacao, mandaImagem, mandaVideo, mandaTexto, avisaEquipe } from './canal'
import { refaz } from './pecas'

// 10/12 (Guto, Resolve): "tirar a burocracia de eu aprovar na Maia, e o dono também". Com meta.sem_aprovacao.ligado = true
// quem toca anúncio e conteúdo é a equipe da escola (o Guto): o que a equipe aprova fica APROVADO na hora (anúncio e post do feed
// não vão pro dono pedir 👍) e a grade da semana não monta posts sozinha. Relatório e resultado continuam indo pra operação.
export const semAprovacao = (neg: any) => neg?.meta?.sem_aprovacao?.ligado === true

export async function equipeAprova(peca_id: string, por: string) {
  const peca = await db.um('pecas', { id: peca_id })
  if (!peca) throw new Error('peça não existe')
  if (peca.status !== 'revisao_equipe') throw new Error('a peça não está esperando a equipe (' + peca.status + ')')
  const neg = await db.um('negocios', { id: peca.negocio_id })
  // 06/11: amostra da demonstração grátis: aprovada pela equipe, vai direto pro lead pelo número do Oito (sem joinha)
  // 15/11: peça da amostra do LANÇAMENTO: só fica aprovada; quem escolhe e entrega é a tela do lançamento (lancamento.html)
  if (neg?.contexto?.demo?.lancamento) { await db.atualiza('pecas', { id: peca.id }, { status: 'aprovada', aprovado_equipe_por: por, aprovado_equipe_em: new Date().toISOString() }); return { ok: true, status: 'aprovada', lancamento: true } }
  // 03/12 (vitrine.ts): a vitrine também tem contexto.demo, mas segue o caminho de um dono normal (vai pro WhatsApp do dono dela)
  if (neg?.contexto?.demo && !neg.contexto.demo.vitrine) { const { entregaAmostra } = await import('./demo-amostra'); return entregaAmostra(peca, neg, por) }
  // 10/12: negócio sem aprovação do dono: anúncio/post aprovado pela equipe já fica aprovado (nada vai pro WhatsApp da loja)
  if (semAprovacao(neg) && peca.tipo !== 'relatorio' && peca.tipo !== 'texto') {
    const agora = new Date().toISOString()
    await db.atualiza('pecas', { id: peca.id }, { status: 'aprovada', aprovado_equipe_por: por, aprovado_equipe_em: agora, aprovado_dono_em: agora })
    await db.evento('aprovada_sem_dono', peca.negocio_id, { peca: peca.id, por })
    if (neg?.ativa_sozinha) { const { ativaAprovadas } = await import('./meta'); await ativaAprovadas(peca.negocio_id, 'equipe') }
    return { ok: true, status: 'aprovada', sem_dono: true }
  }
  const cv = await conversaDaOperacao(neg)
  let r: any
  if (peca.tipo === 'relatorio' || peca.tipo === 'texto') {
    // 07/11: o resumo da semana leva o link do painel do dono (gerado na hora do envio, vale 30 dias)
    let texto = peca.texto
    // 13/11 (relatorios.ts): a análise dos anúncios com a imagem (o card) vai como IMAGEM com a legenda curta (no cta)
    // 02/12 (Guto: "o relatório do mês pro dono precisa ir num encarte visual, não texto"): o relatório do mês também vai como
    // IMAGEM (o encarte, relatorio-encarte.ts) com a legenda curta e o link da página completa
    const imagem = peca.tipo === 'relatorio' && peca.arquivo_path && /^(Análise dos anúncios|Relatório do mês)\b/.test(String(peca.titulo || ''))
    if (imagem && peca.cta) texto = peca.cta
    if (peca.tipo === 'relatorio') {
      try {
        // 13/11 (relatorios.ts): o relatório do mês leva o link da PÁGINA dele (cards); o resto, o link do painel
        const rel = await import('./relatorios')
        if (rel.ehRelatorioMes(peca)) texto += `\n\nO relatório completo: ${rel.linkRelatorio(neg, peca.id)}`
        else { const { linkPainel } = await import('./painel-dono'); texto += `\n\nTudo em detalhe no teu painel: ${linkPainel(neg)}` }
      } catch { /* sem segredo no servidor: vai sem o link */ }
    }
    // 22/11 (estrategia.ts): a estratégia de 15 dias que caiu perto do relatório do mês (e a equipe já aprovou) vai na MESMA mensagem
    let juntas: any[] = []
    let textoJuntas = ''
    if (peca.tipo === 'relatorio') {
      try { const rel = await import('./relatorios'); if (rel.ehRelatorioMes(peca)) { juntas = await (await import('./estrategia')).juntaAoRelatorio(peca.negocio_id); if (juntas.length) textoJuntas = juntas.map((e: any) => e.texto).join('\n\n') } } catch { juntas = [] }
      if (textoJuntas && !imagem) { texto += '\n\n' + textoJuntas; textoJuntas = '' }
    }
    r = imagem ? await mandaImagem(cv, (await db.link(peca.arquivo_path, 60 * 60 * 24 * 7))!, texto, 'maia', peca.id) : await mandaTexto(cv, texto)
    // a estratégia que vai junto com o relatório-encarte segue logo depois, em texto (não cabe na legenda da imagem)
    if (textoJuntas) await mandaTexto(cv, textoJuntas).catch(() => null)
    await db.atualiza('pecas', { id: peca.id }, { status: 'aprovada', aprovado_equipe_por: por, aprovado_equipe_em: new Date().toISOString(), enviado_dono_em: new Date().toISOString(), wamid_envio: r.wamid || null })
    if (juntas.length) await (await import('./estrategia')).foiComORelatorio(juntas.map((e: any) => e.id), r.wamid || null, peca.id)
    return { ok: r.ok, status: 'aprovada', ...(juntas.length ? { estrategias_juntas: juntas.length } : {}) }
  }
  const link = await db.link(peca.arquivo_path)
  // 02/12 (Zart): post sem gancho saiu pra Amanda com "null" no começo da legenda: parte vazia não entra
  const legenda = [peca.gancho, peca.texto, peca.cta].map(x => String(x ?? '').trim()).filter(x => x && x !== 'null' && x !== 'undefined').join('\n\n')
  r = peca.tipo === 'anuncio_video' || peca.tipo === 'video' ? await mandaVideo(cv, link!, legenda, 'maia', peca.id) : await mandaImagem(cv, link!, legenda, 'maia', peca.id)
  await db.atualiza('pecas', { id: peca.id }, { status: 'com_dono', aprovado_equipe_por: por, aprovado_equipe_em: new Date().toISOString(), enviado_dono_em: new Date().toISOString(), wamid_envio: r.wamid || null })
  return { ok: r.ok, status: 'com_dono' }
}

// depois de mandar um lote pro dono, uma mensagem só pedindo o 👍 (e não uma por peça)
export async function pedeJoinha(negocio_id: string) {
  const neg = await db.um('negocios', { id: negocio_id })
  const pend = await db.lista('pecas', { negocio_id, status: 'com_dono' })
  if (!pend.length || !neg) return
  const cv = await conversaDaOperacao(neg)
  const nome = nomeDaOperacao(neg).split(' ')[0]
  await mandaTexto(cv, pend.length === 1
    ? `${nome ? nome + ', ' : ''}esse anúncio tá pronto. Me dá um 👍 que eu deixo engatilhado, ou me diz o que mudar.`
    : `${nome ? nome + ', ' : ''}esses ${pend.length} anúncios tão prontos. Um 👍 aprova todos, ou me diz qual mudar e o quê.`)
}

export async function equipeAjuste(peca_id: string, nota: string, por: string) {
  const peca = await db.um('pecas', { id: peca_id })
  if (!peca) throw new Error('peça não existe')
  await db.atualiza('pecas', { id: peca_id }, { status: 'ajuste_equipe', nota_equipe: nota })
  await db.evento('ajuste_equipe', peca.negocio_id, { peca: peca_id, nota, por })
  return refazOuVolta(peca, nota, 'equipe')
}

// 14/11 (ensaio geral): se o refazer falha (IA fora do ar), a peça volta pro status de antes em vez de ficar presa em
// "refazendo" (a equipe não conseguia aprovar e o dono não conseguia pedir de novo). O erro continua subindo pra quem chamou
async function refazOuVolta(peca: any, nota: string, quem: 'equipe' | 'dono') {
  try { return await refaz(peca, nota, quem) } catch (e) {
    await db.atualiza('pecas', { id: peca.id }, { status: peca.status }).catch(() => null)
    throw e
  }
}

export async function descarta(peca_id: string, por: string) {
  const [p] = await db.atualiza('pecas', { id: peca_id }, { status: 'descartada' })
  await db.evento('descartada', p?.negocio_id || null, { peca: peca_id, por })
  return p
}

// o 👍 do dono (numa peça, ou em todas as que estão com ele)
export async function donoAprova(negocio_id: string, peca_id?: string | null) {
  const pend = peca_id ? [await db.um('pecas', { id: peca_id, negocio_id })].filter(Boolean) : await db.lista('pecas', { negocio_id, status: 'com_dono' })
  const ok = pend.filter((p: any) => p && p.status === 'com_dono') as any[]
  for (const p of ok) await db.atualiza('pecas', { id: p.id }, { status: 'aprovada', aprovado_dono_em: new Date().toISOString() })
  if (ok.length) {
    const neg = await db.um('negocios', { id: negocio_id })
    // 03/12 (vitrine.ts): na demonstração o 👍 "liga" uma campanha SIMULADA (nada vai pra Meta): a peça aparece no ar no painel
    if (neg?.contexto?.demo?.vitrine) { await (await import('./vitrine')).publicaNaVitrine(neg, ok); return ok.map((p: any) => ({ id: p.id, gancho: p.gancho, simulado: true })) }
    await avisaEquipe('dono aprovou 👍', `${neg?.nome}: ${ok.length} peça(s) aprovada(s). A campanha liga quando a equipe ativar.`, negocio_id, true)
    if (neg?.ativa_sozinha) { const { ativaAprovadas } = await import('./meta'); await ativaAprovadas(negocio_id, 'dono') }
  }
  return ok.map((p: any) => ({ id: p.id, gancho: p.gancho }))
}

export async function donoAjuste(negocio_id: string, peca_id: string | null, nota: string) {
  const pend = peca_id ? [await db.um('pecas', { id: peca_id, negocio_id })].filter(Boolean) : await db.lista('pecas', { negocio_id, status: 'com_dono' })
  const alvo: any = pend.find((p: any) => p.status === 'com_dono')
  if (!alvo) return { ok: false, erro: 'nenhuma peça esperando o dono' }
  await db.atualiza('pecas', { id: alvo.id }, { status: 'ajuste_dono', nota_dono: nota })
  await avisaEquipe('dono pediu ajuste', `${nota}`.slice(0, 160), negocio_id)
  await refazOuVolta(alvo, nota, 'dono')
  return { ok: true, peca: alvo.id }
}

// a peça que o dono marcou com 👍 (reação do WhatsApp em cima da mensagem da peça)
export async function pecaDaMensagem(negocio_id: string, wamid: string) { return db.um('pecas', { negocio_id, wamid_envio: wamid }) }
