// Maia: o que roda sozinho (03/11). O cron chama /api/maia/rotina de hora em hora.
//   - retomadas vencidas: manda pro cliente (quando o canal do negócio existir) ou junta num lembrete pro dono (hoje)
//   - segunda de manhã: o resumo da semana de cada negócio, que vai pra revisão da equipe antes de ir pro dono (13/11: resumo-semana.ts)
//   - números da Meta: sincroniza o gasto e as conversas do dia
//   - 06/11: social media (lib/maia/social.ts), atrás de MAIA_SOCIAL_LIGADO=1
import { maiaDb as db } from './db'
import { conversa, conversaDaOperacao, mandaTexto, mandaModeloCliente, mandaBotoes, janelaAbertaCv, avisaEquipe } from './canal'
import { decideRetomada, contradizRespondida, cobraPromessas } from './promessas'
import { atendimentoLigado, emConfiguracao } from './wa-negocio'
import { contaChamadas } from './chamadas'
import { followupsVencidos, registraFollowup, encerraSemResposta, FOLLOWUP_DIAS } from './funil'
import { textoRetomada } from './atendente'
import { sincronizaMetricas } from './meta'
import { rotinaSocial, socialLigado } from './social'
import { podeFalar } from './horario'
import { nomeDoModelo } from './modelos'

const horaBR = (d = new Date()) => (d.getUTCHours() + 21) % 24
const diaSemanaBR = (d = new Date()) => new Date(d.getTime() - 3 * 3600e3).getUTCDay()

// 07/11 (piloto): `relogio` é a hora usada pra janela de 9h às 20h (horario.ts). Só o teste local passa outra.
export async function retomadas(relogio = new Date()) {
  const vencidos = await followupsVencidos()
  const lembretes: Record<string, string[]> = {}
  const feitos: any[] = []
  for (const lead of vencidos) {
    const neg = await db.um('negocios', { id: lead.negocio_id })
    if (!neg || neg.status === 'cancelado' || neg.status === 'pausado') continue
    if (emConfiguracao(neg)) continue   // 28/11: configurando (atendimento desligado): sem retomada nem lembrete pro dono
    if ((lead.followups || 0) >= FOLLOWUP_DIAS.length) { await encerraSemResposta(lead); feitos.push({ lead: lead.id, encerrado: true }); continue }
    // fora da janela (de madrugada, domingo cedo): não manda nem conta a tentativa; sai na próxima rodada dentro da janela
    if (!podeFalar(neg, relogio)) { feitos.push({ lead: lead.id, adiada: true }); continue }
    const numero = (lead.followups || 0) + 1
    // 13/11: o evento da retomada diz como ela saiu e se foi a despedida (a 3ª escrita pela Maia), pra medir a resposta depois
    const cv = atendimentoLigado(neg) && lead.telefone ? await conversa(neg.id, 'cliente', lead.telefone, { nome: lead.nome, lead_id: lead.id }) : null
    const como = !cv ? 'lembrete_dono' : janelaAbertaCv(cv) ? 'texto' : 'modelo'
    // 03/12 (Zart, Joel): a equipe assumiu a conversa (mandou áudio e fotos dos bolões) e no outro dia a retomada da Maia leu as
    // fotos da equipe como se fossem do cliente ("recebi tuas fotos"). Se a equipe falou depois da última mensagem do cliente,
    // a conversa é dela: a Maia não retoma e a retomada é cancelada (volta só se o cliente escrever de novo)
    const ms = cv ? await db.lista('msgs', { conversa_id: cv.id }, { ordem: 'criado_em' }) : []
    if (cv) {
      const ultCliente = [...ms].reverse().find((m: any) => m.autor === 'cliente')?.criado_em || ''
      if (ms.some((m: any) => m.autor === 'dono' && m.criado_em > ultCliente)) {
        await db.atualiza('leads', { id: lead.id }, { proximo_followup_em: null })
        feitos.push({ lead: lead.id, pulada: 'equipe assumiu a conversa' })
        continue
      }
    }
    // 23/12 (Deck 646, Guto): antes de mandar, a conversa. Pendência nossa (pergunta sem resposta, comprovante, promessa) → não
    // manda e avisa a equipe uma vez (a retomada espera a pendência fechar); já comprou ou disse não → cancela (promessas.ts)
    const evsLead = await db.lista('lead_eventos', { lead_id: lead.id }, { ordem: 'criado_em' })
    const dec = decideRetomada({ msgs: ms, evs: evsLead, lead, conversa: cv })
    if (!dec.manda) {
      if (dec.acao === 'cancelar') {
        await db.atualiza('leads', { id: lead.id }, { proximo_followup_em: null })
        await db.insere('lead_eventos', { negocio_id: neg.id, lead_id: lead.id, tipo: 'nota', autor: 'maia', detalhe: { motivo: 'retomada cancelada: ' + dec.motivo } })
      } else if (dec.aviso && dec.chave) {
        const ja = (await db.lista('eventos', { negocio_id: neg.id, tipo: 'retomada_segurada' })).some(e => e.detalhe?.chave === dec.chave)
        if (!ja) {
          await avisaEquipe('retomada segurada', `${neg.nome}: ${lead.nome || lead.telefone || 'um cliente'} ${dec.aviso}`, neg.id)
          await db.evento('retomada_segurada', neg.id, { chave: dec.chave, lead_id: lead.id, motivo: dec.motivo })
        }
      }
      feitos.push({ lead: lead.id, pulada: dec.motivo })
      continue
    }
    const tipo = numero >= FOLLOWUP_DIAS.length && como === 'texto' ? 'despedida' : 'retomada'
    // 14/11 (ensaio geral): o texto sai ANTES de contar a tentativa. Com a IA fora do ar, a retomada não conta e sai na próxima
    // rodada (antes contava sem mandar nada e parava as outras da hora; com 3 horas de IA fora o contato era encerrado sem receber nenhuma)
    let texto = ''
    if (cv && como === 'texto') {
      try {
        texto = await textoRetomada(neg, lead, numero, { palavraFinal: dec.palavraFinal })
        // 23/12 (Deck 646, Resolve/Ueliton): a equipe disse "dá sim" e a retomada escreveu "esse eu ainda confirmo com a equipe".
        // Com resposta da equipe na conversa, o texto que diz que ainda vai confirmar é refeito uma vez; se insistir, não sai
        if (dec.palavraFinal && contradizRespondida(texto)) {
          texto = await textoRetomada(neg, lead, numero, { palavraFinal: dec.palavraFinal, reforco: true })
          if (contradizRespondida(texto)) {
            await avisaEquipe('retomada segurada', `${neg.nome}: ${lead.nome || lead.telefone || 'um cliente'}: a retomada dizia que ainda ia confirmar com a equipe, mas a equipe já respondeu ("${dec.palavraFinal.slice(0, 120)}"). Não mandei: segue com ele por aí.`, neg.id)
            await db.atualiza('leads', { id: lead.id }, { proximo_followup_em: null })
            feitos.push({ lead: lead.id, pulada: 'texto contradizia a resposta da equipe' })
            continue
          }
        }
      } catch (e: any) { feitos.push({ lead: lead.id, erro: 'texto da retomada: ' + String(e?.message || e).slice(0, 120) }); continue }
    }
    const { ultimo } = await registraFollowup(lead, { tipo, como })
    if (cv) {
      // 05/11: o canal do negócio. Dentro da janela de 24 h, a retomada escrita pela Maia; fora dela, o modelo aprovado (maia_retomada).
      if (como === 'texto') {
        await mandaTexto(cv, texto)
        if (tipo === 'retomada') { const { mandaViradaQueFaltou } = await import('./boloes'); await mandaViradaQueFaltou(neg, cv).catch(() => 0) }
      }
      else {
        // 08/11 (T2): o modelo no tom do negócio (maia_retomada_voce no "você", o padrão)
        // 21/12: a v2 (sem o "do" fixo) se estiver aprovada; senão a antiga
        const { nomeNoModelo } = await import('./modelos'), { modeloAprovado } = await import('./canal')
        let modelo = nomeDoModelo(neg, 'maia_retomada')
        if (await modeloAprovado(neg, cv, modelo + '_v2').catch(() => false)) modelo = modelo + '_v2'
        const voce = /_voce(_v2)?$/.test(modelo)
        await mandaModeloCliente(cv, modelo, [String(lead.nome || '').split(' ')[0] || 'tudo bem', nomeNoModelo(neg, modelo), lead.produto || (voce ? 'o que você tinha perguntado' : 'o que tu tinha perguntado')], `(modelo ${modelo}) retomada ` + numero)
      }
    } else {
      (lembretes[neg.id] ||= []).push(`${lead.nome || lead.telefone || 'contato'}${lead.produto ? ' (' + lead.produto + ')' : ''}${ultimo ? ', última tentativa' : ''}`)
    }
    feitos.push({ lead: lead.id, numero, tipo, como })
  }
  for (const [negocio_id, nomes] of Object.entries(lembretes)) {
    const neg = await db.um('negocios', { id: negocio_id })
    const cv = await conversaDaOperacao(neg)
    await mandaTexto(cv, `Ó, hoje vale chamar de novo: ${nomes.join('; ')}. Quer que eu escreva a mensagem pra cada um?`)
  }
  return feitos
}

// a venda de loja e de serviço acontece fora do WhatsApp: quem recebeu orçamento ou marcou horário há mais de um dia,
// a Maia pergunta pro dono se fechou (uma vez a cada 2 dias por contato). A resposta dele vira ganho ou perda no funil.
export async function confirmaVendas(forcar = false, relogio = new Date()) {
  if (!forcar && !(horaBR() === 18)) return []
  const agora = Date.now(), feitos: any[] = []
  const porNegocio: Record<string, any[]> = {}
  for (const l of await db.lista('leads', { etapa: 'proposta' })) {
    if (/^55000/.test(String(l.telefone || '')) && process.env.MAIA_TESTE_LOCAL !== '1') continue   // 02/12: contato simulado nunca vira pergunta pro dono de verdade
    if (!forcar && agora - Date.parse(l.atualizado_em || l.criado_em) < 20 * 3600e3) continue
    const perguntas = (await db.lista('lead_eventos', { lead_id: l.id, tipo: 'pergunta_dono' })).filter(e => agora - Date.parse(e.criado_em) < 48 * 3600e3)
    if (perguntas.length) continue
    ;(porNegocio[l.negocio_id] ||= []).push(l)
  }
  for (const [negocio_id, leads] of Object.entries(porNegocio)) {
    const neg = await db.um('negocios', { id: negocio_id })
    if (!neg || neg.status === 'cancelado' || neg.status === 'pausado') continue
    if (emConfiguracao(neg)) continue   // 28/11: configurando: não pergunta ao dono se fechou
    if (!podeFalar(neg, relogio)) continue   // 07/11: pergunta pro dono só de dia, mesmo forçada
    const cv = await conversaDaOperacao(neg)
    const linha = (l: any) => `${l.nome || l.telefone}${l.produto ? ' (' + l.produto + (l.valor ? ', R$ ' + l.valor : '') + ')' : ''}`
    const linhas = leads.slice(0, 6).map(linha)
    // 08/11 (T12): dentro da janela de 24 h, uma pergunta por contato com os botões "Fechou" / "Não fechou" (o clique vira
    // ganho ou perdido na hora: dono.ts, respostaDeVenda). Fora da janela, o texto de sempre (vai pra fila; ele responde escrevendo)
    if (janelaAbertaCv(cv) || /^55000/.test(String(cv.telefone || ''))) {
      for (const l of leads.slice(0, 6)) await mandaBotoes(cv, `Pra eu contar certinho as vendas: ${linha(l)}. Fechou?`, [{ id: `venda:${l.id}:sim`, titulo: 'Fechou' }, { id: `venda:${l.id}:nao`, titulo: 'Não fechou' }])
    } else await mandaTexto(cv, `Pra eu contar certinho as vendas: ${linhas.join('; ')}. ${leads.length === 1 ? 'Fechou?' : 'Quem fechou e quem não fechou?'}`)
    for (const l of leads) await db.insere('lead_eventos', { negocio_id, lead_id: l.id, tipo: 'pergunta_dono', autor: 'maia' })
    feitos.push({ negocio: negocio_id, perguntou: leads.length })
  }
  return feitos
}

// 08/12 (Zart: R$ 29 + R$ 48 a mais + R$ 26,99 no lugar de R$ 41): a CONFERÊNCIA DAS VENDAS de cada negócio ativo: cada venda
// marcada com o nome, o valor e se teve comprovante, e o total. Quem recebe só responde se algo estiver errado (a resposta cai na
// conversa com a Maia, que corrige com registrar_venda / registrar_perda). Sem venda, não manda.
// 08/12 (Guto): sai às 10h (Brasília) do DIA SEGUINTE, com as vendas de ONTEM, pra quem atende a loja (conversaDaOperacao:
// meta.operacao; sem ela, o dono). Antes saía às 21h pro dono com as de hoje. Uma vez por dia por negócio: o evento
// 'conferencia_dia' guarda o dia das vendas conferidas (o mesmo dia nunca sai 2 vezes). Se a rodada das 10h falhar, tenta de
// novo às 11h e às 12h (HORAS_CONFERENCIA); passou disso, aquele dia fica sem conferência
export const HORAS_CONFERENCIA = [10, 11, 12]
export async function conferenciaDoDia(forcar = false, relogio = new Date()) {
  if (!forcar && !HORAS_CONFERENCIA.includes(horaBR(relogio))) return []
  const { vendasDoNegocio } = await import('./funil')
  const { reais } = await import('./midia-cliente')
  const { ehDemo } = await import('./demo-amostra')
  const dia = new Date(relogio.getTime() - 3 * 3600e3 - 86400e3).toISOString().slice(0, 10)   // ontem, no Brasil
  const diaBR = (iso: string) => new Date(Date.parse(iso) - 3 * 3600e3).toISOString().slice(0, 10)
  const feitos: any[] = []
  for (const neg of (await db.lista('negocios')).filter((n: any) => n.dono_whatsapp && ['ativo', 'implantacao'].includes(n.status) && !emConfiguracao(n) && !ehDemo(n))) {
    if ((await db.lista('eventos', { negocio_id: neg.id, tipo: 'conferencia_dia' }, { ordem: 'criado_em', desc: true, limite: 5 })).some((e: any) => e.detalhe?.dia === dia)) continue
    const teste = (t: any) => /^55000/.test(String(t || '')) && process.env.MAIA_TESTE_LOCAL !== '1'   // contato simulado não entra
    const vendas = (await vendasDoNegocio(neg.id)).filter(v => diaBR(v.em) === dia && !teste(v.lead.telefone))
    if (!vendas.length) continue
    const total = vendas.reduce((s, v) => s + v.valor, 0)
    const linhas = vendas.map(v => `• ${v.lead.nome || v.lead.telefone || 'sem nome'}, ${v.valor ? reais(v.valor) : 'sem valor'}, ${v.comprovante ? 'com comprovante' : 'sem comprovante'}`)
    const texto = `Bom dia! Conferência das vendas de ontem (${dia.slice(8, 10)}/${dia.slice(5, 7)}):\n${linhas.join('\n')}\n\nTotal: ${reais(total)} em ${vendas.length} ${vendas.length === 1 ? 'venda' : 'vendas'}.\nSe algo estiver errado, me diz aqui. Se estiver tudo certo, não precisa responder.`
    const cv = await conversaDaOperacao(neg)
    await mandaTexto(cv, texto)
    await db.evento('conferencia_dia', neg.id, { dia, vendas: vendas.length, total: Math.round(total * 100) / 100, conversa_id: cv?.id || null })
    feitos.push({ negocio: neg.id, dia, vendas: vendas.length, total })
  }
  return feitos
}

// 08/11 (T12): quem recebe o resumo da semana. O negócio em PILOTO fica em "implantação" até a 1ª campanha (meta.ts muda pra
// ativo): ele também recebe quando já atende clientes (atendimento ligado) ou teve contato no funil na semana.
// Demonstração, pausado e cancelado ficam de fora
export async function negociosDoResumo(de: Date) {
  const { ehDemo } = await import('./demo-amostra')
  const leadsSemana = (await db.lista('leads')).filter(l => (l.atualizado_em || l.criado_em) >= de.toISOString())
  return (await db.lista('negocios')).filter(n => !ehDemo(n) && !emConfiguracao(n) && (n.status === 'ativo' || (n.status === 'implantacao' && (n.meta?.wa?.atende === true || leadsSemana.some(l => l.negocio_id === n.id)))))
}

export async function relatoriosDaSemana(forcar = false) {
  if (!forcar && !(diaSemanaBR() === 1 && horaBR() === 7)) return []
  const ate = new Date(), de = new Date(ate.getTime() - 7 * 86400e3)
  const feitos: any[] = []
  for (const neg of await negociosDoResumo(de)) {
    // 13/11 (resumo-semana.ts): o texto sai pronto, sem IA: conversas, vendas, retorno, o melhor anúncio e uma sugestão
    const { geraResumoSemana } = await import('./resumo-semana')
    const { peca } = await geraResumoSemana(neg, de, ate)
    feitos.push({ negocio: neg.id, peca: peca.id })
  }
  return feitos
}

export async function roda(opc: { forcarRelatorio?: boolean; relogio?: Date; forcarGuarda?: boolean } = {}) {
  const r: any = {}
  const relogio = opc.relogio || new Date()
  // 09/12: as ordens de pausar/ligar anúncio e campanha que esperam na fila (eventos ordem_anuncio, meta.ts) vão primeiro
  try { const { processaOrdens } = await import('./meta'); r.ordens_anuncio = await processaOrdens() } catch (e: any) { r.ordens_anuncio_erro = e.message }
  try { r.retomadas = await retomadas(relogio) } catch (e: any) { r.retomadas_erro = e.message }
  try { r.confirmacoes = await confirmaVendas(opc.forcarRelatorio, relogio) } catch (e: any) { r.confirmacoes_erro = e.message }
  // 08/12: 10h a conferência das vendas de ontem pra quem atende a loja (só se teve venda)
  try { r.conferencia = await conferenciaDoDia(false, relogio) } catch (e: any) { r.conferencia_erro = e.message }
  // 07/11 (piloto): conversa com gente volta pra Maia depois de 24 h; pergunta sem resposta do dono: lembra em 1 h, equipe em 3 h
  try { const { devolveSozinha, cobraPerguntas } = await import('./humano'); r.devolvidas = await devolveSozinha(relogio); r.perguntas = await cobraPerguntas(relogio) } catch (e: any) { r.devolvidas_erro = e.message }
  // 23/12 (Deck 645): promessa sem retorno vira aviso (promessas.ts)
  try { r.promessas = await cobraPromessas(relogio) } catch (e: any) { r.promessas_erro = e.message }
  // 08/12 (pendencias.ts): pedido do dono passado pra equipe da agência e sem resposta em 24 h: avisa a equipe de novo (uma vez)
  try { const { reavisaPedidosEquipe } = await import('./pendencias'); r.pedidos_parados = await reavisaPedidosEquipe(relogio) } catch (e: any) { r.pedidos_parados_erro = e.message }
  try { r.relatorios = await relatoriosDaSemana(opc.forcarRelatorio) } catch (e: any) { r.relatorios_erro = e.message }
  // 13/11 (relatorios.ts): 8h no fuso do negócio: a análise dos anúncios de 2 em 2 dias, o aviso (dia 1) e o relatório do mês (dia 2)
  try { const { rotinaRelatorios } = await import('./relatorios'); r.analises = await rotinaRelatorios({ agora: relogio }) } catch (e: any) { r.analises_erro = e.message }
  // 22/11 (estrategia.ts): o ciclo de estratégia de 15 dias. 9h no fuso do negócio, a cada 15 dias desde que o negócio ligou (consulta o calendário antes de
  // propor; equipe aprova, depois o dono). Só com MAIA_ESTRATEGIA_LIGADA=1
  try { const { rotinaEstrategia, estrategiaLigada } = await import('./estrategia'); if (estrategiaLigada()) r.estrategia = await rotinaEstrategia({ agora: relogio }) } catch (e: any) { r.estrategia_erro = e.message }
  // 08/11 (LGPD): 1x por dia apaga as conversas sem mensagem há mais de 12 meses (meta.atendimento.guarda_meses)
  try { const { apagaVencidos } = await import('./lgpd'); r.guarda = await apagaVencidos(new Date(), !!opc.forcarGuarda) } catch (e: any) { r.guarda_erro = e.message }
  // 07/11 (piloto): as conversas do mês por negócio; avisa a equipe em 80% e 100% da franquia (não bloqueia nada)
  try { const { avisaFranquia } = await import('./uso'); r.franquia = await avisaFranquia() } catch (e: any) { r.franquia_erro = e.message }
  try { if (horaBR() % 6 === 0 || opc.forcarRelatorio) r.metricas = await sincronizaMetricas() } catch (e: any) { r.metricas_erro = e.message }
  // 05/11: as leituras da Marketing API que contam pras 500 chamadas do acesso completo
  try { r.chamadas = await contaChamadas() } catch (e: any) { r.chamadas_erro = e.message }
  // 06/11: social media (desde 08/11 no plano único): publica o que venceu, lê os resultados 1x por dia (7h) e a análise do mês no dia 1. Só com MAIA_SOCIAL_LIGADO=1
  try { if (socialLigado()) r.social = await rotinaSocial({ forcar: opc.forcarRelatorio }) } catch (e: any) { r.social_erro = e.message }
  // 01/12: entrega a fila das conversas com a janela de 24 h aberta (stories, pautas e avisos que esperavam a pessoa escrever)
  try { const { soltaFilasAbertas } = await import('./canal'); r.filas = await soltaFilasAbertas() } catch (e: any) { r.filas_erro = e.message }
  // 28/11 (stories.ts): 8h os stories de resultados e próximos sorteios (só negócio com meta.stories.ligado)
  try { const { rotinaStories } = await import('./stories'); r.stories = await rotinaStories(relogio) } catch (e: any) { r.stories_erro = e.message; await db.evento('stories_rotina', null, { origem: 'rotina_8h', ok: false, erro: String(e?.message || e).slice(0, 600) }) }
  // 08/12 (stories-numeros.ts): de hora em hora, os números dos stories publicados nas últimas 24 h (somem do Instagram depois disso)
  try { const { leNumerosStories } = await import('./stories-numeros'); r.stories_numeros = await leNumerosStories(relogio) } catch (e: any) { r.stories_numeros_erro = e.message }
  // 30/11 (pedido-boloes.ts): 7h45 o pedido da lista dos bolões pra equipe, 10h o lembrete (só com meta.manha.bolao)
  try { const { rotinaPedidoBoloes } = await import('./pedido-boloes'); r.pedido_boloes = await rotinaPedidoBoloes(relogio) } catch (e: any) { r.pedido_boloes_erro = e.message }
  // 03/12: quem ouviu de noite "os bolões do dia eu te mostro de manhã" recebe os bolões do dia quando a lista chega (boloes.ts)
  try {
    const { cumprePromessaDoDia } = await import('./boloes'); const { emConfiguracao } = await import('./wa-negocio')
    r.promessa_dia = []
    for (const neg of (await db.lista('negocios')).filter((n: any) => !['cancelado', 'pausado'].includes(n.status) && !emConfiguracao(n))) r.promessa_dia.push(...(await cumprePromessaDoDia(neg, relogio)).map((x: any) => ({ negocio: neg.id, ...x })))
  } catch (e: any) { r.promessa_dia_erro = e.message }
  // 30/11 (pauta-semana.ts): a pauta de gravação da semana seguinte, segunda 10h o lembrete, e na véspera de cada post
  // (seg/qua/sex 9h) o post com o material que chegou (só com meta.manha.pauta). 01/12: quarta 8h MONTA a pauta e ela espera a
  // equipe aprovar no painel (só aprovada vai pra loja, com o link da página); quinta 12h sem aprovação avisa a equipe
  try { const { rotinaPauta } = await import('./pauta-semana'); r.pauta = await rotinaPauta(relogio) } catch (e: any) { r.pauta_erro = e.message }
  // 08/11 (T15): a Maia Gestora (lib/maia/gestora-rotina.ts): 7h todas as regras, de 2 em 2 h (9h–19h) as urgentes da Meta. Só lê. Só com MAIA_GESTORA_LIGADA=1
  // 13/11 (cobranca.ts): confere no Asaas o que foi pago (baixa no financeiro da escola) e avisa a equipe do que venceu ontem
  // 13/11 (material.ts): dia 1 e 12 pede ao dono o material do lote; no dia do lote, se não chegou, avisa a equipe
  // 01/12: com meta.captacao_modo = 'performance', o pedido sai 3 dias depois da campanha ligar, com base no que performou, numa
  // página visual, e passa pela aprovação da equipe (e espera a estratégia da quinzena, se ela estiver esperando aprovação)
  try { const { rotinaMaterial } = await import('./material'); r.material = await rotinaMaterial(relogio) } catch (e: any) { r.material_erro = e.message }
  // 14/11 (recado.ts): o recado pra base. Confere a aprovação do modelo na Meta e manda em lotes, só no horário do negócio
  try { const { rotinaRecados } = await import('./recado'); r.recados = await rotinaRecados(relogio) } catch (e: any) { r.recados_erro = e.message }
  try { const { confereCobrancas } = await import('./cobranca'); r.cobranca = await confereCobrancas(relogio) } catch (e: any) { r.cobranca_erro = e.message }
  try { if (process.env.MAIA_GESTORA_LIGADA === '1') { const { rotinaGestora } = await import('./gestora-rotina'); r.gestora = await rotinaGestora({ relogio }) } } catch (e: any) { r.gestora_erro = e.message }
  // 13/11 (acompanhamento.ts): 7h a análise de ontem dos negócios novos, segunda 8h as regras propostas, e as regras aprovadas no contexto
  try { const { rotinaAprendizado } = await import('./acompanhamento'); r.aprendizado = await rotinaAprendizado({ relogio, forcar: opc.forcarRelatorio }) } catch (e: any) { r.aprendizado_erro = e.message }
  // 06/11: a demonstração grátis: a retomada única de 24 h e a fila das amostras (lib/maia/demo-amostra.ts)
  // só com MAIA_DEMO_ROTINA=1: ela manda mensagem pra lead de verdade (retomada e amostra da fila), então liga junto com o teste
  try { if (process.env.MAIA_DEMO_ROTINA === '1') { const { rotinaDemo } = await import('./demo-amostra'); r.demo = await rotinaDemo() } } catch (e: any) { r.demo_erro = e.message }
  // 24/11: a venda da Maia (quiz → WhatsApp da Maia): chamar quem fez o quiz e não chamou + retomada 20 h / 3 dias / 6 dias
  try { if (process.env.MAIA_VENDEDORA_LIGADA === '1') { const { chamaQuemNaoChamou, retomaVenda } = await import('./vendedora-rotina'); r.venda = { chamados: await chamaQuemNaoChamou(relogio), retomadas: await retomaVenda(relogio) } } } catch (e: any) { r.venda_erro = e.message }
  // 30/11: lembra o Rick das ligações marcadas pela Maia que começam na próxima 1 h e meia (lib/maia/ligacao-rick.ts)
  try { if (process.env.MAIA_VENDEDORA_LIGADA === '1') { const { lembraLigacoes } = await import('./ligacao-rick'); r.ligacoes_lembradas = await lembraLigacoes(relogio) } } catch (e: any) { r.ligacoes_erro = e.message }
  // 18/12: pergunta pro vendedor como foi cada ligação que terminou (1 fechou · 2 pensar · 3 não atendeu · 4 não quer) e lembra,
  // no dia marcado, as retomadas de quem ficou de pensar (lib/maia/ligacao-rick.ts)
  try { if (process.env.MAIA_VENDEDORA_LIGADA === '1') { const { perguntaResultadoLigacoes, lembraRetomadas } = await import('./ligacao-rick'); r.ligacoes_perguntadas = await perguntaResultadoLigacoes(relogio); r.retomadas_lembradas = await lembraRetomadas(relogio) } } catch (e: any) { r.ligacoes_resultado_erro = e.message }
  // 18/12: confere no Asaas as reservas de R$ 500 do Contrata a Maia 2027 (link por lead); pagou vira ganho, avisa e manda a compra pra Meta (lib/maia/rastreio-2027.ts)
  try { if (process.env.MAIA_VENDEDORA_LIGADA === '1') { const { confereReservas } = await import('./rastreio-2027'); r.reservas_2027 = await confereReservas(relogio) } } catch (e: any) { r.reservas_2027_erro = e.message }
  // 15/11: o lançamento pra base (lib/maia/lancamento/rotina.ts): entregas na hora combinada, retomadas, modo teste parado
  try { if (process.env.MAIA_LANCAMENTO_LIGADO === '1') { const { rotinaLancamento } = await import('./lancamento/rotina'); r.lancamento = await rotinaLancamento(relogio) } } catch (e: any) { r.lancamento_erro = e.message }
  return r
}
