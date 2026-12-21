// Maia: por onde ela fala (03/11).
//   canal 'dono'    → o número da Maia (hoje o do Oito): todos os donos falam com ela ali, e ela reconhece cada um pelo telefone
//   canal 'cliente' → o WhatsApp do próprio negócio (05/11: conectado pelo cadastro incorporado; ver wa-negocio.ts). Sem conexão, só simulado.
// 05/11: janela de 24 h do dono. Fora dela, o que é pro dono fica na fila (maia_eventos 'fila_dono'), sai o modelo aprovado
// chamando ele (MAIA_MODELO_DONO) e, quando ele responde, a fila é entregue (soltaFilaDoDono, chamada na entrada do dono).
// Telefones de simulação (começam com 55000) nunca saem pra Meta (mesma regra do Oito).
import { maiaDb as db, maiaLocal } from './db'
import { enviaTexto, enviaImagem, enviaVideo, enviaModelo, enviaBotoes, fone, ehSimulado } from '@/lib/oito/wa'
import { waDoNegocio, atendimentoLigado, enviaPixNeg, enviaTextoNeg, enviaImagemNeg, enviaVideoNeg, enviaModeloNeg, enviaAudioNeg } from './wa-negocio'
import { doNeg } from './artigo'
import { modeloDoDonoAprovado, anotaStatusModeloDono } from './modelos'
export { janelaAbertaCv }

type Envio = { ok: boolean; wamid?: string; erro?: string; na_fila?: boolean; codigo?: number }
type Saida = { tipo: 'texto' | 'imagem' | 'video'; texto: string; link?: string; peca_id?: string | null }
const simulado = (): Envio => ({ ok: true, wamid: 'sim-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7) })
const janelaAberta = (cv: any) => !!cv?.janela_ate && cv.janela_ate > new Date().toISOString()
const janelaAbertaCv = janelaAberta

function simuladaCv(cv: any) { return ehSimulado(cv.telefone) || !!cv.simulada }

// 13/11 (problema técnico): erro de acesso no WhatsApp do negócio (chave vencida, sem permissão, conta bloqueada, número
// desconectado). Avisa só a equipe; o recado pro dono espera a equipe aprovar no painel (pendencias.ts)
const WA_CAIU = new Set([190, 10, 200, 131031, 133010, 133005])
async function registra(cv: any, autor: 'maia' | 'equipe' | 'sistema' | 'dono', texto: string, r: Envio, tipo = 'texto', midia_id: string | null = null) {
  if (cv.canal === 'cliente' && !r.ok && WA_CAIU.has(Number(r.codigo))) {
    const neg = await db.um('negocios', { id: cv.negocio_id })
    const { problemaTecnico } = await import('./pendencias')
    await problemaTecnico(neg, { tipo: 'whatsapp_caiu', equipe: `o WhatsApp do negócio recusou o envio (código ${r.codigo}: ${String(r.erro || '').slice(0, 160)}). Conferir a conexão.`, dono: 'O WhatsApp do teu negócio desconectou da Maia, então eu parei de responder os clientes por lá. A equipe já está ligando de novo e te avisa por aqui.' }).catch(() => null)
  }
  await db.insere('msgs', { conversa_id: cv.id, negocio_id: cv.negocio_id, autor, tipo, texto, midia_id, wamid: r.wamid || null, status: r.na_fila ? 'na_fila' : r.ok ? 'enviado' : 'falhou' })
  await db.atualiza('conversas', { id: cv.id }, { ultima_msg: texto.slice(0, 200), ultima_msg_em: new Date().toISOString() })
  return r
}

// o envio de verdade, pelo número certo
async function sai(cv: any, s: Saida): Promise<Envio> {
  if (simuladaCv(cv)) return simulado()
  if (cv.canal === 'cliente') {
    const neg = await db.um('negocios', { id: cv.negocio_id })
    if (!atendimentoLigado(neg)) return simulado()   // negócio sem WhatsApp conectado, ou atendimento ainda desligado pela equipe
    const w = waDoNegocio(neg)!
    const atual = (await db.um('conversas', { id: cv.id })) || cv
    if (!janelaAberta(atual)) return { ok: false, erro: 'fora da janela de 24 h: só com modelo (mandaModeloCliente)' }
    return s.tipo === 'imagem' ? enviaImagemNeg(w, cv.telefone, s.link!, s.texto) : s.tipo === 'video' ? enviaVideoNeg(w, cv.telefone, s.link!, s.texto) : enviaTextoNeg(w, cv.telefone, s.texto)
  }
  // canal do dono: o número da Maia. Fora da janela de 24 h, só modelo aprovado: guarda na fila e chama o dono.
  const atual = (await db.um('conversas', { id: cv.id })) || cv
  if (!janelaAberta(atual)) { await enfileira(atual, s); return { ok: true, na_fila: true } }
  return s.tipo === 'imagem' ? enviaImagem(cv.telefone, s.link!, s.texto) : s.tipo === 'video' ? enviaVideo(cv.telefone, s.link!, s.texto) : enviaTexto(cv.telefone, s.texto)
}

export async function mandaTexto(cv: any, texto: string, autor: 'maia' | 'equipe' | 'sistema' | 'dono' = 'maia') {
  return registra(cv, autor, texto, await sai(cv, { tipo: 'texto', texto }))
}
// 03/12: `registro` = o que fica salvo na conversa quando é diferente da legenda (a arte do bolão vai sem legenda, mas fica
// salva com o nome e o preço: quando o cliente responde em cima da imagem, a Maia sabe qual ele escolheu)
export async function mandaImagem(cv: any, link: string, legenda: string, autor: 'maia' | 'equipe' = 'maia', peca_id: string | null = null, registro: string | null = null) {
  return registra(cv, autor, '(imagem) ' + (registro || legenda), await sai(cv, { tipo: 'imagem', texto: legenda, link, peca_id }), 'imagem')
}
export async function mandaVideo(cv: any, link: string, legenda: string, autor: 'maia' | 'equipe' = 'maia', peca_id: string | null = null) {
  return registra(cv, autor, '(vídeo) ' + legenda, await sai(cv, { tipo: 'video', texto: legenda, link, peca_id }), 'video')
}

// 15/12 (Zart): o cartão do Pix com o botão "Copiar código Pix" (só canal do cliente, dentro da janela). Falhou: quem chamou manda o link
export async function mandaPixCliente(cv: any, p: import('./wa-negocio').PixCartao) {
  let r: Envio
  if (simuladaCv(cv)) r = simulado()
  else {
    const neg = await db.um('negocios', { id: cv.negocio_id })
    const atual = (await db.um('conversas', { id: cv.id })) || cv
    if (cv.canal !== 'cliente' || !atendimentoLigado(neg)) r = simulado()
    else if (!janelaAberta(atual)) r = { ok: false, erro: 'fora da janela de 24 h' }
    else r = await enviaPixNeg(waDoNegocio(neg)!, cv.telefone, p)
  }
  if (!r.ok) { await db.evento('pix_cartao_falhou', cv.negocio_id, { conversa_id: cv.id, erro: r.erro, codigo: r.codigo }).catch(() => null); return r }
  return registra(cv, 'maia', `(Pix copia e cola) R$ ${(p.centavos / 100).toFixed(2).replace('.', ',')} · ${p.item}`, r, 'pix')
}

// 08/11 (T12): a resposta em áudio pro cliente (só no canal do cliente, dentro da janela). caminho = arquivo no armazenamento
export async function mandaAudioCliente(cv: any, caminho: string, texto: string) {
  let r: Envio
  if (simuladaCv(cv)) r = simulado()
  else {
    const neg = await db.um('negocios', { id: cv.negocio_id })
    const atual = (await db.um('conversas', { id: cv.id })) || cv
    if (!atendimentoLigado(neg)) r = simulado()
    else if (!janelaAberta(atual)) r = { ok: false, erro: 'fora da janela de 24 h' }
    else r = await enviaAudioNeg(waDoNegocio(neg)!, cv.telefone, (await db.link(caminho, 3 * 86400))!)
  }
  return registra(cv, 'maia', '(áudio) ' + texto, r, 'audio')
}

// 08/11 (T12): mensagem pro DONO com botões de resposta rápida (no máximo 3, título até 20 letras). Dentro da janela de 24 h
// vai com os botões; fora dela, vai pra fila como texto (ele responde escrevendo "fechou" / "não fechou")
export async function mandaBotoes(cv: any, texto: string, botoes: { id: string; titulo: string }[]) {
  const comBotoes = `${texto} [${botoes.map(b => b.titulo).join('] [')}]`
  if (simuladaCv(cv)) return registra(cv, 'maia', comBotoes, simulado(), 'botoes')
  const atual = (await db.um('conversas', { id: cv.id })) || cv
  if (!janelaAberta(atual)) { await enfileira(atual, { tipo: 'texto', texto }); return registra(cv, 'maia', texto, { ok: true, na_fila: true }) }
  return registra(cv, 'maia', comBotoes, await enviaBotoes(cv.telefone, texto, botoes), 'botoes')
}

// o cliente do negócio fora da janela de 24 h: só modelo aprovado na conta do negócio (maia_retomada, maia_resposta)
export async function mandaModeloCliente(cv: any, nome: string, params: string[], registro: string) {
  let r: Envio
  if (simuladaCv(cv)) r = simulado()
  else {
    const neg = await db.um('negocios', { id: cv.negocio_id })
    r = atendimentoLigado(neg) ? await enviaModeloNeg(waDoNegocio(neg)!, cv.telefone, nome, params) : simulado()
  }
  return registra(cv, 'maia', registro, r, 'modelo')
}

// ---- 07/11 (piloto): a resposta do dono ou da equipe pro cliente, mesmo depois de 24 h ----
// Dentro da janela de 24 h: texto normal. Fora dela o WhatsApp recusa texto livre: a resposta fica guardada (msgs 'na_fila' +
// maia_eventos 'fila_cliente') e sai o modelo aprovado maia_resposta ("Já tenho a resposta da sua pergunta... Posso te mandar?").
// Quando o cliente responde, a janela abre e a fila é entregue (soltaFilaDoCliente, chamada na entrada do cliente).
// Sem o modelo aprovado: a resposta fica na fila (sai quando o cliente escrever) e a equipe e o dono são avisados. Nunca se perde.

// o status dos modelos do negócio na Meta, guardado por 1 h em maia_eventos 'modelos_status'.
// Conversa simulada (ou negócio sem WhatsApp ligado): vale o último status anotado (o teste anota), senão "aprovado".
export async function modeloAprovado(neg: any, cv: any, nome: string) {
  const ult = (await db.lista('eventos', { negocio_id: neg.id, tipo: 'modelos_status' }, { ordem: 'criado_em', desc: true, limite: 1 }))[0]
  if (simuladaCv(cv) || !atendimentoLigado(neg)) return (ult?.detalhe?.[nome] || 'APPROVED') === 'APPROVED'
  if (ult && Date.now() - Date.parse(ult.criado_em) < 3600e3 && ult.detalhe?.[nome] === 'APPROVED') return true
  const w = waDoNegocio(neg)
  if (!w?.waba) return false
  try {
    const { statusModelos } = await import('./modelos')
    const s: any = await statusModelos({ token: w.token, waba: w.waba })
    if (!s.ok) return false
    const st: Record<string, string> = {}
    for (const m of s.modelos || []) st[m.name] = m.status
    await db.evento('modelos_status', neg.id, st)
    return st[nome] === 'APPROVED'
  } catch { return false }
}

export async function mandaRespostaCliente(cv: any, texto: string, autor: 'maia' | 'equipe' | 'dono' = 'maia', assunto?: string | null) {
  const atual = (await db.um('conversas', { id: cv.id })) || cv
  if (janelaAberta(atual)) return { ...(await mandaTexto(atual, texto, autor)), como: 'texto' as const }
  const neg = await db.um('negocios', { id: atual.negocio_id })
  const msg = await db.insere('msgs', { conversa_id: atual.id, negocio_id: atual.negocio_id, autor, tipo: 'texto', texto, status: 'na_fila' })
  await db.evento('fila_cliente', atual.negocio_id, { conversa_id: atual.id, msg_id: msg.id, enviado: false })
  const lead = atual.lead_id ? await db.um('leads', { id: atual.lead_id }) : null
  const nome = String(lead?.nome || atual.nome || '').split(' ')[0]
  // 08/11 (T2): o modelo no tom do negócio (maia_resposta_voce no "você"); se ele não estiver aprovado, o da outra versão
  const { modelosEmOrdem, nomeNoModelo } = await import('./modelos')
  let modelo: string | null = null
  for (const nm of modelosEmOrdem(neg, 'maia_resposta')) if (await modeloAprovado(neg, atual, nm)) { modelo = nm; break }
  if (modelo) {
    // um modelo só por conversa enquanto o cliente não responde (o resto espera junto na fila)
    const ja = (await db.lista('eventos', { negocio_id: atual.negocio_id, tipo: 'modelo_cliente' }, { ordem: 'criado_em', desc: true, limite: 20 }))
      .find(e => e.detalhe?.conversa_id === atual.id && e.detalhe?.ok && Date.now() - Date.parse(e.criado_em) < 24 * 3600e3)
    if (ja) return { ok: true, na_fila: true, como: 'fila' as const, modelo }
    if (!assunto && lead) {
      const perg = (await db.lista('lead_eventos', { lead_id: lead.id, tipo: 'pergunta_cliente' }, { ordem: 'criado_em', desc: true, limite: 1 }))[0]
      assunto = perg?.detalhe?.pergunta || lead.produto || null
    }
    const r = await mandaModeloCliente(atual, modelo, [nome || 'tudo bem', nomeNoModelo(neg, modelo), String(assunto || (/_voce(_v2)?$/.test(modelo) ? 'o que você perguntou' : 'o que tu perguntou')).slice(0, 120)], `(modelo ${modelo}) avisando que a resposta está pronta`)
    await db.evento('modelo_cliente', atual.negocio_id, { conversa_id: atual.id, modelo, ok: r.ok, erro: r.erro || null })
    if (!r.ok) await avisaEquipe(`o modelo ${modelo} não saiu`, `${neg?.nome}: ${r.erro || '?'} (a resposta pro cliente ficou guardada e sai quando ele escrever)`, atual.negocio_id)
    return { ok: true, na_fila: true, como: 'modelo' as const, modelo, modelo_ok: r.ok }
  }
  // 13/11 (problema técnico, pendencias.ts): avisa só a equipe; o recado pro dono espera a equipe aprovar no painel
  const { problemaTecnico } = await import('./pendencias')
  await problemaTecnico(neg, { tipo: 'maia_resposta não aprovado', equipe: `uma resposta pro cliente ${nome || atual.telefone} ficou guardada (passou 24 h da última mensagem dele e o modelo maia_resposta não está aprovado). Sai quando ele escrever de novo.`,
    dono: `Ó, a resposta pro ${nome || 'cliente'} ficou guardada: já passou 24 h da última mensagem dele e o WhatsApp só deixa mandar com o modelo aprovado, que ainda não saiu. Ela vai assim que ele escrever de novo, e a equipe já está vendo.` }).catch(() => null)
  return { ok: true, na_fila: true, como: 'fila' as const, modelo: null }
}

// o cliente escreveu (a janela abriu): entrega as respostas guardadas, na ordem
export async function soltaFilaDoCliente(cv: any) {
  const fila = (await db.lista('eventos', { negocio_id: cv.negocio_id, tipo: 'fila_cliente' }, { ordem: 'criado_em' })).filter(e => !e.detalhe?.enviado && e.detalhe?.conversa_id === cv.id)
  let entregues = 0
  for (const e of fila) {
    const m = await db.um('msgs', { id: e.detalhe.msg_id })
    if (!m) { await db.atualiza('eventos', { id: e.id }, { detalhe: { ...e.detalhe, enviado: true, sumiu: true } }); continue }
    const r = await sai(cv, { tipo: 'texto', texto: m.texto })
    await db.atualiza('msgs', { id: m.id }, { status: r.ok ? 'enviado' : 'falhou', wamid: r.wamid || null, criado_em: new Date().toISOString() })
    await db.atualiza('eventos', { id: e.id }, { detalhe: { ...e.detalhe, enviado: true, ok: r.ok } })
    if (r.ok) entregues++
    else await avisaEquipe('resposta guardada não saiu', `${String(m.texto).slice(0, 120)} (${r.erro || '?'})`, cv.negocio_id)
  }
  return entregues
}

// ---- a fila do dono (fora da janela de 24 h) ----
const resumoFila = (itens: Saida[]) => {
  // 13/11 (relatorios.ts): a análise dos anúncios (imagem ou texto) e o relatório do mês também têm nome próprio
  const ehAnalise = (i: Saida) => /^Análise dos anúncios\b/.test(i.texto || '')
  const pecas = itens.filter(i => i.tipo !== 'texto' && !ehAnalise(i)).length
  // 13/11: o resumo da semana tem nome próprio no modelo ("novidades do X pra ti: o resumo da semana")
  const resumo = itens.some(i => i.tipo === 'texto' && /^Resumo da semana\b/.test(i.texto))
  const analises = itens.filter(ehAnalise).length, analise = analises > 0
  const mes = itens.some(i => i.tipo === 'texto' && /^Relatório do mês\b/.test(i.texto))
  // 30/11 (pedido-boloes.ts e pauta-semana.ts): o pedido dos bolões do dia e a pauta de gravação também têm nome próprio
  const boloes = itens.some(i => i.tipo === 'texto' && /bolões de hoje/.test(i.texto || '') && /^(Bom dia|Ó, ainda não chegou)/.test(i.texto || ''))
  // 01/12: a pauta agora vai como link ("A pauta de gravação ... está aqui"), e o pedido de material por performance também
  const pauta = itens.some(i => i.tipo === 'texto' && /^(Pauta (de gravação|extra)|A pauta de gravação)/.test(i.texto || ''))
  const material = itens.some(i => i.tipo === 'texto' && /^O pedido de vídeos e fotos/.test(i.texto || ''))
  const textos = itens.length - pecas - analises - (resumo ? 1 : 0) - (mes ? 1 : 0) - (boloes ? 1 : 0) - (pauta ? 1 : 0) - (material ? 1 : 0)
  return [boloes ? 'o pedido da lista dos bolões de hoje' : '', pauta ? 'a pauta do que gravar pros posts da semana' : '', material ? 'o pedido de vídeos e fotos pros anúncios' : '', resumo ? 'o resumo da semana' : '', mes ? 'o relatório do mês' : '', analise ? 'a análise dos anúncios' : '', pecas ? `${pecas} ${pecas === 1 ? 'anúncio novo' : 'anúncios novos'} pra tu aprovar` : '', textos > 0 ? `${textos} ${textos === 1 ? 'recado' : 'recados'}` : ''].filter(Boolean).join(' e ')
}
export const resumoDaFila = resumoFila
// o envio falhou por causa do modelo (não existe, não aprovado, pausado, parâmetros diferentes): vale tentar o outro
const erroDeModelo = (r: any) => [132000, 132001, 132005, 132007, 132012, 132015, 132016].includes(Number(r?.codigo)) || /template/i.test(String(r?.erro || ''))
async function enfileira(cv: any, s: Saida) {
  await db.evento('fila_dono', cv.negocio_id, { conversa_id: cv.id, ...s, enviado: false })
  // chama o dono com o modelo aprovado, no máximo uma vez a cada 6 h por conversa
  // 30/11: "por conversa" de verdade (antes valia pro negócio inteiro: o pedido dos bolões pra equipe às 7h45 segurava o modelo
  // pro dono até a tarde). A fila que o modelo resume é só a desta conversa, e o nome é o de quem recebe (o dono ou alguém da equipe)
  const ult = (await db.lista('eventos', { negocio_id: cv.negocio_id, tipo: 'modelo_dono' }, { ordem: 'criado_em', desc: true, limite: 30 })).find(e => !e.detalhe?.conversa_id || e.detalhe.conversa_id === cv.id)
  if (ult && Date.now() - Date.parse(ult.criado_em) < 6 * 3600e3) return
  const neg = await db.um('negocios', { id: cv.negocio_id })
  const fila = (await db.lista('eventos', { negocio_id: cv.negocio_id, tipo: 'fila_dono' })).filter(e => !e.detalhe?.enviado && (!e.detalhe?.conversa_id || e.detalhe.conversa_id === cv.id)).map(e => e.detalhe as Saida)
  const ehDono = !neg?.dono_whatsapp || foneDono(neg.dono_whatsapp) === foneDono(cv.telefone)
  const nome = String((ehDono ? neg?.dono_nome || cv.nome : cv.nome) || '').split(' ')[0] || (ehDono ? 'tudo bem' : 'pessoal')
  // 01/12: maia_novidades_v2 (sem o "do" fixo; o {{2}} vai com o artigo certo: "da Lotérica do Zart") quando a Meta já aprovou;
  // senão, ou se o envio dele falhar por causa do modelo, o maia_novidades de antes. MAIA_MODELO_DONO, se definido, manda.
  const resumo = resumoFila(fila) || 'novidades'
  const antigo = (m: string) => enviaModelo(cv.telefone, m, 'pt_BR', [nome, neg?.nome || 'teu negócio', resumo])
  const v2 = () => enviaModelo(cv.telefone, 'maia_novidades_v2', 'pt_BR', [nome, neg?.nome ? doNeg(neg) : 'do teu negócio', resumo])
  const fixo = process.env.MAIA_MODELO_DONO
  let modelo = fixo || 'maia_novidades', r: any
  if (fixo === 'maia_novidades_v2' || (!fixo && await modeloDoDonoAprovado('maia_novidades_v2'))) {
    modelo = 'maia_novidades_v2'
    r = await v2()
    if (!r.ok && erroDeModelo(r)) {
      if (!fixo) anotaStatusModeloDono(null)
      modelo = 'maia_novidades'
      r = await antigo(modelo)
    }
  } else r = await antigo(modelo)
  await db.evento('modelo_dono', cv.negocio_id, { conversa_id: cv.id, modelo, ok: r.ok, erro: (r as any).erro || null })
  if (!r.ok) await avisaEquipe('o modelo pro dono não saiu', `${neg?.nome}: ${(r as any).erro || '?'} (as mensagens ficaram na fila até ele escrever)`, cv.negocio_id)
}

// o dono escreveu (a janela abriu): entrega o que estava na fila, na ordem em que entrou
export async function soltaFilaDoDono(cv: any) {
  const fila = (await db.lista('eventos', { negocio_id: cv.negocio_id, tipo: 'fila_dono' }, { ordem: 'criado_em' })).filter(e => !e.detalhe?.enviado && e.detalhe?.conversa_id === cv.id)
  for (const e of fila) {
    const s = e.detalhe as Saida
    const r = s.tipo === 'imagem' ? await enviaImagem(cv.telefone, s.link!, s.texto) : s.tipo === 'video' ? await enviaVideo(cv.telefone, s.link!, s.texto) : await enviaTexto(cv.telefone, s.texto)
    const tentativas = ((e.detalhe as any)?.tentativas || 0) + 1
    // falhou: volta pra fila (até 3 tentativas; depois a equipe é avisada)
    await db.atualiza('eventos', { id: e.id }, { detalhe: { ...s, conversa_id: cv.id, enviado: r.ok || tentativas >= 3, ok: r.ok, tentativas, wamid: r.wamid || null } })
    if (!r.ok && tentativas >= 3) await avisaEquipe('mensagem pro dono não saiu', `${s.texto.slice(0, 120)} (${(r as any).erro || '?'})`, cv.negocio_id)
    if (s.peca_id && r.wamid) await db.atualiza('pecas', { id: s.peca_id }, { wamid_envio: r.wamid })
  }
  return fila.length
}

// 01/12 (Lotérica do Zart): o que foi pra fila de uma conversa com a equipe/dono que AINDA está com a janela de 24 h aberta só
// saía quando a pessoa escrevesse de novo (os stories de resultados ficaram parados). A rotina de hora em hora entrega agora.
export async function soltaFilasAbertas() {
  const pend = (await db.lista('eventos', { tipo: 'fila_dono' }, { ordem: 'criado_em', desc: true, limite: 400 })).filter(e => !e.detalhe?.enviado && e.detalhe?.conversa_id)
  const ids = [...new Set(pend.map(e => String(e.detalhe.conversa_id)))]
  let soltas = 0
  for (const id of ids) {
    const cv = await db.um('conversas', { id })
    if (!cv || !janelaAberta(cv)) continue
    soltas += await soltaFilaDoDono(cv).catch(() => 0)
  }
  return { conversas: ids.length, mensagens: soltas }
}

// acha ou cria a conversa (por negócio, canal e telefone)
export async function conversa(negocio_id: string, canal: 'dono' | 'cliente', telefone: string, extra: { nome?: string | null; lead_id?: string | null } = {}) {
  const tel = fone(telefone)
  let cv = await db.um('conversas', { negocio_id, canal, telefone: tel })
  if (cv) return cv
  try {
    cv = await db.insere('conversas', { negocio_id, canal, telefone: tel, nome: extra.nome || null, lead_id: extra.lead_id || null, simulada: ehSimulado(tel) })
  } catch (e: any) { if (/duplicate|23505/.test(e.message)) cv = await db.um('conversas', { negocio_id, canal, telefone: tel }); else throw e }
  return cv!
}

// a conversa da Maia com o dono de um negócio
// 02/12 (bateria de testes no computador): com MAIA_TESTE_LOCAL=1 o aviso pro dono e pra equipe cai numa conversa simulada (nunca no WhatsApp de verdade)
const foneTeste = () => (process.env.MAIA_TESTE_LOCAL === '1' && !process.env.VERCEL ? '5500000000001' : '')
export async function conversaDoDono(neg: any) { if (foneTeste()) return conversa(neg.id, 'dono', foneTeste(), { nome: 'teste' }); return conversa(neg.id, 'dono', neg.dono_whatsapp, { nome: neg.dono_nome }) }

// 01/12 (Lotérica do Zart): o OPERACIONAL (comprovante, cliente querendo fechar, pergunta de cliente, peça pra aprovar, retomada,
// conversa que voltou) vai pra quem o negócio escolheu em meta.operacao = { whatsapp, nome }. O dono fica só com os resultados
// (venda nova, estratégia, relatório, verba). Sem meta.operacao, tudo segue indo pro dono, como antes.
export function foneDaOperacao(neg: any) {
  const t = foneDono(String(neg?.meta?.operacao?.whatsapp || ''))
  return t.length >= 12 ? t : ''
}
export function nomeDaOperacao(neg: any) {
  return foneDaOperacao(neg) ? String(neg.meta.operacao.nome || '') : String(neg?.dono_nome || '')
}
export async function conversaDaOperacao(neg: any) {
  if (foneTeste()) return conversaDoDono(neg)
  const t = foneDaOperacao(neg)
  return t ? conversa(neg.id, 'dono', t, { nome: neg.meta.operacao.nome || null }) : conversaDoDono(neg)
}

// o negócio de quem escreveu pro número da Maia (o dono ou alguém da equipe dele), ou null
// 23/11 (Teste Guto): o fone() do Oito trata 11 dígitos começando com 519 como PERU (51 9…), e é exatamente o celular de Porto
// Alegre digitado sem o 55: o dono ficava salvo sem o 55 e a Maia não o reconhecia (a mensagem dele caía no agente do Oito e a
// fila do 👍 não saía). A Maia só atende o Brasil: 10 ou 11 dígitos com DDD válido ganham o 55, sempre.
export function foneDono(raw: string) {
  const d = String(raw || '').replace(/\D/g, '')
  if ((d.length === 10 || d.length === 11) && /^[1-9][1-9]/.test(d)) return '55' + d
  return d
}
export async function negocioDoTelefone(telefone: string) {
  const tel = fone(telefone)
  const alt = /^55\d{10}$/.test(tel) ? tel.slice(0, 4) + '9' + tel.slice(4) : /^55\d{2}9\d{8}$/.test(tel) ? tel.slice(0, 4) + tel.slice(5) : ''
  // 23/11: também acha o dono salvo SEM o 55 (cadastro antigo, antes do foneDono)
  for (const t of [tel, alt, tel.replace(/^55/, ''), alt.replace(/^55/, '')].filter(Boolean)) {
    const n = await db.um('negocios', { dono_whatsapp: t })
    if (n && n.status !== 'cancelado') return n
  }
  const todos = await db.lista('negocios')
  return todos.find(n => n.status !== 'cancelado' && (n.equipe_whatsapp || []).some((x: string) => x === tel || x === alt)) || null
}

// avisa a equipe da escola (o Guto, no celular). No modo local só anota.
export async function avisaEquipe(titulo: string, texto: string, negocio_id: string | null = null, urgente = false) {
  // 19/12 (Guto: "a Maia tá o tempo inteiro me mandando coisas"): o que não é urgente (pra aprovar, informativo) não sai na hora;
  // fica anotado e vai no resumo das 8h (lib/maia/resumo-guto.ts). Urgente (o dono chamou, falhou, não postou...) sai na hora
  const { vaiProResumo } = await import('./resumo-guto')
  const resumo = vaiProResumo(titulo, urgente)
  await db.evento('aviso_equipe', negocio_id, { titulo, texto, ...(resumo ? { resumo: true } : {}) })
  if (resumo) return
  if (maiaLocal() || process.env.MAIA_SEM_AVISO === '1') { console.log(`[aviso equipe] ${titulo}: ${texto}`); return }
  // 03/12 (vitrine.ts): o negócio de demonstração nunca chama a equipe (fica só o evento)
  if (negocio_id && await import('./vitrine').then(v => v.vitrinePorId(negocio_id)).catch(() => false)) return
  // 15/12 (Guto: "todas minhas notificações pela Maia"): vai pro WhatsApp do Guto pelo número central da Maia (lib/aviso-guto);
  // o push do ntfy de antes ficou só de reserva, se o número da Maia falhar
  const { avisaGuto, pushReserva } = await import('@/lib/aviso-guto')
  const t = 'Maia · ' + titulo, corpo = texto.slice(0, 1500)
  await avisaGuto(t, corpo, { sem_prefixo: true, curto: `${t}: ${corpo}`, reserva: () => pushReserva(t, corpo.slice(0, 300), urgente ? 4 : 3) }).catch(() => null)
}
