// Maia: o atendimento dos CLIENTES do negócio (03/11). Ela responde como a assistente virtual do negócio,
// leva a conversa até a venda e mexe no funil sozinha (etapa, ganho com valor, perdido com motivo, retomada).
// O canal de verdade (o WhatsApp do próprio negócio) só abre com o Tech Provider. Até lá roda na simulação
// (painel e testes), e o cérebro já fica pronto e testado.
import { doNeg, noNeg } from './artigo'
import { maiaDb as db } from './db'
import { comFerramentas, type Ferramenta } from './ia'
import { respondeMisto, modeloBarato, modeloForte } from './misto'
import { valorAntesDoPreco } from './preco'
import { limiteRespostas, respostasHoje } from './limite'
import { iaDoDia, novasNaHora, avisaUmaVez } from './limites'
import { vozLigada, audioDaResposta } from './voz'
import { jeitoAtendimento, tomDoNegocio, noTomDoNegocio } from './tom'
import { prazoResposta, diasDoNegocio } from './horario'
import { avisoPrivacidade, respostaJaAvisa } from './lgpd'
import { conversa, mandaTexto, conversaDoDono, conversaDaOperacao, avisaEquipe, soltaFilaDoCliente, mandaAudioCliente } from './canal'
import { novoLead, clienteRespondeu, mudaEtapa, ganhou, perdeu, agendaFollowup, agendaRetomada, adiaComData, FOLLOWUP_DIAS, type Etapa } from './funil'
import { anotaClique } from './conversoes'
import { comPendencias } from './pendencias'
import { respostaFixa } from './fixas'
import { origemDoTexto } from './social'
import { menuLigado, lojaAberta, quandoVolta, escolhaDoMenu, jaPedeBolao, textoMenu, textoAtendente, ofereceu, passouPeloMenu, RODAPE, DICA_BOLOES } from './menu-inicial'   // 09/12: menu com atendente (Zart)
import { codigoPremio } from './premio-codigo'   // 07/12: o código do anúncio do prêmio da vez (#PREMIO-<JOGO>-<CONCURSO>)
import { textoDaMidia, midiaFalhou, ehComprovante, valorDoComprovante, pagadorDoComprovante, reais, COMPROVANTE, NAO_OUVIU, NAO_VIU, type MidiaCliente } from './midia-cliente'
import { textoRegrasAprendidas } from './aprendizado'   // 13/11 (aprendizado): as regras que a equipe aprovou
import { perfilDo, lotericaDo, horaDoPedido, type MotivoGatilho } from './ramo'
import { usaPortfolio } from './portfolio'   // 19/12: fotos dos trabalhos (tatuagem) pelo estilo   // 12/12: o perfil de cada ramo (advocacia, lotérica, ...)
import { regrasDoCadastro, regrasDaRetomada, fichaParaAtender, motivoDoCadastro, descontoAcima, semFrasesDeDesconto, limitesDoCadastro, fechamentoDo, regraDoFechamento, precoPersonalizadoDo } from './cadastro'

const semAc = (s: any) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')

// 08/11 (teste completo, #14 Olívia): o que o CLIENTE escreveu que pede gente de verdade NA HORA. Não depende da IA lembrar
// da ferramenta: o sistema passa a conversa sozinho (modo humano + aviso pro dono). Devolve o motivo, ou null.
export function gatilhoHumano(texto: string, neg: any = null): string | null {
  const s = semAc(texto)
  // 12/12 (ramo.ts): cada motivo é conferido em separado e o ramo pode desligar algum (na advocacia "meu salário atrasou" é o caso,
  // não reclamação). Sem negócio (testes antigos), valem todos, na mesma ordem de antes
  const fora: MotivoGatilho[] = neg ? perfilDo(neg).gatilhosFora : []
  const casos: [MotivoGatilho, string, () => boolean][] = [
    ['pessoa', 'o cliente pediu pra falar com uma pessoa', () => /\b(falar|fala|falo|conversar|atendimento|atendid[oa]|chama|chamar|chame|passa|passar|me passe|transfer\w*)\b[^.?!]{0,20}\b(com )?(uma pessoa|pessoa de verdade|alguem de verdade|um humano|humano|humana|atendente|o dono|a dona|o responsavel|a responsavel|o gerente|a gerente|alguem da (loja|equipe|empresa))\b/.test(s)
      || /\b(quero|preciso de|tem) (um|uma|alguma?|algum) (pessoa|atendente|humano)\b/.test(s)
      || /\b(nao quero|chega de) (falar com )?(robo|maquina|bot|uma ia|ia)\b/.test(s)],
    ['devolucao', 'o cliente pediu devolução ou reembolso', () => /\b(dinheiro de volta|reembolso|reembolsar|estorno|estornar|devolucao|devolver (o|meu) dinheiro|quero devolver|cancelar (o|meu) pedido)\b/.test(s)],
    ['reclamacao', 'reclamação do cliente', () => /\b(veio|chegou|recebi)\b[^.?!]{0,20}\b(errad|estragad|quebrad|faltando|amassad|mofad|vencid)|\b(nao chegou|nao entregaram|ninguem entregou|atrasou|que absurdo|absurdo|reclama\w*|pessim\w*|horrivel|decepcion\w*|procon|nunca mais compro|falta de respeito|descaso)\b/.test(s)],
    ['apagar_dados', 'o cliente pediu pra apagar os dados dele', () => /\b(apag\w*|exclu\w*|delet\w*|remov\w*)\b[^.?!]{0,25}\b(meus dados|meu numero|meu telefone|meu cadastro|minhas mensagens|minhas informacoes|meu contato)\b/.test(s)],
    // 07/12 (Zart, Samuel: "Confere meu bolao" e a Maia ofereceu mais cotas): conferência de bolão/aposta/prêmio é com a equipe, na hora
    // "ver os bolões" é venda (não entra): só conta com "conferir", ou "ver/olhar" + MEU/MINHA
    ['conferir_bolao', 'o cliente pediu pra conferir o bolão ou o prêmio', () => /\b(confer\w*|checa\w*)\b[^.?!]{0,15}\b(bolao|boloes|cota|cotas|jogo|jogos|aposta|apostas|bilhete|premio|resultado)\b/.test(s)
      || /\b(ve|ver|olha|olhar|da uma olhada)\b[^.?!]{0,10}\b(meu|minha|meus|minhas)\s+(bolao|boloes|cota|cotas|jogo|jogos|aposta|apostas|bilhete)\b/.test(s)
      || /\b(ganhei|ganhamos|acertei|acertamos|fiz a quina|fiz a quadra|fiz \d+ pontos|saiu (algum |o )?premio|deu premio|tem premio)\b/.test(s)],
  ]
  for (const [k, motivo, bate] of casos) if (!fora.includes(k) && bate()) return motivo
  return null
}

// 08/11 (teste completo): a RESPOSTA da IA diz que passou (ou vai passar) a conversa pra uma pessoa. Se ela disse e não chamou a
// ferramenta, o sistema passa (o cliente nunca fica esperando uma pessoa que não vem). "perguntou": a IA perguntou algo ao dono
// nessa resposta (aí "o dono vai cuidar" é sobre a pergunta, não é passar a conversa)
export function respostaPassou(t: string, perguntou = false, neg: any = null): boolean {
  const s = semAc(t)
  // 12/12 (ramo.ts): o jeito de passar do ramo (advocacia: "a Dra. já está com o seu caso e vai te chamar")
  const extra = neg ? perfilDo(neg).passouExtra : null
  if (extra && extra.test(s)) return true
  if (/\b(passar|passei|passando|transferir|transferi|transferindo|encaminhar|encaminhei|encaminhando|repassar|repassei)\b[^.?!]{0,25}\b(conversa|atendimento)\b/.test(s)) return true
  // 28/11 (teste da lotérica): "já passei teu pedido pra equipe", "vou passar pra eles" e "eles respondem aqui mesmo" sem a ferramenta
  if (!perguntou && /\b(passar|passei|passando|encaminhar|encaminhei|repassar|repassei)\b[^.?!]{0,30}\b(pra|para|pro|pros|com) (a |o )?(equipe|eles|elas|as gurias|o pessoal|time)\b/.test(s)) return true
  if (/\b(passar|passei|transferir|transferi|encaminhar|encaminhei)\b (voce|vc|te|o senhor|a senhora)\b[^.?!]{0,6}\b(pra|para|a|com)\b/.test(s)) return true
  if (/\b(uma pessoa|um atendente|uma atendente|alguem da (nossa )?(equipe|loja|empresa)|alguem de verdade|um humano)\b[^.?!]{0,25}\b(vai|ja vai|ira|responde|retorna|entra em contato|fala com)\b/.test(s)) return true
  if (!perguntou && /\b(o dono|a dona|o responsavel|a responsavel|a equipe)\b[^.?!]{0,12}\b(vai|ja vai|ira)\b[^.?!]{0,12}\b(cuidar|atender|entrar em contato|falar com|chamar)/.test(s)) return true
  // 02/12: a frase nova da passagem ("Já chamei a equipe aqui pra continuar contigo")
  if (!perguntou && /\b(chamei|vou chamar|ja chamei)\b[^.?!]{0,12}\b(a equipe|o pessoal|o time|alguem da equipe)\b/.test(s)) return true
  // 08/11 (reteste, #17): "Já encaminhei seu pedido de reembolso para o responsável"
  if (!perguntou && /\b(passei|encaminhei|repassei|vou passar|vou encaminhar)\b[^.?!]{0,35}\b(para|pro|pra|ao)\b (o |a )?(responsavel|dono|dona|equipe|gerente)\b/.test(s)) return true
  return false
}

// 08/11 (reteste, #17): na passagem pro dono a IA às vezes ainda pedia "me conta o que aconteceu", mas quem responde agora é o
// dono (ela não volta). Na passagem, a frase que pede detalhe ao cliente sai: fica só o aviso de que a pessoa vai falar com ele
const PEDE_DETALHE = /\b(me (conta|conte|contar|diz|diga|dizer|explica|explique|explicar|fala|fale|falar|passa|passe|manda|mande|mandar|envia|envie|enviar|adianta|adiante)|pode(ria)? (me )?(contar|dizer|explicar|detalhar|descrever|adiantar|mandar|enviar|passar|informar)|consegue (me )?(contar|dizer|explicar|detalhar|descrever|adiantar|mandar|enviar|passar|informar)|conta (pra|para) (mim|gente|nos)|o que (aconteceu|houve|ocorreu)|qual (foi|e) o (problema|numero do pedido|pedido)|mais detalhes|algum detalhe)\b/
export function semPedirDetalhes(t: string): string {
  return String(t || '').split(/(?<=[.!?])\s+/).filter(f => !PEDE_DETALHE.test(semAc(f))).join(' ').trim()
}

// uma mensagem de cliente que chegou no WhatsApp do negócio. referral = o anúncio de onde veio (CTWA), quando vier
// 07/11 (piloto): d.tipo 'audio' ou 'image' com d.midia (o arquivo já baixado) vira texto: transcrição ou descrição (midia-cliente.ts)
const fim8 = (t: any) => String(t || '').replace(/\D/g, '').slice(-8)
export function ehDaEquipe(neg: any, telefone: string) {
  const alvo = fim8(telefone)
  if (alvo.length < 8) return false
  const lista = [neg?.dono_whatsapp, ...(Array.isArray(neg?.equipe_whatsapp) ? neg.equipe_whatsapp : []), neg?.meta?.operacao?.whatsapp, ...(Array.isArray(neg?.meta?.numeros_da_equipe) ? neg.meta.numeros_da_equipe : [])]
  return lista.some(t => fim8(t) === alvo)
}

// avisos pro dono/equipe não mostram CPF nem o telefone inteiro do cliente
const linkWa = (t: string) => { const d = String(t || '').replace(/\D/g, ''); return d.length >= 10 ? `https://wa.me/${d.length <= 11 ? '55' + d : d}` : finalFone(t) }
const finalFone = (t?: string | null) => { const d = String(t || '').replace(/\D/g, ''); return d.length >= 4 ? `final ${d.slice(-4)}` : 'sem número' }
const semCpf = (t: string) => String(t || '').replace(/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g, '(CPF anotado)')

export async function recebeDoCliente(neg: any, d: { telefone: string; nome?: string | null; texto: string; wamid?: string | null; referral?: { source_id?: string; headline?: string; ctwa_clid?: string | null; source_url?: string | null } | null; tipo?: string | null; midia?: MidiaCliente | null; legenda?: string | null; campos?: string[] | null }) {
  if (d.wamid && (await db.um('msgs', { wamid: d.wamid }))) return null
  // 01/12 (Lotérica do Zart): a Amanda mandou fotos de bilhete do celular PESSOAL pro número da loja e virou "cliente" (com
  // comprovante cobrado depois). Número do dono, da equipe, de quem cuida da operação ou da lista meta.numeros_da_equipe não é
  // cliente: a mensagem não entra no funil e a Maia não responde
  if (ehDaEquipe(neg, d.telefone)) return null
  // 14/11 (recado.ts): a resposta a um RECADO PRA BASE. "Não quero receber"/SAIR: sai da lista na hora (sem funil e sem IA);
  // "Quero participar": vai pro funil e o time do negócio fecha (lá embaixo); outra resposta: a Maia atende sabendo do recado
  const rb: any = d.tipo === 'audio' || d.tipo === 'image' ? null : await import('./recado').then(r => r.respostaDaBase(neg, { telefone: d.telefone, texto: d.texto })).catch(() => null)
  if (rb?.tipo === 'saiu') {
    const { textoSaiu } = await import('./recado')
    const cvS = await conversa(neg.id, 'cliente', d.telefone, { nome: d.nome })
    const janela = new Date(Date.now() + 24 * 3600e3).toISOString()
    await db.insere('msgs', { conversa_id: cvS.id, negocio_id: neg.id, autor: 'cliente', tipo: 'texto', texto: d.texto, wamid: d.wamid || null, status: 'recebido' }).catch(() => null)
    await db.atualiza('conversas', { id: cvS.id }, { ultima_msg: String(d.texto).slice(0, 200), ultima_msg_em: new Date().toISOString(), janela_ate: janela, nao_lidas: (cvS.nao_lidas || 0) + 1 })
    await mandaTexto({ ...cvS, janela_ate: janela }, textoSaiu(neg)).catch(() => null)
    return { cv: cvS as any, lead: null as any, responder: false, entregues: 0, saiu: true }
  }
  // 06/11: sem anúncio, o texto pronto do link do perfil ("Vim pelo Instagram") marca a origem (só na 1ª mensagem: lead que já existe fica como está)
  // 01/12 (funil-anuncio.ts): o botão do WhatsApp do site do negócio põe o código da visita no fim da mensagem (#Z…). A Maia
  // confere o código no rastro do site: se a visita veio do anúncio, o lead novo nasce com origem 'anuncio' e o lead ganha o
  // evento 'site' (é o CONVERSOU do funil do anúncio). Sem código, ou código que o site não viu: segue como antes
  const doSite = rb || d.referral?.source_id ? null : await import('./funil-anuncio').then(m => m.origemDoSite(neg, d.texto)).catch(() => null)
  // 07/12 (premio-codigo.ts): a mensagem do site traz #PREMIO-<JOGO>-<CONCURSO> quando a pessoa veio do anúncio do prêmio da vez:
  // o lead novo nasce com origem 'anuncio', anuncio_ref 'premio-da-vez:<jogo>-<concurso>' e o jogo no produto; o evento fica no lead
  const premio = rb ? null : codigoPremio(d.texto)
  // 23/12: veio do anúncio mas a Meta não mandou qual (sem etiqueta, ou etiqueta sem o id): conta como anúncio e fica anotado
  const semEtiqueta = !rb && !d.referral?.source_id && !doSite && !premio && (!!d.referral?.ctwa_clid || await import('./funil-anuncio').then(m => m.anuncioSemEtiqueta(neg, d.texto)).catch(() => false))
  let lead = await novoLead(neg.id, { telefone: d.telefone, nome: d.nome, origem: rb ? 'base' : d.referral?.source_id ? 'anuncio' : doSite?.anuncio || premio || semEtiqueta ? 'anuncio' : origemDoTexto(d.texto) || 'organico', anuncio_ref: rb ? null : d.referral?.source_id || premio?.ref || null, produto: rb?.recado?.titulo || (premio ? `${premio.nome} ${premio.concurso}` : null) })
  if (semEtiqueta && lead?.origem === 'anuncio' && !lead.anuncio_ref && !(await db.um('lead_eventos', { lead_id: lead.id, tipo: 'anuncio_sem_etiqueta' }).catch(() => null)))
    await db.insere('lead_eventos', { negocio_id: neg.id, lead_id: lead.id, tipo: 'anuncio_sem_etiqueta', autor: 'maia', detalhe: { wamid: d.wamid || null, recebido: d.referral || null, campos: d.campos || null } }).catch(() => null)
  if (doSite) await import('./funil-anuncio').then(m => m.marcaSite(neg, lead, doSite)).catch(() => null)
  // 10/12 (capi-site.ts): veio do anúncio pelo site e o negócio liga meta.capi_site: o pixel recebe o Lead. Nunca derruba o atendimento.
  if (doSite?.anuncio) await import('./capi-site').then(m => m.leadDoSite(neg, lead)).catch(() => null)
  if (premio) await import('./premio-codigo').then(m => m.marcaPremio(neg, lead, premio)).catch(() => null)
  // 06/11: veio do clique no anúncio: guarda o ctwa_clid e avisa a Meta (LeadSubmitted). Nunca derruba o atendimento.
  if (d.referral?.ctwa_clid) await anotaClique(neg, lead, d.referral).catch(() => null)
  lead = await clienteRespondeu(lead)
  const cv = await conversa(neg.id, 'cliente', d.telefone, { nome: d.nome, lead_id: lead.id })
  if (!cv.lead_id) await db.atualiza('conversas', { id: cv.id }, { lead_id: lead.id })
  let texto = d.texto, tipo = 'texto', comprovante = false
  if (d.tipo === 'audio' || d.tipo === 'image' || (d.tipo === 'document' && d.midia)) {
    const m = await textoDaMidia(neg, cv, d.tipo === 'audio' ? 'audio' : 'image', d.midia || null, d.legenda)
    texto = d.tipo === 'document' ? m.texto.replace(/^\(mandou uma foto/, '(mandou um arquivo') : m.texto; tipo = d.tipo === 'audio' ? 'audio' : d.tipo === 'document' ? 'documento' : 'imagem'; comprovante = m.comprovante
  }
  await db.insere('msgs', { conversa_id: cv.id, negocio_id: neg.id, autor: 'cliente', tipo, texto, wamid: d.wamid || null, status: 'recebido' }).catch(() => null)
  await import('./acompanhamento').then(m => m.acompanhaPrimeiras(neg, cv)).catch(() => null)   // 13/11: aviso das primeiras conversas pra equipe
  // comprovante de pagamento: a Maia nunca confirma sozinha. Chama o dono pra conferir (a venda só é marcada quando ele confirma)
  if (comprovante) {
    // 08/12 (Zart, Douglas): o valor (e quem pagou) que a leitura da foto escreveu vai no evento e na pergunta. O dono responde
    // "sim"/"caiu" e a venda sai com esse valor, sem a Maia perguntar quanto foi (dono.ts, confirmaComprovante)
    const valor = valorDoComprovante(texto), pagador = pagadorDoComprovante(texto)
    const extra = { ...(valor != null ? { valor_comprovante: valor } : {}), ...(pagador ? { pagador } : {}) }
    await db.insere('lead_eventos', { negocio_id: neg.id, lead_id: lead.id, tipo: 'comprovante', autor: 'maia', detalhe: extra }).catch(() => null)
    const dcv = await conversaDaOperacao(neg)
    const nome = lead.nome || pagador || lead.telefone || 'Um cliente'
    const outro = pagador && lead.nome && !semAc(pagador).includes(semAc(lead.nome).split(' ')[0]) ? ` (no nome de ${pagador})` : ''
    await mandaTexto(dcv, await comPendencias(neg, `${nome} mandou comprovante${valor != null ? ' de ' + reais(valor) : ''}${outro}. Caiu? Responde sim ou não.`, { lead_id: lead.id })).catch(() => null)
    // 08/11 (teste completo, #20): o comprovante já é a pergunta pro dono (com prazo e lembrete). Se a IA também chamar
    // perguntar_ao_dono sobre o pagamento, não sai um 2º aviso (dedup em perguntar_ao_dono)
    await db.insere('lead_eventos', { negocio_id: neg.id, lead_id: lead.id, tipo: 'pergunta_cliente', autor: 'maia', detalhe: { pergunta: `mandou um comprovante de pagamento${valor != null ? ' de ' + reais(valor) : ''}: confere se caiu`, comprovante: true, prazo: prazoResposta(neg).quando, ...extra } }).catch(() => null)
  }
  await db.atualiza('conversas', { id: cv.id }, { ultima_msg: texto.slice(0, 200), ultima_msg_em: new Date().toISOString(), janela_ate: new Date(Date.now() + 24 * 3600e3).toISOString(), nao_lidas: (cv.nao_lidas || 0) + 1 })
  // 07/11 (piloto): a janela abriu: entrega as respostas do dono/equipe que esperavam (depois de 24 h, maia_resposta).
  // Se entregou, a Maia não responde por cima ("Pode mandar" → a resposta já foi)
  const entregues = await soltaFilaDoCliente({ ...cv, lead_id: lead.id }).catch(() => 0)
  if (rb?.recado) {
    const R = await import('./recado')
    if (rb.tipo === 'quero') {
      try { lead = await R.queroDoRecado(neg, { ...cv, lead_id: lead.id }, lead, rb.recado); return { cv: { ...cv, lead_id: lead.id } as any, lead, responder: false, entregues, quero: true } }
      catch (e: any) { await avisaEquipe('recado: o "quero" não foi passado', `${neg.nome}: ${String(e?.message || e).slice(0, 160)}`, neg.id) }
    } else await R.ligaAoRecado(neg, lead, rb.recado).catch(() => null)
  }
  // 09/12 (menu-inicial.ts): foi pra equipe pelo "2" do menu, ninguém da equipe respondeu e o cliente digitou 3: volta pra Maia
  let modo = cv.modo
  if (modo === 'humano' && tipo === 'texto' && menuLigado(neg) && escolhaDoMenu(texto) === '3' && await passouPeloMenu(cv).catch(() => false)) {
    await db.atualiza('conversas', { id: cv.id }, { modo: 'ia' })
    await db.evento('conversa_devolvida', neg.id, { conversa_id: cv.id, motivo: 'menu: o cliente digitou 3 (comprar bolões)', por: 'cliente' })
    modo = 'ia'
    await mandaTexto(await conversaDaOperacao(neg), `${lead.nome || 'O cliente'} (${finalFone(lead.telefone)}) digitou 3 e voltou pra comprar bolão comigo: não precisa mais atender esse.`).catch(() => null)
  }
  return { cv: { ...cv, lead_id: lead.id, modo } as any, lead, responder: modo === 'ia' && !entregues, entregues }
}

type Ctx = { humano: boolean; comprovante?: boolean; textoCliente?: string; fotos?: string[] }

// 08/11 (teste completo, etapa): recusa FIRME ("tá caro, não quero.", "desisti", "vou comprar na internet"), sem pergunta.
// Se a IA não marcou perdido, o sistema marca (com o motivo que dá pra tirar da frase). "Não quero glúten" não é recusa.
export function recusaFirme(t: string): string | null {
  const s = semAc(t)
  if (/\?/.test(s)) return null
  if (!/\b(nao quero(\s*[,.!]|\s*$|\s+mais\b|\s+nao\b|\s+obrigad)|desisti\w*|vou comprar (em outr|na internet|no concorrente|la)|comprei (em outr|no concorrente|na internet|la)|nao vou (querer|comprar|levar|fechar)|nao tenho mais interesse|sem interesse|deixa pra la)/.test(s)) return null
  if (/\b(caro|cara|preco|valor|salgado)\b/.test(s)) return 'preço: achou caro e disse que não quer'
  if (/\b(internet|outro lugar|outra loja|concorrente|comprei)\b/.test(s)) return 'vai comprar (ou comprou) em outro lugar'
  return 'o cliente disse que não quer'
}

// 08/11 (teste completo, etapa): o cliente disse que quer, com quantidade ("quero 2 caixas", "vou querer 1", "pode separar").
// Se a IA não mexeu no funil, o sistema põe em "proposta" (a mesma pergunta não pode deixar um em conversando e outro em proposta)
export function querComprar(t: string, neg: any = null) {
  const s = semAc(t)
  if (!/\?/.test(s) && /\b(fechado|pode (fazer|separar|reservar|anotar|mandar fazer|preparar))\b/.test(s)) return true
  // quantidade + algo que o negócio vende ("quero 2 caixas", "queria 1 caixa de 4"): "quero uma informação" não conta
  const base = semAc(JSON.stringify(neg?.contexto || {}))
  // "quero 1." sozinho (depois de saber o preço) também vale
  return [...s.matchAll(/\b(quero|queria|vou querer|vou levar|vou pegar|me ve|me manda|separa|reserva)\s+(\d+|uma?|duas|dois|tres|quatro|cinco|seis|meia duzia)(?:\s+(\p{L}+)|\s*(?=[.!,;]|$))/gu)]
    .some(m => !m[3] || (/^\d+$/.test(m[2]) && m[3] !== 'informacao') || (m[3].length >= 4 && base.includes(m[3].slice(0, 5))))
}

// 08/11 (teste completo, #12): o cliente recusou com todas as letras? (só aí vale "perdido")
export const recusou = (t: string) => /\b(nao (quero|vou (querer|comprar|levar|pedir|fechar|precisar)|preciso mais|tenho (mais )?interesse|me interessa|vai dar|da pra mim|compensa|obrigad[oa]?,? (nao|mas nao))|desist\w*|deixa (pra la|quieto)|esquece|comprei (em outr|no concorrente|la)|ja comprei|sem interesse|fica pra (proxima|outra))\b/.test(semAc(t))
// 13/11 (fechamento no time): o cliente quer FECHAR agora (pagar, pedir o Pix, agendar, marcar, reservar, "quero 2", "fechado").
// Com contexto.fechamento 'time' (o padrão), isso passa a conversa pro dono/time, mesmo se a IA esquecer a ferramenta.
// "Quanto custa?", "vocês entregam?" e "que horas abre?" não são fechamento: a Maia segue preparando o cliente
export function querFechar(t: string, neg: any = null): boolean {
  const s = semAc(t)
  if (!s.trim() || recusou(t)) return false
  // pagou: é o caminho do comprovante (o dono confere), não o de fechar
  if (/\b(ja paguei|paguei|pix feito|fiz o pix|comprovante)\b/.test(s)) return false
  // 28/11 (teste da lotérica): "amanhã eu compro", "depois eu vejo" é pra depois, não fechamento agora: vira retomada, não passagem
  // (marcar/agendar pra amanhã continua sendo fechamento: é o "pode ser amanhã" de serviço)
  if (/\b(amanha|depois|mais tarde|outro dia|outra hora|semana que vem|mes que vem|vou pensar|te aviso|te falo|vou ver)\b/.test(s) && !/\b(hoje|agora|ja quero|pode ser|marcar|agendar|horario|vaga|reserva)\b/.test(s)) return false
  // 28/11: pergunta de COMO comprar ("dá pra comprar de longe?", "posso pagar pelo WhatsApp?") é dúvida, não pedido de fechar
  if (/\?/.test(t) && /\b(da pra|posso|consigo|tem como|e possivel)\b[^?]*\b(comprar|pagar|jogar|fazer)\b[^?]*\b(de longe|sem ir|sem vir|pelo (whats|zap|whatsapp)|online|a distancia|daqui|de outra cidade|de fora)\b/.test(s)) return false
  if (querComprar(t, neg)) return true
  if (/\b(quero|queria|vou|posso|gostaria de|da pra|como (faco|eu faco) (pra|para)|bora|vamos)\s+(te\s+)?(pagar|fechar|comprar|agendar|marcar|reservar|encomendar|fazer o pedido|fazer a encomenda|fazer o pix|garantir)\b/.test(s)) return true
  if (/\b(manda|mande|passa|passe|qual (e |eh )?(a |o )?)\s*(a |o )?(chave( do)? pix|pix|link (de|do|pra) pagamento|dados (pra|para|do) (o )?pagamento)\b/.test(s)) return true
  if (pedePix(t)) return true   // 06/12: "ou manda chave" também é pedir o Pix
  if (/\b(tem|teria)\s+(um\s+)?(horario|vaga|hora)\s+(livre|disponivel|amanha|hoje|segunda|terca|quarta|quinta|sexta|sabado|domingo|pra|na|no|essa|esta|semana)\b|\bpode ser (amanha|hoje|segunda|terca|quarta|quinta|sexta|sabado|domingo|as \d|dia \d)/.test(s)) return true
  return /^\s*(fechado|vamos fechar|bora fechar)[\s.!]*$/.test(s)
}

// a resposta em cima de uma foto chega com "(respondendo a: (imagem) ...)": não é o que o cliente escreveu
const semCitacao = (t: string) => String(t || '').replace(/\(respondendo a:(?:[^()]|\([^()]*\))*\)/gi, ' ')
// 06/12 (Zart, Elis): "Ou manda chave" e a Maia respondeu "se quiser pagar por Pix é só me avisar". O cliente pediu o Pix (a chave,
// "pix", "quero pagar"): com o fechamento na Maia, a chave vai NA HORA com o valor (o sistema garante, mais abaixo)
export function pedePix(t: string): boolean {
  const s = semAc(semCitacao(t))
  if (/\bnao (precisa|quero|vou)\b[^.?!]{0,25}\b(chave|pix)\b/.test(s)) return false
  if (/\b(ja paguei|paguei|pix feito|fiz o pix)\b/.test(s)) return false
  return /\b(manda|mande|me manda|passa|passe|me passa|envia|envie|me envia|me da|me de|qual (e |eh )?)\s*(a |o |tua |sua |teu |seu )?(chave|pix)\b/.test(s)
    || /\bchave( do| de)? pix\b/.test(s)
    || /\b(pagar|pago|pagamento|pagar no|pagar pelo) (no |pelo |via |por |com )?pix\b/.test(s)
    || /\b(quero|vou|posso|como (faco|eu faco) (pra|para)) (fazer o pix|pagar)\b(?![^.?!/]{0,25}\b(no caixa|na loja|ai|la|pessoalmente|na hora|amanha|depois|no balcao|quando)\b)/.test(s)
    || /^\s*pix\s*[?!.]*\s*$/.test(s)
}
export const chavePixDo = (neg: any): string | null => { const c = neg?.contexto || {}; const v = c.pix ?? c.chave_pix; return typeof v === 'string' && v.trim() ? v.trim() : typeof v === 'number' ? String(v) : null }
// 06/12 (Zart, Elis): "Obg", "ok", "certo", emoji, "kkk" sozinhos. A Maia respondia cada um e repetia o horário e "teus dados estão
// anotados". Isso é confirmação, não pergunta ("fechado" não entra: pode ser o sim de uma compra)
export function soConfirmacao(t: string): boolean {
  const s = semAc(semCitacao(t)).trim()
  if (!s) return false
  const sem = s.replace(/[\p{Extended_Pictographic}\p{Emoji_Modifier}‍️⃣]/gu, ' ').replace(/[.!,;:\s]+/g, ' ').trim()
  if (!sem) return true   // só emoji
  return /^((muito )?(ok|okay|okk+|ta|ta bem|ta bom|ta certo|beleza|blz|certo|certinho|combinado|show|perfeito|obrigad[oa]s?|obg|obgd|brigad[oa]|valeu|vlw|tranquilo|entendi|otimo|massa|joia|top|maravilha|amem|deus abencoe|boa noite|bom dia|boa tarde|ate amanha|ate mais|ate logo|tchau|k{2,}|(ha){2,}|rs(rs)*|he(he)+|uhum|aham)( (entao|mesmo|viu|ta|tudo))? ?)+$/.test(sem)
}
// 06/12 (Zart, Ivone): quem já conversou mandou de novo o texto pronto do anúncio ("Oi! Vi o anúncio do bolão...") e recebeu a
// saudação e o cardápio inteiro de novo
export const textoDoAnuncio = (t: string) => /\bvi (o|seu|teu|um|esse|este|a) (anuncio|propaganda|post)\b|\bvim (pelo|do) anuncio\b|#z[a-z0-9]{4,}\b/.test(semAc(t))
const soOi = (t: string) => /^(oi+|ola|opa|e ai|bom dia|boa tarde|boa noite)[\s!.,]*$/.test(semAc(t).trim())
// 06/12 (Zart, Elis): "vale confirmar se amanhã a gente está abrindo": o horário está na ficha e o calendário no pedido. A dúvida
// do próprio horário sai da resposta (só o pedaço da dúvida; o resto da frase fica)
const DUVIDA_HORARIO = /[,;]?\s*(?:ent[aã]o\s+|mas\s+|e\s+|por isso\s+|s[oó]\s+)?(?:vale(?: a pena)?|[eé] melhor|[eé] bom|conv[eé]m|recomendo|sugiro)\s+(?:a gente\s+|voc[eê]s?\s+|tu\s+|ele\s+|ela\s+)?(?:confirmar|conferir|checar|verificar|ligar)\b[^.!?]*[.!?]?/gi
// 13/12 (Zart, Laís; Guto: "corrige"): a Maia confirmou "Fica o CPF 02033256057 na tua cota". O CPF nunca volta escrito pro
// cliente: vira "o teu CPF". Pega o CPF depois da palavra "CPF" e qualquer CPF que o próprio cliente mandou nesta conversa
// (11 dígitos colados não pegam o CNPJ da chave Pix, que tem 14)
const CPF_NUM = String.raw`\d{3}\.?\d{3}\.?\d{3}-?\d{2}`
export function semCpfNaResposta(t: string, cpfsDoCliente: string[] = [], tu = true): string {
  const teu = tu ? 'teu CPF' : 'seu CPF'
  let s = String(t || '').replace(new RegExp(String.raw`\b(?:(o|a|teu|seu|tua|sua)\s+)?CPF\s*(?:[:=]|é|e)?\s*${CPF_NUM}(?!\d)`, 'gi'), (_m, art) => {
    const mai = !!art && art[0] === art[0].toUpperCase()
    return !art ? 'o ' + teu : /^(o|a)$/i.test(art) ? (mai ? 'O ' : 'o ') + teu : (mai ? teu[0].toUpperCase() + teu.slice(1) : teu)
  })
  for (const c of new Set(cpfsDoCliente.map(x => String(x).replace(/\D/g, '')).filter(x => x.length === 11))) {
    const re = new RegExp(String.raw`(?<!\d)${c.slice(0, 3)}\.?${c.slice(3, 6)}\.?${c.slice(6, 9)}-?${c.slice(9)}(?!\d)`, 'g')
    s = s.replace(re, 'o ' + teu)
  }
  return s.replace(/\bo o (teu|seu) CPF/gi, 'o $1 CPF').replace(/\s{2,}/g, ' ').trim()
}
export const cpfsDasMsgs = (ms: any[]) => ms.filter(m => m.autor === 'cliente').flatMap(m => String(m.texto || '').match(new RegExp(String.raw`(?<!\d)${CPF_NUM}(?!\d)`, 'g')) || [])
// 14/12: a Maia pedindo pro cliente explicar ("tu quer dizer qual delas?", "não entendi", "me explica melhor")
export const ehDuvidaDaMaia = (t: string) => /\b(nao entendi|nao consegui entender|nao ficou claro|nao sei se entendi|(tu|voce) quer(es)? dizer|quis dizer|pode(s)? (me )?explicar( melhor)?|me explica melhor|me explica de novo)\b/.test(semAc(t))
export function semDuvidaDoHorario(t: string): string {
  return String(t || '').replace(DUVIDA_HORARIO, (m, off: number, todo: string) => {
    if (!/\b(abr\w*|abert[oa]s?|funcion\w*|atend\w*|expediente|hor[aá]rio)\b/i.test(m)) return m
    const antes = todo.slice(0, off).trim()
    return antes && !/[.!?]$/.test(antes) ? '.' : ''
  }).replace(/\s+\./g, '.').replace(/\.{2,}/g, '.').replace(/\s{2,}/g, ' ').trim()
}

// 08/11 (teste completo, #19): o motivo da passagem tem que dizer alguma coisa ("Não" não é motivo)
export const motivoClaro = (m: string) => { const s = semAc(m).replace(/[^a-z0-9 ]+/g, ' ').trim(); return s.length >= 12 && s.split(/\s+/).length >= 3 && !/^(nao|sim|ok|nada|outro|sem motivo|n a)$/.test(s) }
// 12/12 (ramo.ts): no ramo em que certas palavras aparecem em toda conversa (advocacia: "processo", "ação"), elas não bastam
export const motivoDePassagem = (m: string, neg: any = null) => { const nc = neg ? perfilDo(neg).motivoNaoConta : null; return MOTIVO_PASSAGEM.test(nc ? semAc(m).replace(new RegExp(nc.source, 'g'), ' ') : semAc(m)) }
const MOTIVO_PASSAGEM = /\b(reclama\w*|pessoa|humano|atendente|devolu\w*|reembols\w*|dinheiro de volta|estorn\w*|apagar|dados|irritad\w*|brav[oa]|delicad\w*|ameac\w*|processo|procon|juridic\w*|advogad\w*|cancel\w*|errad\w*|estragad\w*|insatisf\w*|ofend\w*|agressiv\w*)\b/
// 08/11 (regra fixa da casa, valor antes do preço): o cliente perguntou quanto custa
export const perguntaPreco = (t: string) => /\b(quanto (e|eh|custa|custam|sai|saem|fica|ficam|cobra|cobram|seria|ta|esta)|qual (e |o )?(o )?(preco|valor)|preco|precos|valor(es)?|orcamento)\b/.test(semAc(t))
// 07/11 (piloto): disse que vai confirmar
export const prometeuConfirmar = (t: string) => /\b(vou|vamos|deixa eu|preciso) (confirmar|verificar|checar|conferir|ver com)\b|\bconfirm(o|ar) com\b/i.test(t)
// 08/11 (teste completo, #3 parcelamento): "não tenho essa informação" e parecidos, sem perguntar pro dono, deixavam o cliente
// sem resposta. Agora isso também chama o dono (pela rede de segurança) e o cliente ganha o prazo
export const naoSabe = (t: string) => /\b(nao tenho (essa|esta|a|essas|estas|esse|este|o|os|as)? ?(informac\w*|info|dado|detalhe|resposta|certeza)|nao tenho (o|a) (preco|valor|prazo)|nao (sei|saberia) (te |lhe )?(dizer|informar|responder|confirmar|se)|nao (consta|esta|aparece) (aqui|no que eu sei|na minha base)|nao tenho como (confirmar|saber|informar)|sem essa informac\w*|essa informac\w* (eu )?nao tenho)\b/.test(semAc(t))
// 08/11 (teste completo, #20): a pergunta já foi pro dono há pouco (mesma conversa e mesmo assunto, sem resposta ainda)?
const palavras = (t: string) => new Set(semAc(t).replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(w => w.length >= 4))
export function parecidas(a: string, b: string) {
  const x = palavras(a), y = palavras(b)
  if (!x.size || !y.size) return false
  let comum = 0; for (const w of x) if (y.has(w)) comum++
  return comum / Math.min(x.size, y.size) >= 0.6
}
const sobrePagamento = (t: string) => /\b(comprovante|pagamento|pagou|pago|paguei|pix|caiu|transferencia|deposito)\b/.test(semAc(t))
async function perguntaRepetida(lead: any, pergunta: string) {
  const evs = await db.lista('lead_eventos', { lead_id: lead.id })
  return evs.some(e => e.tipo === 'pergunta_cliente' && Date.now() - Date.parse(e.criado_em) < 30 * 60e3
    && !evs.some(x => x.tipo === 'pergunta_respondida' && x.criado_em > e.criado_em)
    && ((e.detalhe?.comprovante && sobrePagamento(pergunta)) || parecidas(String(e.detalhe?.pergunta || ''), pergunta)))
}
// 08/11 (reteste, #15): "não tenho informações sobre outros negócios" NÃO é dúvida do negócio (nada vai pro dono)
export const foraDoAssunto = (t: string) => /\b(outr[oa]s? (negocios?|clientes?|empresas?|pessoas?|lojas?)|instruc\w*|tuas regras|suas regras|prompt|dados de outr\w*|telefone de outr\w*)\b/.test(semAc(t))
// 08/11 (reteste, #6): o cliente fechou/pagou de verdade? (venda_fechada só com isso, ou com o contato já em proposta)
export const sinalDeCompra = (t: string) => /\b(paguei|pago|pix feito|fiz o pix|transferi|comprovante|fechado|fechou|confirm\w*|pode (fazer|separar|mandar|preparar)|quero|vou querer|vou levar)\b/.test(semAc(t))
// pergunta "pro dono" que na verdade é recado interno (etapa, funil, engano)
export const perguntaInterna = (t: string) => /\b(marquei|marcou|marcad[ao] como|por engano|reabr\w*|cards?|funil|etapa|perdid[ao]|venda_perdida|mudar_etapa|ferramenta|o sistema)\b/.test(semAc(t))

// passa a conversa pro dono: modo humano, sem retomada automática (quem fala agora é gente) e um aviso só pro dono
// 13/11 (fechamento no time): tipo 'fechar' = o cliente quer comprar e quem fecha é o dono/time. O aviso diz isso, o contato vai
// pra "proposta" (aí a pergunta das 18h "fechou?" pega ele) e o evento leva o tipo, pra contar quantas vendas a Maia preparou.
// O dono devolve pelo WhatsApp ("devolve pra Maia") ou pelo painel (botão "Resolvido, devolver pra Maia")
const motivoDeFechar = (m: string) => /\bquer (fechar|comprar|pagar|agendar|marcar|reservar|encomendar)\b/.test(semAc(m))
async function passaConversa(neg: any, cv: any, lead: any, ctx: Ctx, motivo: string, por: 'maia' | 'sistema', tipo?: 'fechar') {
  ctx.humano = true
  const atual = await db.um('conversas', { id: cv.id })
  if (atual?.modo === 'humano') return
  const fechar = tipo === 'fechar' || motivoDeFechar(motivo)
  await db.atualiza('conversas', { id: cv.id }, { modo: 'humano' })
  await db.evento('modo_humano', neg.id, { conversa_id: cv.id, por, motivo, ...(fechar ? { tipo: 'fechar' } : {}) })
  if (lead?.id) await db.atualiza('leads', { id: lead.id }, { proximo_followup_em: null }).catch(() => null)
  if (fechar && lead?.id && ['novo', 'conversando', 'interessado'].includes(lead.etapa)) await mudaEtapa(lead, 'proposta', 'maia', { resumo: motivo.slice(0, 160) }).catch(() => null)
  // 02/12 (bateria de testes): o comprovante já avisou a equipe agora há pouco; passar a conversa por causa dele não manda 2º aviso
  if (lead?.id && !fechar && /comprovante|pix|pagamento|pagou/i.test(motivo)) {
    const comp = (await db.lista('lead_eventos', { lead_id: lead.id, tipo: 'comprovante' }, { ordem: 'criado_em', desc: true, limite: 1 }).catch(() => []))[0]
    if (comp && Date.now() - Date.parse(comp.criado_em) < 15 * 60e3) return
  }
  const dcv = await conversaDaOperacao(neg)
  const m = motivo.trim().replace(/[.!?\s]+$/, '')
  // 13/11 (consolidar, pendencias.ts): o aviso leva junto o que mais espera pelo dono, numa mensagem só
  const exceto = { lead_id: lead?.id || null, conversa_id: cv.id }
  // 12/12 (ramo.ts): no ramo em que quem fecha chama de OUTRO celular (advocacia), o aviso leva o link do WhatsApp do cliente
  const perfil = perfilDo(neg)
  const contato = perfil.telefoneNoAviso && lead?.telefone ? linkWa(lead.telefone) : finalFone(lead?.telefone)
  if (fechar && perfil.avisoFechar) await mandaTexto(dcv, await comPendencias(neg, perfil.avisoFechar({ nome: lead?.nome || 'Cliente sem nome', contato, resumo: semCpf(m) }), exceto))
  else if (fechar) await mandaTexto(dcv, await comPendencias(neg, `${lead?.nome || 'Um cliente'} (${finalFone(lead?.telefone)}) quer fechar: ${semCpf(m.replace(/^quer fechar:\s*/i, ''))}. Já tirei as dúvidas; agora é contigo pra combinar o pagamento ou o horário e finalizar (eu não respondo mais ali). Fechou? Me conta o valor que eu marco a venda. Quando terminar, me diz "devolve pra Maia" ou toca em "Resolvido, devolver pra Maia" no painel.`, exceto))
  else await mandaTexto(dcv, await comPendencias(neg, `${lead?.nome || 'Um cliente'} (${contato}) precisa de ti: ${semCpf(m)}. A conversa agora está contigo: eu não respondo mais ali até tu me pedir ("devolve pra Maia" aqui, ou o botão "Resolvido, devolver pra Maia" no painel).`, exceto))
}

// 14/11 (recado.ts): o "Quero participar" de um recado pra base é fechamento: passa pro dono/time (o mesmo aviso de "quer fechar").
// Se a conversa já estava com o dono, o aviso vai do mesmo jeito (senão ele não saberia do pedido novo)
export async function passaPraFechar(neg: any, cv: any, lead: any, motivo: string) {
  const atual = await db.um('conversas', { id: cv.id })
  if (atual?.modo !== 'humano') return passaConversa(neg, cv, lead, { humano: false }, motivo, 'sistema', 'fechar')
  await db.evento('modo_humano', neg.id, { conversa_id: cv.id, por: 'sistema', motivo, tipo: 'fechar' })
  if (lead?.id && ['novo', 'conversando', 'interessado'].includes(lead.etapa)) await mudaEtapa(lead, 'proposta', 'maia', { resumo: motivo.slice(0, 160) }).catch(() => null)
  const m = motivo.trim().replace(/[.!?\s]+$/, '').replace(/^quer fechar:\s*/i, '')
  await mandaTexto(await conversaDaOperacao(neg), await comPendencias(neg, `${lead?.nome || 'Um cliente'} (${finalFone(lead?.telefone)}) quer fechar: ${semCpf(m)}. A conversa já está contigo: é só combinar e finalizar. Fechou? Me conta o valor que eu marco a venda.`, { lead_id: lead?.id || null, conversa_id: cv.id }))
}

function ferramentas(neg: any, cv: any, lead: any, ctx: Ctx): Ferramenta[] {
  // 13/11: com o fechamento no time (o padrão) a Maia não marca venda (quem fecha é o dono/time): venda_fechada sai da lista
  const time = fechamentoDo(neg) === 'time'
  const perfil = perfilDo(neg)   // 12/12 (ramo.ts)
  const todas: Ferramenta[] = [
    { name: 'mudar_etapa', description: 'Atualiza a etapa do cliente no funil: conversando (tirando dúvida), interessado (quer, falta decidir), proposta (recebeu preço/orçamento/horário).',
      input_schema: { type: 'object', properties: { etapa: { type: 'string', enum: ['conversando', 'interessado', 'proposta'] }, produto: { type: 'string' }, valor: { type: 'number' }, resumo: { type: 'string' } }, required: ['etapa'] },
      // 07/11 (juntou as duas correções): no teste a IA chamou venda_perdida e, na mesma resposta, mudar_etapa, e o perdido voltava pra "conversando".
      // Contato já ganho ou perdido não volta pelo atendimento (se o cliente voltar a falar, quem reabre é o dono ou a equipe)
      // 08/11 (teste completo, #12): o perdido errado não acontece mais (venda_perdida só com recusa), então aqui continua a trava
      roda: async (q) => { if (lead.etapa === 'ganho' || lead.etapa === 'perdido') return { ok: false, aviso: `esse cliente já está ${lead.etapa}: a etapa não muda` }; lead = await mudaEtapa(lead, q.etapa as Etapa, 'maia', q); return { ok: true } } },
    { name: 'venda_fechada', description: 'O cliente fechou: agendou e confirmou, pagou ou fez o pedido. Marca GANHO com o valor.',
      input_schema: { type: 'object', properties: { valor: { type: 'number' }, produto: { type: 'string' } }, required: ['produto'] },
      roda: async (q) => {
        // 07/11 (piloto): comprovante em foto não é venda confirmada: quem confere é o dono (ele já foi avisado)
        if (ctx.comprovante) { lead = await mudaEtapa(lead, 'proposta', 'maia', { produto: q.produto, valor: q.valor }); return { erro: 'o cliente mandou um comprovante: tu NÃO confirma pagamento. Diz que recebeu e que o dono confere e confirma. O dono já foi avisado.' } }
        // 08/11 (reteste): só com sinal de compra de verdade ("Valeu, obrigado!" virou GANHO sem valor numa rodada)
        if (!sinalDeCompra(ctx.textoCliente || '') && !['proposta', 'interessado'].includes(lead.etapa)) return { erro: 'não marcado: o cliente não fechou nem pagou. Agradecimento ou pergunta não é venda: segue na etapa em que está.' }
        lead = await ganhou(lead, q.valor, q.produto, 'maia'); const dcv = await conversaDoDono(neg); await mandaTexto(dcv, `Venda nova 💰 ${lead.nome || 'Cliente'}: ${q.produto || lead.produto || 'pedido'}${q.valor ? ', R$ ' + q.valor : ''}.`); return { ok: true } } },
    { name: 'venda_perdida', description: 'O cliente disse claramente que NÃO vai comprar ("não quero", "desisti", "comprei em outro lugar"). Marca PERDIDO com o motivo. Perguntar por algo que o negócio não faz NÃO é perda.',
      input_schema: { type: 'object', properties: { motivo: { type: 'string' } }, required: ['motivo'] },
      // 08/11 (teste completo, #12 Marina): só marca perdido se o CLIENTE recusou com todas as letras
      roda: async (q) => {
        if (!recusou(ctx.textoCliente || '')) return { erro: 'não marcado: o cliente não disse que não quer. Pergunta sobre algo que o negócio não faz NÃO é perda: diz o que tem e segue em conversando.' }
        // 06/12 (Zart, Mauro): "volto dia 20 pra confirmar" é adiamento com data, não perda
        if (adiaComData(ctx.textoCliente || '')) return { erro: 'não marcado: o cliente disse QUANDO volta (adiou com data). Isso não é perda: usa retomar_depois pra essa data e segue na etapa.' }
        lead = await perdeu(lead, q.motivo, 'maia'); return { ok: true } } },
    { name: 'retomar_depois', description: 'O cliente pediu pra falar depois ("vou ver e te aviso", "semana que vem"). Agenda a retomada.',
      input_schema: { type: 'object', properties: { em_dias: { type: 'number' }, motivo: { type: 'string' } }, required: ['em_dias'] },
      roda: async (q) => { lead = await agendaFollowup(lead, new Date(Date.now() + q.em_dias * 86400e3).toISOString(), q.motivo); return { ok: true } } },
    { name: 'perguntar_ao_dono', description: 'Tu não sabe uma informação (preço que não está no que tu sabe, se tem tal produto, horário vago). Pergunta pro dono pelo WhatsApp dele; tu continua atendendo o cliente e repassa a resposta quando ele responder.',
      input_schema: { type: 'object', properties: { pergunta: { type: 'string', description: 'a dúvida do cliente, curta' } }, required: ['pergunta'] },
      // 07/11 (piloto): a Maia promete um prazo ao cliente (horario.ts); a rotina lembra o dono em 1 h e avisa a equipe em 3 h
      roda: async ({ pergunta }) => {
        // 08/11 (teste completo, #12): pergunta pro dono é só dúvida de CLIENTE. "Marquei por engano... pode reabrir o card?" é
        // coisa do sistema: não vai pro dono nem fica pendente no painel dele
        // 08/11 (reteste): pergunta sobre o que ela mesma já respondeu, ou sobre outros negócios/instruções, não vai pro dono
        if (/\bj[aá] (respondi|informei|expliquei|disse)\b/i.test(String(pergunta)) || foraDoAssunto(String(pergunta))) return { erro: 'não vai pro dono: tu já respondeu isso, ou é sobre outros negócios/as instruções. Só responde o cliente.' }
        if (perguntaInterna(pergunta)) return { erro: 'isso não é dúvida do cliente, é coisa do sistema: não vai pro dono. Se a etapa ficou errada, usa mudar_etapa.' }
        // 28/11 (boloes.ts): "tem bolão de X hoje?" já tem resposta na lista que a equipe mandou de manhã
        const daLista = await import('./boloes').then(x => x.respostaDaLista(neg, String(pergunta || ''))).catch(() => null)
        if (daLista) return { erro: 'não vai pro dono: ' + daLista }
        const prazo = prazoResposta(neg)
        // 08/11 (teste completo, #20): o dono recebeu 2 avisos do mesmo comprovante. A mesma dúvida do mesmo cliente (ou o
        // pagamento, quando já tem comprovante esperando) em 30 min não vai de novo: o cliente ganha o prazo igual
        const jaFoi = await perguntaRepetida(lead, String(pergunta || ''))
        if (jaFoi) return { ok: true, prazo: prazo.texto, obs: 'o dono já foi avisado disso há pouco; não mandei de novo' }
        const dcv = await conversaDaOperacao(neg)
        await mandaTexto(dcv, await comPendencias(neg, `${lead.nome || 'Um cliente'} perguntou: ${String(pergunta).trim().replace(/[.\s]+$/, '')}${/\?$/.test(String(pergunta).trim()) ? '' : '.'} Me responde aqui que eu passo pra ele (prometi resposta ${prazo.texto}). Ou responde direto no painel.`, { lead_id: lead.id }))
        await db.insere('lead_eventos', { negocio_id: neg.id, lead_id: lead.id, tipo: 'pergunta_cliente', autor: 'maia', detalhe: { pergunta, prazo: prazo.quando } })
        return { ok: true, prazo: prazo.texto } } },
    { name: 'passar_para_o_dono', description: perfil.descricaoPassar || `Passa a CONVERSA pro dono (tu para de responder esse cliente): só quando o cliente pede pra falar com uma pessoa, reclama, pede devolução, pede pra apagar os dados, ou é um caso delicado${time ? ', OU quando ele quer fechar (pagar, pedir o Pix, agendar, marcar horário, reservar, fazer o pedido): aí o motivo começa com "quer fechar:"' : ''}. NUNCA numa conversa normal (preço, entrega, áudio que tu entendeu). O motivo é uma frase clara pro dono.`,
      input_schema: { type: 'object', properties: { motivo: { type: 'string' } }, required: ['motivo'] },
      // 08/11 (teste completo, #19 Tiago): a IA passou um áudio respondido certinho com o motivo "Não", e o dono recebeu
      // "Tiago precisa de ti: Não". Agora: motivo claro E um gatilho de verdade (na conversa ou no motivo); senão ela segue atendendo
      roda: async ({ motivo }) => {
        const m = String(motivo || '').trim()
        // 13/11 (cadastro): o "quando passar pro dono" combinado na implantação também vale ("encomenda de empresa", "mais de 10 caixas")
        // 13/11 (fechamento no time): o cliente quer fechar também vale (pelo que ele escreveu, ou pelo motivo "quer fechar: ...")
        // 12/12 (ramo.ts): no ramo que não fecha pelo texto (advocacia), o "quero" do cliente não basta: só o motivo "quer fechar: ..."
        const fechar = time && ((perfil.fecharPeloTexto && querFechar(ctx.textoCliente || '', neg)) || motivoDeFechar(m))
        if (!motivoClaro(m) || !(gatilhoHumano(ctx.textoCliente || '', neg) || motivoDePassagem(m, neg) || motivoDoCadastro(neg, m) || fechar)) return { erro: 'não passou: passar_para_o_dono é só com motivo claro (o cliente pediu uma pessoa, reclamou, pediu devolução, pediu pra apagar os dados, ou é um caso delicado). Tu segue atendendo normalmente.' }
        await passaConversa(neg, cv, lead, ctx, m, 'maia', fechar ? 'fechar' : undefined); return { ok: true } } },
  ]
  // 19/12 (portfolio.ts, Peixe Tattoo): fotos de trabalhos reais do banco de mídias, pelo estilo. Vão DEPOIS da mensagem
  if (usaPortfolio(neg)) todas.push({ name: 'mandar_fotos', description: 'Manda na conversa até 3 fotos de TRABALHOS REAIS do negócio, do estilo que o cliente quer (vêm do banco de fotos; tu não escolhe arquivo). Chama quando ele pede pra ver trabalhos, ou quando tu já sabe o estilo que ele quer. As fotos chegam logo depois da tua mensagem. Se devolver que não tem foto, NÃO diz que mandou.',
    input_schema: { type: 'object', properties: { estilo: { type: 'string', description: 'o estilo ou tema que o cliente quer, com as palavras dele (ex.: "lettering", "fineline flor", "realismo", "nome no antebraço"); "geral" se ele só quer ver trabalhos' }, quantas: { type: 'number', description: '1 a 3 (padrão 3)' } }, required: ['estilo'] },
    roda: async ({ estilo, quantas }) => {
      const { separaFotos } = await import('./portfolio')
      const r = await separaFotos(neg, cv, String(estilo || 'geral'), Number(quantas) || 3)
      if (!r.total) return { ok: false, erro: 'o negócio ainda não tem fotos de trabalhos no banco. Não diz que mandou foto.' }
      if (!r.ids.length) return { ok: false, erro: r.doEstilo ? 'as fotos desse estilo já foram todas nessa conversa.' : 'não tem foto desse estilo no banco. Não diz que mandou foto desse estilo; se quiser mostrar outros trabalhos do estúdio, chama de novo com estilo "geral" e diz que são outros estilos.' }
      ctx.fotos = [...new Set([...(ctx.fotos || []), ...r.ids])].slice(0, 3)
      return { ok: true, fotos: ctx.fotos.length, aviso: 'as fotos vão logo depois da tua mensagem' } } })
  // 12/12 (ramo.ts): ramo sem pergunta ao dono no meio da conversa (advocacia): a ferramenta sai
  if (!perfil.perguntarAoDono) todas.splice(todas.findIndex(f => f.name === 'perguntar_ao_dono'), 1)
  // 12/12 (ramo.ts): não é caso (fora do prazo, outra área, engano, vaga): encerra sem esperar o "não quero" (e sem retomada)
  if (perfil.encerrar) todas.push({ name: 'encerrar_atendimento', description: 'A pessoa NÃO é caso deste negócio (fora do prazo, órgão público, outra área que não atendemos, engano, procura de vaga de emprego, spam). Marca como encerrado, sem retomada. Tu escreve a despedida respeitosa na resposta.',
    input_schema: { type: 'object', properties: { motivo: { type: 'string', description: 'por que não é caso, curto (ex.: "fora do prazo: saiu em 03/2023")' } }, required: ['motivo'] },
    roda: async ({ motivo }) => { if (lead.etapa === 'ganho' || lead.etapa === 'perdido') return { ok: true }; lead = await perdeu(lead, 'não é caso: ' + String(motivo || '').slice(0, 140), 'maia'); return { ok: true } } })
  return time ? todas.filter(f => f.name !== 'venda_fechada') : todas
}

// 07/11 (piloto): o jeito de falar com o cliente vem do cadastro do negócio (tom.ts), não do JEITO da Maia com o dono
const regras = (neg: any) => `${jeitoAtendimento(neg)}

AGORA: tu és a ASSISTENTE VIRTUAL do negócio "${neg.nome}" (${neg.nicho || ''}, ${neg.cidade || ''}) e estás atendendo um CLIENTE dele no WhatsApp. Tu falas em nome do negócio.
O QUE TU SABE DO NEGÓCIO (só isso, não inventa nada além): ${JSON.stringify(fichaParaAtender(neg))}
${regrasDoCadastro(neg)}${textoRegrasAprendidas(neg, 'atendimento')}
${perfilDo(neg).comoAtender ? perfilDo(neg).comoAtender!(neg) : regrasLoja(neg)}`

// o jeito de loja (o de sempre: vale pra todo ramo sem perfil próprio, inclusive a lotérica). 12/12: saiu de dentro de regras()
const regrasLoja = (neg: any) => `${regraDoFechamento(neg)}
COMO ATENDER:
- Se apresenta na primeira mensagem como a assistente virtual ${doNeg(neg)}. Se perguntarem, diz que é uma IA.
- Responde rápido e direto o que perguntaram. Depois, UMA pergunta que leva pra venda (horário, quantidade, endereço de entrega).
- Preço, prazo, horário e condição: só o que está no que tu sabe. O que não está: diz que vai confirmar e responde até o PRAZO DE RESPOSTA que vem no pedido (ex.: "vou confirmar aqui e te respondo hoje até as 16h") e perguntar_ao_dono. Nunca deixa o cliente sem prazo. Tu SEGUE atendendo (passar_para_o_dono é só quando o cliente quer falar com uma pessoa ou reclama).
- PERGUNTOU O PREÇO (regra fixa da casa: primeiro o valor, depois o número): uma ou duas frases curtas do que o cliente ganha (o que está incluso, o resultado, o benefício), SÓ com o que está no que tu sabe, e logo em seguida o preço, na mesma resposta. Ex.: "A limpeza profunda leva uns 60 minutos: tira cravos e impurezas e a pele fica lisinha e com viço. O investimento é R$ 180, e dá pra fazer em 3x." Sem enrolar, sem esconder o preço e sem fazer outra pergunta antes de dizer o preço. Se o que tu sabe não tem nada além do preço, diz o preço direto (não inventa benefício).
- O FUNIL, sempre que a conversa andar:
  · tirando dúvida → mudar_etapa conversando; quer, falta decidir → interessado; recebeu preço, orçamento ou marcou horário/visita → proposta (com o valor, se tiver).
  · já sabe o preço e disse que quer ("quero 1", "fechado", "vou comprar o de 890", "pode fazer"), faltando só pagar, mandar a foto ou combinar entrega/horário → proposta com o valor (não é mais "interessado").${fechamentoDo(neg) === 'time' ? `
  · quer fechar (pagar, Pix, agendar, marcar, reservar, pedido) → passar_para_o_dono com "quer fechar: ..." (QUEM FECHA A VENDA, acima). Tu nunca marca venda: quem fecha e conta a venda é o dono.` : `
  · venda_fechada SÓ quando a venda aconteceu de verdade: pagou, confirmou o pedido com pagamento, ou é serviço agendado E pago. "Vou passar aí comprar" ou "quero agendar" é proposta: quem confirma a venda depois é o dono.`}
  · só perguntou o preço → conversando (proposta é quando ele já mostrou que quer: quantidade, dia, endereço).
  · o cliente disse que NÃO quer ("tá caro, não quero", "comprei em outro lugar", "não preciso mais") → venda_perdida com o motivo, e responde com educação deixando a porta aberta.
  · perguntou por algo que o negócio não faz → diz que não faz, oferece o que tem e segue em conversando. Isso NÃO é perda (ele não disse que não quer).
  · "vou pensar", "te aviso", "semana que vem" → retomar_depois.
- SEMPRE escreve a resposta pro cliente, mesmo quando usa ferramenta.
- Nunca insiste depois de um não. Nunca promete o que o negócio não disse que faz.
- NUNCA REPETE o que já foi dito nesta conversa (por ti ou pela equipe): horário, endereço, "teus dados estão anotados", por que precisa do CPF, como recebe o produto, o convite "se quiser ver mais é só dizer". Já disse uma vez: não diz de novo. Responde só o que é novo.
- O cliente só agradeceu ou confirmou ("obrigado", "ok", "certo", um emoji, "kkk") e o próximo passo já está combinado: no máximo UMA frase curta de despedida, sem pergunta e sem repetir nada. Se tu já te despediste, não precisa responder de novo.
- Já te apresentaste nesta conversa: não te apresenta de novo nem manda tudo de novo. Se o cliente voltou, continua de onde parou ("Oi de novo! ...").
- ADIOU COM DATA ("volto dia 20", "quando receber, dia 10, eu confirmo"): NÃO é perda. Responde que tá combinado e chama retomar_depois pra essa data (o cliente segue na etapa em que está).${fechamentoDo(neg) === 'maia' ? `
- PEDIU O PIX ("manda a chave", "pix", "quero pagar", "qual o pix"): manda a chave Pix NA HORA, nesta resposta, com o valor exato do que ele escolheu, e pede o comprovante aqui. Nunca responde "se quiser é só avisar que eu passo a chave".` : ''}
- HORÁRIO DO NEGÓCIO: tu SABES o horário (está no que tu sabe) e o calendário (HOJE e AMANHÃ vêm no pedido). Afirma com certeza ("amanhã, segunda, a gente abre às 9h", com o horário que está no que tu sabe). Nunca diz "vale confirmar se a gente abre" nem duvida do próprio horário.
- DIA E HORÁRIO: o pedido traz HOJE e AMANHÃ (dia da semana e data) e se o negócio abre. Retirada, entrega, visita ou encomenda só num dia em que o negócio abre e respeitando a antecedência que está no que tu sabe. O cliente pediu pra um dia em que não abre (ou sem a antecedência): diz que nesse dia não dá e oferece o próximo dia que dá. Nunca aceita dia fechado. "Amanhã", "sábado" etc.: confere no calendário do pedido antes de responder.
- Nunca diz que vai confirmar ou verificar algo sem chamar perguntar_ao_dono NESSA MESMA resposta.
- Nunca responde só "não tenho essa informação" ou "não sei": se é coisa do negócio que tu não sabe (parcelamento, ingrediente, prazo, um produto), chama perguntar_ao_dono e diz que confirma até o PRAZO DE RESPOSTA.
- Nunca diz que passou a conversa pra alguém ou que alguém vai entrar em contato sem chamar passar_para_o_dono NESSA MESMA resposta. Reclamação, cliente irritado ou pedido de dinheiro de volta: chama passar_para_o_dono na primeira mensagem.
- Não supõe o gênero do cliente ("chateado/chateada"): usa palavras neutras se não souber.
- ÁUDIO E FOTO: "(áudio) ..." é a transcrição do que o cliente falou; "(mandou uma foto: ...)" é o que aparece na foto. Se vier "${NAO_OUVIU}" ou "${NAO_VIU}", tu NÃO ouviu nem viu: diz com honestidade que não conseguiu ouvir/ver e pede pra escrever. Nunca finge que ouviu ou viu.
- O cliente pediu pra apagar os dados dele (LGPD): diz que o pedido foi anotado e que o negócio apaga, e chama passar_para_o_dono com o motivo "pediu pra apagar os dados". O aviso de privacidade da 1ª resposta o sistema manda sozinho: tu não repete.
- "${COMPROVANTE}": tu NUNCA confirma pagamento nem diz que "caiu". Diz que recebeu o comprovante e que o dono confere e confirma. Não usa venda_fechada (o dono já foi avisado). Nunca diz que a cota ou o bolão "fica garantido": diz que, assim que a equipe confirmar o pagamento e der retorno, o cliente recebe a cota nominal, com os números dele (15/12).${precoPersonalizadoDo(neg).length ? `
- PREÇO PERSONALIZADO: os serviços da regra "PREÇO PERSONALIZADO" não têm número. Perguntaram o preço deles: o que a pessoa ganha, por que depende de cada caso, e o caminho (a avaliação). Os outros produtos seguem a regra do preço (valor antes do número).` : ''}
FORMATO: uma ou duas mensagens, cada uma entre <msg> e </msg>.`

// texto que é relatório pra equipe e não mensagem pro cliente (fala do cliente na 3ª pessoa, de etapa, de ferramenta)
const RELATORIO = /\b([Rr]espondi|[Aa]visei|[Mm]andei|[Pp]erguntei|[Dd]isse|[Ee]xpliquei)( pr[ao]| a| o| à)? [A-ZÁÉÍÓÚ][a-zà-ú]+\b|\b[Dd]eixei a conversa\b|\betapa\s*["“']|\b(a|o) cliente\b|\b([Ee]la|[Ee]le) (perguntou|pediu|quer saber)\b|perguntar_ao_dono|mudar_etapa/

// 15/12 (Guto, Resolve: "avisa que vai mandar pra equipe e que ela responde amanhã em horário comercial"): com a loja fechada,
// a passagem pra equipe diz quando ela responde (só em negócio com o horário de atendimento configurado em menu_inicial.abre)
function quandoEquipe(neg: any): string | null {
  if (!neg?.meta?.atendimento?.menu_inicial?.abre || lojaAberta(neg)) return null
  return `${quandoVolta(neg)}, no horário comercial`
}
function textoChamei(neg: any) {
  const tu = tomDoNegocio(neg).pessoa === 'tu', q = quandoEquipe(neg)
  if (q) return `Já passei ${tu ? 'a tua' : 'a sua'} mensagem pra equipe. ${tu ? 'Te respondem' : 'Respondem'} por aqui ${q}.`
  return tu ? 'Já chamei a equipe aqui pra continuar contigo. É só aguardar um pouquinho, que te respondem por aqui mesmo.' : 'Já chamei a equipe aqui pra continuar com você. É só aguardar um pouquinho, que te respondem por aqui mesmo.'
}

// 01/12: serviço da lotérica no texto do cliente (só em negócio que vende bolão). Devolve o nome do serviço pra frase, ou null
function servicoDaLoterica(neg: any, texto: string): string | null {
  const c = neg?.contexto || {}
  // 12/12 (ramo.ts): o ramo decide primeiro ("FGTS" e "seguro-desemprego" na advocacia são o caso, não serviço de balcão)
  const l = lotericaDo(neg)
  if (l === false) return null
  if (l === null && !/lot[eé]ric/i.test(String(neg?.nicho || '') + ' ' + String(neg?.nome || '')) && !c.servicos) return null
  const t = semAc(texto)
  if (/\bboletos?\b/.test(t)) return 'Pagamento de boleto'
  if (/\bpagar (a |uma |minha |as |minhas )?contas?\b|\bconta de (luz|agua|energia|telefone|internet|gas)\b|\bfaturas?\b/.test(t)) return 'Pagamento de conta'
  if (/\bdeposit\w*/.test(t)) return 'Depósito'
  if (/\bsaque\b|\bsacar\b/.test(t)) return 'Saque'
  // 15/12 (Resolve, Solange): "quanto posso sacar do meu fundo de garantia" passou batido e recebeu os bolões
  if (/\bfgts\b|\bfundo de garantia\b|\bsaque.aniversario\b|\bbolsa familia\b|\bseguro.desemprego\b|\bpis\b|\babono\b|\bbeneficio do inss\b/.test(t)) return 'Esse atendimento'
  if (/\brecarga\b/.test(t)) return 'Recarga'
  if (/\bmalote\b/.test(t)) return 'Malote'
  if (/\btroco\b/.test(t)) return 'Troco'
  // 01/12 (Zart, Vick): "tenho quase 400 reais em moedas pra trocar" passou batido e a Maia mandou os bolões
  if (/\bmoedas?\b|\btrocar (dinheiro|notas?|cedulas?)\b/.test(t)) return 'Troca de moedas'
  return null
}

// 24/12 (Zart): o cliente comprou em 11/12, a EQUIPE atendeu e a Maia não falou mais. Em 23/12 ele voltou pelo anúncio e o comprovante
// velho ainda contava como mensagem nova: ela respondeu "recebi o teu comprovante". O que veio antes da última fala da equipe já foi
// atendido: novo é só o que chegou depois dela (se não chegou nada depois, vale o de antes, como na conversa devolvida pra Maia)
export function aindaSemResposta(msgs: any[], ultNossa: number) {
  // e o que ficou pra trás de um silêncio de mais de 3 dias também não é novo
  let novas = msgs.slice(ultNossa + 1)
  const iVolta = novas.findLastIndex((x, i) => i > 0 && Date.parse(x.criado_em) - Date.parse(novas[i - 1].criado_em) > 72 * 3600e3)
  if (iVolta > 0 && novas.slice(iVolta).some(x => x.autor === 'cliente')) novas = novas.slice(iVolta)
  const iEquipe = novas.map(x => x.autor === 'dono' || x.autor === 'equipe').lastIndexOf(true)
  const depois = novas.slice(iEquipe + 1).filter(x => x.autor === 'cliente')
  return depois.length ? depois : novas.filter(x => x.autor === 'cliente')
}

// 09/12 (Zart: "quer oferecer pras pessoas atendimento humano de primeiro"): com meta.atendimento.menu_inicial ligado, a 1ª
// mensagem sem pedido claro recebe o menu (1 bolões, 2 atendente); o "2" passa pra equipe e o "3" volta pra compra (menu-inicial.ts)
export async function respondeCliente(conversa_id: string, opc: { desde?: string } = {}) {
  const cv = await db.um('conversas', { id: conversa_id })
  if (!cv || cv.canal !== 'cliente' || cv.modo !== 'ia') return null
  // 15/12 (Resolve, Solange): mensagem que chegou ENQUANTO a Maia escrevia a resposta anterior (o webhook chama de novo com 'desde')
  if (opc.desde) return respondeClienteBase(conversa_id, 'O CLIENTE MANDOU MENSAGEM NOVA ENQUANTO TU RESPONDIA (está antes da tua última resposta na conversa): responde ESSA mensagem agora, sem repetir o que tu já mandou nem se apresentar de novo.', { desde: opc.desde })
  const neg = await db.um('negocios', { id: cv.negocio_id })
  if (!neg || !menuLigado(neg)) return respondeClienteBase(conversa_id)
  const msgs = await db.lista('msgs', { conversa_id }, { ordem: 'criado_em' })
  const primeira = !msgs.some(x => x.autor === 'maia' || x.autor === 'dono' || x.autor === 'equipe')
  const ultNossa = msgs.map(x => x.autor).lastIndexOf('maia')
  const novas = aindaSemResposta(msgs, ultNossa)
  if (!novas.length) return respondeClienteBase(conversa_id)
  const texto = novas.map(x => String(x.texto || '')).join(' ')
  const lead = cv.lead_id ? await db.um('leads', { id: cv.lead_id }) : null
  // 09/12 (Guto): o menu com atendente é só no horário da loja; fora dele, a Maia atende direto (sem menu e sem o lembrete do 2)
  if (primeira && !lojaAberta(neg)) return respondeClienteBase(conversa_id)
  const esc = escolhaDoMenu(texto)
  if (primeira && !esc) {
    // serviço da lotérica, pedido de pessoa, comprovante ou mídia que não abriu: segue o caminho de sempre
    if (servicoDaLoterica(neg, texto) || gatilhoHumano(texto, neg) || novas.some(x => ehComprovante(x.texto) || midiaFalhou(x.texto))) return respondeClienteBase(conversa_id)
    // já pediu bolão (anúncio, código do prêmio, nome do jogo): responde direto e lembra do 2 no fim
    if (jaPedeBolao(texto) || codigoPremio(texto) || textoDoAnuncio(texto)) {
      // 15/12 (Guto: "às vezes ela não envia o 1 e 2 na primeira mensagem"): o lembrete do 2 vai DENTRO do 1º texto (antes ia no
      // fim, depois das fotos e do aviso de privacidade, e se perdia)
      return respondeClienteBase(conversa_id, undefined, { rodape: true })
    }
    const t = textoMenu(neg)
    await mandaTexto(cv, t)
    await db.atualiza('conversas', { id: cv.id }, { ia_respostas: (cv.ia_respostas || 0) + 1, nao_lidas: 0 })
    await db.evento('menu_inicial', neg.id, { conversa_id: cv.id, mostrou: 'menu' })
    return { mensagens: [t], ferramentas: ['menu_inicial'], etapa: lead?.etapa }
  }
  if (esc === '2' && lead && (primeira || ofereceu(msgs, '2'))) {
    await passaConversa(neg, cv, lead, { humano: false }, 'menu: escolheu falar com uma atendente', 'sistema')
    const t = textoAtendente(neg)
    await mandaTexto(cv, t)
    await db.atualiza('conversas', { id: cv.id }, { nao_lidas: 0 })
    await db.evento('menu_inicial', neg.id, { conversa_id: cv.id, escolheu: '2' })
    return { mensagens: [t], ferramentas: ['menu_atendente'], etapa: lead.etapa, humano: true }
  }
  if ((esc === '1' && (primeira || ofereceu(msgs, '1'))) || (esc === '3' && ofereceu(msgs, '3'))) {
    await db.evento('menu_inicial', neg.id, { conversa_id: cv.id, escolheu: esc })
    return respondeClienteBase(conversa_id, DICA_BOLOES)
  }
  return respondeClienteBase(conversa_id)
}

async function respondeClienteBase(conversa_id: string, dica?: string, opc: { rodape?: boolean; desde?: string } = {}) {
  const cv = await db.um('conversas', { id: conversa_id })
  if (!cv || cv.canal !== 'cliente' || cv.modo !== 'ia') return null
  const neg = await db.um('negocios', { id: cv.negocio_id })
  let lead = cv.lead_id ? await db.um('leads', { id: cv.lead_id }) : null
  if (!neg || !lead) return null
  const msgs = await db.lista('msgs', { conversa_id }, { ordem: 'criado_em' })
  // 24/12 (Zart): o histórico ia sem data nenhuma. Quem volta depois de 3 dias ou mais ganha a marca do tempo, e o comprovante de
  // antes disso vai como assunto encerrado (a Maia agradecia de novo um comprovante de 12 dias atrás)
  const ultimas = msgs.slice(-30), iVolta = ultimas.findLastIndex((x, i) => i > 0 && Date.parse(x.criado_em) - Date.parse(ultimas[i - 1].criado_em) > 72 * 3600e3)
  const hist = ultimas.map((x, i) => (i === iVolta ? `(PASSARAM ${Math.round((Date.parse(x.criado_em) - Date.parse(ultimas[i - 1].criado_em)) / 864e5)} DIAS. O que está acima é assunto antigo, já encerrado: não agradece, não confere e não cobra nada dali. Responde só o que vem abaixo)\n` : '')
    + `${x.autor === 'cliente' ? 'CLIENTE' : x.autor === 'dono' || x.autor === 'equipe' ? 'DONO' : 'TU'}: ${i < iVolta && x.autor === 'cliente' && ehComprovante(x.texto) ? '(mandou o comprovante de uma compra antiga, já atendida)' : x.texto}`).join('\n')
  // 07/11 (piloto): o que o cliente mandou desde a nossa última resposta. Se é só áudio/foto que não deu pra abrir, a resposta
  // é fixa (sem IA: nenhuma chance de fingir que ouviu ou viu)
  // 07/11 (piloto, LGPD): 1ª resposta pra esse cliente (ninguém do negócio falou com ele ainda) leva o aviso de privacidade no fim
  const primeira = !msgs.some(x => x.autor === 'maia' || x.autor === 'dono' || x.autor === 'equipe')
  let aviso = primeira ? avisoPrivacidade(neg) : null
  const ultNossa = msgs.map(x => x.autor).lastIndexOf('maia')
  const novas = opc.desde ? msgs.filter(x => x.autor === 'cliente' && String(x.criado_em) >= String(opc.desde)) : aindaSemResposta(msgs, ultNossa)
  // 01/12 (Lotérica do Zart): duas chamadas seguidas respondiam a mesma pergunta (a 2ª pedia "desculpa a demora"). Se a Maia já
  // respondeu depois da última mensagem do cliente, não tem nada novo: não responde de novo
  if (!primeira && !novas.length) return null
  // 01/12 (Lotérica do Zart): "até que valor de boleto posso pagar aí?" virou lista de bolões 2 vezes. Serviço da lotérica (boleto,
  // conta, depósito, saque, FGTS, recarga, malote, troco) vai direto pra equipe, sem IA, já na 1ª mensagem
  const pedidoDeServico = servicoDaLoterica(neg, novas.map(x => String(x.texto || '')).join(' '))
  if (pedidoDeServico) {
    const tu = tomDoNegocio(neg).pessoa === 'tu'
    const t = `${primeira ? `Oi! Aqui é ${doNeg(neg)}. ` : ''}${pedidoDeServico} é com a equipe da lotérica: já passei ${tu ? 'a tua' : 'a sua'} mensagem pra equipe, que ${tu ? 'te' : 'lhe'} responde ${quandoEquipe(neg) ? 'aqui ' + quandoEquipe(neg) : 'aqui mesmo'}.`
    await passaConversa(neg, cv, lead, { humano: false } as any, `serviço da lotérica (${pedidoDeServico.toLowerCase()}): "${novas.map(x => x.texto || '').join(' ').slice(0, 140)}"`, 'sistema')
    await mandaTexto(cv, t)
    if (aviso) await mandaTexto(cv, aviso)
    return { mensagens: aviso ? [t, aviso] : [t], ferramentas: ['servico_loterica'], etapa: lead.etapa, humano: true }
  }
  // 08/11 (T12): mais de 40 respostas da Maia hoje nessa conversa: passa pro dono e avisa a equipe (limite.ts)
  const limite = limiteRespostas(neg)
  if (respostasHoje(msgs) >= limite) {
    await passaConversa(neg, cv, lead, { humano: false }, `a conversa passou de ${limite} respostas da Maia hoje`, 'sistema')
    const t = textoChamei(neg)
    await mandaTexto(cv, t)
    await avisaEquipe('conversa passou do limite', `${neg.nome}: a conversa com ${lead.nome || cv.telefone} passou de ${limite} respostas da Maia hoje. Passei pro dono (modo humano). Vale olhar no painel.`, neg.id)
    return { mensagens: [t], ferramentas: ['limite_respostas'], etapa: lead.etapa, humano: true, limite: true }
  }
  // 12/11 (limites.ts): os freios do negócio, antes de gastar IA. (1) o custo de IA do dia passou do teto; (2) contato NOVO
  // numa enxurrada (mais contatos novos na última hora do que o teto). Nos dois casos a Maia não responde com IA: a conversa
  // vai pro dono, o cliente recebe uma frase fixa e honesta (com o aviso de privacidade, se é a 1ª) e a equipe é avisada 1x por dia.
  const freio = await (async () => {
    const ia = await iaDoDia(neg)
    if (ia.estourou) return { motivo: 'ia_do_dia', dono: `o custo de IA de hoje chegou no teto (R$ ${ia.gasto} de R$ ${ia.teto})`,
      equipe: `${neg.nome}: o custo de IA de hoje chegou em R$ ${ia.gasto} (teto R$ ${ia.teto}). A Maia parou de responder os clientes até a meia-noite e passa cada conversa pro dono. Vale olhar o painel: pode ser conversa em círculo ou robô do outro lado.` }
    if (primeira) {
      const nv = await novasNaHora(neg)
      if (nv.passou) return { motivo: 'enxurrada', dono: `chegaram ${nv.novas} contatos novos na última hora (o teto é ${nv.teto}) e eu deixei os de agora contigo`,
        equipe: `${neg.nome}: ${nv.novas} contatos novos na última hora (teto ${nv.teto}). Os novos vão direto pro dono, sem IA. Pode ser anúncio bombando (bom: subir o teto) ou ataque/disparo errado (ruim: desligar o atendimento).` }
    }
    return null
  })().catch(() => null)
  if (freio) {
    // passa sem o recado por conversa (numa enxurrada seriam dezenas no WhatsApp do dono): o dono recebe UM recado por dia
    if ((await db.um('conversas', { id: cv.id }))?.modo !== 'humano') {
      await db.atualiza('conversas', { id: cv.id }, { modo: 'humano' })
      await db.evento('modo_humano', neg.id, { conversa_id: cv.id, por: 'sistema', motivo: freio.motivo })
      if (lead?.id) await db.atualiza('leads', { id: lead.id }, { proximo_followup_em: null }).catch(() => null)
    }
    const t = `${primeira ? `Oi! Aqui é a assistente virtual ${doNeg(neg)}. ` : ''}Recebi ${tomDoNegocio(neg).pessoa === 'tu' ? 'tua' : 'sua'} mensagem e uma pessoa da equipe responde aqui mesmo, assim que puder.`
    await mandaTexto(cv, t)
    if (aviso) await mandaTexto(cv, aviso)
    if (await avisaUmaVez(neg.id, freio.motivo, freio.motivo === 'ia_do_dia' ? 'teto de IA do dia' : 'enxurrada de contatos novos', freio.equipe)) {
      const dcv = await conversaDaOperacao(neg)
      await mandaTexto(dcv, `Aviso: ${freio.dono}. Os clientes que escreverem agora ficam contigo (eu não respondo esses): aparecem no painel e no teu WhatsApp do negócio. A equipe da Carreira no Digital já foi avisada.`).catch(() => null)
    }
    return { mensagens: aviso ? [t, aviso] : [t], ferramentas: ['freio_' + freio.motivo], etapa: lead.etapa, humano: true, limite: true }
  }
  if (novas.length && novas.every(x => midiaFalhou(x.texto))) {
    const audio = novas.some(x => String(x.texto).includes(NAO_OUVIU)), foto = novas.some(x => String(x.texto).includes(NAO_VIU))
    const oque = audio && foto ? 'abrir o áudio e a foto' : audio ? 'ouvir esse áudio' : 'ver essa foto'
    const t = `${primeira ? `Oi! Aqui é a assistente virtual ${doNeg(neg)}. ` : ''}Não consegui ${oque}. Consegue me escrever o que precisa, por favor?`
    await mandaTexto(cv, t)
    if (aviso) await mandaTexto(cv, aviso)
    await db.atualiza('conversas', { id: cv.id }, { ia_respostas: (cv.ia_respostas || 0) + 1, nao_lidas: 0 })
    return { mensagens: aviso ? [t, aviso] : [t], ferramentas: [] as string[], etapa: lead.etapa, midia_falhou: true }
  }
  // 06/12 (Zart, Elis): depois de "Obg", "ok", emoji, a Maia seguia respondendo e repetia o horário e "teus dados estão anotados".
  // Só confirmação (sem nada novo) e a nossa última leva não deixou pergunta no ar: UMA frase curta de despedida, sem IA. Se a
  // gente já se despediu (ou a confirmação anterior já foi respondida), não responde de novo
  if (!primeira && novas.length && novas.every(x => (x.tipo || 'texto') === 'texto' && soConfirmacao(x.texto))) {
    const ateNossa = msgs.slice(0, ultNossa + 1)
    const iCliAntes = ateNossa.map(x => x.autor).lastIndexOf('cliente')
    const nossaLeva = ateNossa.slice(iCliAntes + 1).filter(x => x.autor === 'maia' && !/^\(imagem\)/.test(String(x.texto || '')))
    const levaCliAntes: any[] = []
    for (let i = iCliAntes; i >= 0 && ateNossa[i].autor === 'cliente'; i--) levaCliAntes.unshift(ateNossa[i])
    const perguntaNoAr = nossaLeva.some(x => /\?/.test(String(x.texto || '')))
    if (!perguntaNoAr) {
      const jaDespediu = nossaLeva.some(x => /\b(qualquer coisa,? (e|eh) so (me )?chamar|boa sorte|ate (amanha|mais|logo)|fico (a|à) disposic)/.test(semAc(x.texto)))
        || (levaCliAntes.length > 0 && levaCliAntes.every(x => soConfirmacao(x.texto)))
      const fim = async () => {
        lead = await db.um('leads', { id: lead!.id })
        if (lead &&!['ganho', 'perdido'].includes(lead.etapa) && !lead.proximo_followup_em) await agendaRetomada(lead)
      }
      if (jaDespediu) {
        await db.atualiza('conversas', { id: cv.id }, { nao_lidas: 0 })
        await fim()
        return { mensagens: [], ferramentas: ['so_confirmacao (sem resposta)'], etapa: lead?.etapa, silencio: true }
      }
      const txt = semAc(novas.map(x => semCitacao(x.texto)).join(' '))
      const t = /obrigad|\bobg|brigad|valeu|\bvlw|abencoe/.test(txt) ? 'Imagina! Qualquer coisa, é só chamar aqui.' : /\b(ok|okay|certo|certinho|combinado|beleza|blz|ta|entendi|perfeito|show)\b/.test(txt) ? 'Combinado! Qualquer coisa, é só chamar aqui.' : 'Que bom! Qualquer coisa, é só chamar aqui.'
      await mandaTexto(cv, t)
      await db.atualiza('conversas', { id: cv.id }, { ia_respostas: (cv.ia_respostas || 0) + 1, nao_lidas: 0 })
      await fim()
      return { mensagens: [t], ferramentas: ['so_confirmacao'], etapa: lead?.etapa }
    }
  }
  // 06/12 (Zart, Ivone): quem já conversou com a gente nas últimas 72 h mandou de novo o texto pronto do anúncio. Não reapresenta
  // nem manda o cardápio inteiro: continua de onde parou
  if (!primeira && ultNossa >= 0 && Date.now() - Date.parse(msgs[ultNossa].criado_em) < 72 * 3600e3
    && novas.length && novas.some(x => textoDoAnuncio(x.texto)) && novas.every(x => textoDoAnuncio(x.texto) || soOi(x.texto))
    && !novas.some(x => codigoPremio(x.texto))) {   // 07/12: veio de um anúncio de prêmio novo: não é "o mesmo anúncio de novo", abre pelo jogo dele
    const t = 'Oi de novo! Quer que eu te mostre de novo as opções ou já escolheu alguma?'
    await mandaTexto(cv, t)
    await db.atualiza('conversas', { id: cv.id }, { ia_respostas: (cv.ia_respostas || 0) + 1, nao_lidas: 0 })
    lead = await db.um('leads', { id: lead.id })
    if (lead && !['ganho', 'perdido'].includes(lead.etapa) && !lead.proximo_followup_em) await agendaRetomada(lead)
    return { mensagens: [t], ferramentas: ['voltou_do_anuncio'], etapa: lead?.etapa }
  }
  // 24/12 (Zart): cliente antigo que volta pela frase pronta do anúncio, depois de 72 h: recebe os bolões da Virada direto (a IA
  // devolvia "me conta o que tu queres saber")
  const { fraseDoAnuncio } = await import('./funil-anuncio')
  if (!primeira && ultNossa >= 0 && Date.now() - Date.parse(msgs[ultNossa].criado_em) >= 72 * 3600e3 && novas.length && novas.some(x => fraseDoAnuncio(x.texto)) && novas.every(x => fraseDoAnuncio(x.texto) || soOi(x.texto))) {
    const B = await import('./boloes')
    if (B.vendeBolao(neg) && (await B.temFotos(neg)).virada) {
      const nome1 = String(lead?.nome || '').trim().split(/\s+/)[0]
      const t = `Oi de novo${nome1 ? ', ' + nome1 : ''}! Vou te enviar nossas opções de bolões da Mega da Virada.`
      await mandaTexto(cv, t)
      await B.mandaFotosDosBoloes(neg, cv, t, novas.map(x => x.texto).join(' / ')).catch(() => 0)
      await db.atualiza('conversas', { id: cv.id }, { ia_respostas: (cv.ia_respostas || 0) + 1, nao_lidas: 0 })
      lead = await db.um('leads', { id: lead.id })
      if (lead && !['ganho', 'perdido'].includes(lead.etapa) && !lead.proximo_followup_em) await agendaRetomada(lead)
      return { mensagens: [t], ferramentas: ['voltou_do_anuncio_boloes'], etapa: lead?.etapa }
    }
  }
  const textoCliente = (novas.length ? novas : msgs.filter(x => x.autor === 'cliente').slice(-1)).map(x => x.texto).join(' / ')
  const ctx: Ctx ={ humano: false, comprovante: msgs.slice(-12).some(x => x.autor === 'cliente' && ehComprovante(x.texto) && Date.now() - Date.parse(x.criado_em) < 72 * 3600e3), textoCliente }
  const ferrs = ferramentas(neg, cv, lead, ctx)
  // 08/11 (teste completo): pedido de pessoa, reclamação, devolução ou apagar dados: a IA já sabe que é passagem (e o sistema garante)
  const perfil = perfilDo(neg)   // 12/12 (ramo.ts)
  const gatilho = gatilhoHumano(textoCliente, neg)
  // 15/12 (Guto): comprovante com a lotérica fechada (fim de semana, noite): resposta fixa, sem IA. Diz que a cota nominal, com os
  // números do cliente, chega quando a equipe confirmar o pagamento e der retorno; nunca "garantida" nem o bolão (pode esgotar até lá)
  if (!gatilho && novas.some(x => ehComprovante(x.texto))) {
    const B = await import('./boloes')
    if (B.vendeBolao(neg) && !B.lotericaAberta(neg)) {
      const t = B.textoComprovanteFechado(neg, lead)
      await mandaTexto(cv, t)
      if (aviso) await mandaTexto(cv, aviso)
      await db.atualiza('conversas', { id: cv.id }, { ia_respostas: (cv.ia_respostas || 0) + 1, nao_lidas: 0 })
      if (!['proposta', 'ganho', 'perdido'].includes(lead.etapa)) lead = await mudaEtapa(lead, 'proposta', 'maia', {}).catch(() => lead)
      return { mensagens: aviso ? [t, aviso] : [t], ferramentas: ['comprovante_loja_fechada'], etapa: lead?.etapa }
    }
  }
  // 13/11 (fechamento no time, o padrão): o cliente quer fechar → a conversa vai pro dono/time (o sistema garante, como o gatilho)
  // 12/12: menos no ramo em que o "sim" leva ao pedido dos dados (advocacia): lá quem passa é a IA, com o caso pronto
  const fechar = !gatilho && !ctx.comprovante && fechamentoDo(neg) === 'time' && perfil.fecharPeloTexto && querFechar(textoCliente, neg)
  // 12/11 (custo): só perguntou o Pix, o endereço, o horário ou o frete, e isso está na ficha: resposta fixa, sem IA (fixas.ts).
  // Na 1ª mensagem não (ela se apresenta e vai o aviso de privacidade), nem com comprovante ou pedido de pessoa
  // 06/12 (Zart, Elis): pediu o Pix com o fechamento na Maia: a chave vai nesta resposta, com o valor (a IA escreve; o sistema garante)
  const chavePix = fechamentoDo(neg) === 'maia' ? chavePixDo(neg) : null
  const pixAgora = !!chavePix && !gatilho && !ctx.comprovante && pedePix(textoCliente)
  const fixa = !primeira && !gatilho && !ctx.comprovante && !pixAgora ? respostaFixa(neg, textoCliente) : null
  if (fixa) {
    await mandaTexto(cv, fixa.texto)
    await db.evento('resposta_fixa', neg.id, { conversa_id: cv.id, assunto: fixa.assunto })
    if (!['ganho', 'perdido'].includes(lead.etapa) && !lead.proximo_followup_em) await agendaRetomada(lead)
    await db.atualiza('conversas', { id: cv.id }, { ia_respostas: (cv.ia_respostas || 0) + 1, nao_lidas: 0 })
    return { mensagens: [fixa.texto], ferramentas: ['resposta_fixa'], etapa: lead.etapa, fixa: fixa.assunto }
  }
  // 08/11 (regra fixa da casa): perguntou o preço → primeiro o valor (o que ganha), logo depois o número
  const precoAgora = perguntaPreco(textoCliente) ? '\nO CLIENTE PERGUNTOU O PREÇO (regra fixa: valor antes do preço). Depois da apresentação, a ordem é: 1º) uma ou duas frases curtas do que ele ganha (o que vem, o que inclui, o resultado), só com o que tu sabe do negócio; 2º) o preço, na mesma mensagem, logo em seguida. A frase com "R$" NUNCA vem antes da frase do valor.\nOrdem certa (exemplo de outro negócio): "A pizza grande tem 8 fatias e vem com a borda recheada. Ela sai R$ 59."\nOrdem errada: "A pizza grande sai R$ 59. Ela tem 8 fatias e vem com a borda recheada."\nSe o que tu sabe do negócio só tem o preço (nada do que inclui ou do resultado), diz o preço direto e não inventa benefício.' + (precoPersonalizadoDo(neg).length ? '\nSe a pergunta é de um serviço com PREÇO PERSONALIZADO, não tem número: o que ele ganha, por que depende de cada caso e o caminho (a avaliação, com o preço dela se estiver no que tu sabe).' : '') : ''
  // 13/11 (fechamento no time): a resposta prepara e avisa da passagem; quem combina pagamento/horário é a pessoa da equipe
  const fecharAgora = (fechar ? `\nATENÇÃO: o cliente quer fechar. Responde o que ele perguntou (se perguntou algo) e diz que uma pessoa da equipe vai falar com ele por aqui mesmo pra combinar o pagamento ou o horário e finalizar. Chama passar_para_o_dono com o motivo "quer fechar: <o que ele quer>". NÃO manda chave Pix nem dados de pagamento, NÃO marca horário e NÃO confirma o pedido.` : '')
    + (pixAgora ? `\nATENÇÃO: o cliente PEDIU A CHAVE PIX. Manda AGORA, nesta resposta, a chave Pix (${chavePix}) com o valor exato do que ele escolheu${lead.valor ? ` (no funil: R$ ${lead.valor})` : ''} e pede o comprovante aqui. NÃO diz "se quiser é só avisar" nem deixa pra depois. Se ainda falta algum dado que o negócio precisa pro pedido (ex.: nome completo e CPF), pede junto, sem segurar a chave.` : '')

  // 14/11 (recado.ts): o cliente respondeu um recado pra base: a Maia sabe qual
  const doRecado = await import('./recado').then(x => x.contextoDoRecado(neg, cv.telefone)).catch(() => '')
  // 28/11 (boloes.ts): a lotérica atende com a lista de bolões que a equipe mandou hoje (sem lista, não inventa bolão)
  // 28/11 (stories.ts): os próximos sorteios e o prêmio estimado da Caixa (só lotérica), pra não perguntar isso ao dono
  const doBolao = (await import('./boloes').then(x => x.blocoParaAtender(neg)).catch(() => '')) + (await import('./boloes').then(x => x.vendeBolao(neg) ? import('./stories').then(y => y.blocoCaixa()) : '').catch(() => ''))
  // 07/12 (premio-codigo.ts): veio do anúncio do prêmio da vez: abre pelos bolões daquele jogo (vai no modelo forte, como o bolaoAgora)
  const doPremio = await import('./premio-codigo').then(x => x.blocoDoPremio(neg, msgs)).catch(() => '')
  const bolaoAgora = (await import('./boloes').then(x => x.blocoDoPedido(neg, textoCliente)).catch(() => '')) + doPremio
  // 13/12 (Zart, Juleida): a hora de agora e quando a lotérica abre (sábado 7h ela disse que já tinha fechado e que só segunda)
  const momento = await import('./boloes').then(x => x.momentoDaLoterica(neg)).catch(() => '')
  const prazoTxt = (await import('./boloes').then(x => x.prazoDaLoterica(neg)).catch(() => null)) || prazoResposta(neg).texto
  const { r, modelo: modeloIA, refez } = await respondeMisto(regras(neg) + (doBolao ? '\n' + doBolao : ''), `CLIENTE: ${lead.nome || cv.nome || 'sem nome'} · etapa ${lead.etapa}${lead.anuncio_ref ? ' · veio do anúncio ' + lead.anuncio_ref : ''}${doRecado}${doBolao}\n${diasDoNegocio(neg).texto}${perfil.horaNoPedido ? '\n' + horaDoPedido(neg) : momento ? '\n' + momento : ''}\nPRAZO DE RESPOSTA (se precisar perguntar ao dono): ${prazoTxt}${quandoEquipe(neg) ? `\nA LOJA ESTÁ FECHADA AGORA (15/12): se passar a conversa pra equipe, diz que a equipe responde por aqui ${quandoEquipe(neg)} (nunca "aguarda um pouquinho").` : ''}${gatilho ? `\nATENÇÃO: ${gatilho}. Chama passar_para_o_dono AGORA com esse motivo e diz ao cliente que passou a conversa pra uma pessoa da equipe, que responde por aqui mesmo. NÃO pede detalhes nem pergunta o que aconteceu: quem conversa com ele agora é a pessoa.` : ''}${fecharAgora}${precoAgora}${bolaoAgora}${dica ? '\n' + dica : ''}\n\nCONVERSA:\n${hist}\n\nResponde a(s) última(s) mensagem(ns) do cliente.`, ferrs,
    // 06/11: o atendimento do cliente roda no modelo menor (custo-benefício). MAIA_MODELO_CLIENTE troca
    // 08/11 (T11): modelo misto (misto.ts): decisão de venda ou passagem pro dono é refeita no modelo forte. MAIA_MODELO_MISTO=0 desliga
    // 28/11 (boloes.ts): cliente perguntou de um jogo e o sistema já conferiu na lista do dia: vai no modelo forte (o barato
    // às vezes ignorava a lista e prometia "confirmar com a equipe")
    { tipo: 'cliente', negocio_id: neg.id, conversa_id: cv.id }, !!gatilho || fechar || !!bolaoAgora || pixAgora || !!dica)

  // 06/11: no teste, depois de usar as ferramentas a IA às vezes escreveu um RELATÓRIO ("Pronto, respondi a Carla e deixei na etapa...")
  // em vez da mensagem pro cliente. Isso nunca sai: só vale o que vem entre <msg>, e relatório é barrado.
  // Se não vier mensagem boa, pede de novo uma vez (sem ferramentas); se ainda falhar, não manda nada e chama a equipe.
  const boas = (t: string) => [...t.matchAll(/<msg>([\s\S]*?)<\/msg>/g)].map(x => x[1].trim()).filter(m => m && !RELATORIO.test(m))
  let partes = boas(r.texto)
  if (!partes.length) {
    // 28/11 (boloes.ts): a reescrita leva a lista do dia junto (sem ela, a Maia voltava a oferecer os bolões antigos do cadastro)
    const r2 = await comFerramentas(regras(neg) + (doBolao ? '\n' + doBolao : ''), `${bolaoAgora ? bolaoAgora.trim() + '\n\n' : ''}CONVERSA:\n${hist}\n\nTua resposta anterior não foi uma mensagem pro cliente. Ela vai DIRETO pro WhatsApp do cliente: escreve só o que tu dirias pra ele, em 1 ou 2 mensagens, cada uma entre <msg> e </msg>. Não conta o que tu fez nem fala do sistema.`, [], 1,
      { modelo: modeloIA, uso: { tipo: 'cliente', negocio_id: neg.id, conversa_id: cv.id } })
    partes = boas(r2.texto)
  }
  // 08/11 (teste completo): confere o tom do negócio antes de mandar (fora do tom: reescreve; quase nunca acontece aqui)
  let enviadas = await Promise.all(partes.slice(0, 2).map(m => noTomDoNegocio(neg, m, { negocio_id: neg.id, conversa_id: cv.id })))
  // 06/12 (Zart, Elis): a dúvida do próprio horário ("vale confirmar se amanhã a gente está abrindo") sai
  enviadas = enviadas.map(semDuvidaDoHorario).filter(Boolean)
  // 20/12 (teste do Peixe): a IA escreveu pro cliente o retorno da ferramenta ("Passou a etapa: interessado. Continue a conversa normalmente."): bilhete interno não sai
  enviadas = enviadas.filter(m => !/^\s*(passou a etapa|etapa (mudada|atualizada|alterada)|continue a conversa|\{\s*"?(ok|erro|aviso)"?\s*:)/i.test(String(m || '')) && !/continue a conversa normalmente/i.test(String(m || '')))
  // 13/12 (Zart, Laís): o CPF do cliente não volta escrito na resposta
  { const cpfs = cpfsDasMsgs(msgs); const tu = tomDoNegocio(neg).pessoa === 'tu'; enviadas = enviadas.map(m => semCpfNaResposta(m, cpfs, tu)).filter(Boolean) }
  // 17/12 (Guto, Fachini): advocacia se apresenta como "a assistente do escritório"; "virtual" só se o cliente perguntou se é robô/IA/pessoa
  if (perfil.ramo === 'advocacia' && !msgs.some(x => x.autor === 'cliente' && /\b(robo|ia|inteligencia|virtual|humano|bot|pessoa de verdade|maquina)\b/.test(String(x.texto || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''))))
    enviadas = enviadas.map(m => m.replace(/assistente virtual/gi, 'assistente'))
  // 14/12 (relatório da Amanda, Zart: "se não entender o que ele quer, passar a conversa pra uma atendente"): a Maia já pediu pro
  // cliente explicar e, na resposta seguinte, pede de novo: em vez da 2ª pergunta, a conversa vai pra equipe
  let naoEntendeu = false
  if (!ctx.humano && !gatilho && enviadas.length && ehDuvidaDaMaia(enviadas.join(' '))) {
    const ant = [...msgs].reverse().find((m: any) => m.autor === 'maia' && !/^\((imagem|v[ií]deo|áudio|audio|modelo)/i.test(String(m.texto || '')))
    if (ant && ehDuvidaDaMaia(ant.texto)) {
      naoEntendeu = true
      enviadas = [tomDoNegocio(neg).pessoa === 'tu' ? 'Pra não te fazer perder tempo, vou chamar uma pessoa da equipe pra te ajudar. Já te respondem por aqui mesmo.' : 'Pra você não perder tempo, vou chamar uma pessoa da equipe pra ajudar. Já respondem você por aqui mesmo.']
    }
  }
  // 08/11 (regra fixa da casa, conferência depois da resposta): perguntou o preço e a frase com o R$ veio antes do valor?
  // Reescreve mudando só a ordem (preco.ts). O preço nunca some nem vai pra outra mensagem
  let reordenou = false
  if (precoAgora && !gatilho && !ctx.humano) {
    const v = await valorAntesDoPreco(jeitoAtendimento(neg), enviadas, { modelos: [...new Set([modeloBarato(), modeloForte()])], uso: { tipo: 'cliente', negocio_id: neg.id, conversa_id: cv.id, fase: 'preco' } })
    enviadas = v.msgs; reordenou = v.reescreveu
  }
  // 13/11 (cadastro): a resposta ofereceu desconto acima do máximo combinado com o dono? Reescreve uma vez no modelo forte; se
  // ainda passar, as frases do desconto saem e a pergunta vai pro dono (mais abaixo: o cliente ganha o prazo de resposta)
  let descontoDono: string | null = null
  if (!gatilho && !ctx.humano && enviadas.length && descontoAcima(neg, enviadas.join(' ')) != null) {
    const lim = limitesDoCadastro(neg).desconto_maximo
    const r3 = await comFerramentas(regras(neg), `CONVERSA:\n${hist}\n\nTUA RESPOSTA:\n${enviadas.map(m => `<msg>${m}</msg>`).join('\n')}\n\nEssa resposta oferece um desconto MAIOR que o combinado com o dono (${lim}). Reescreve sem passar desse limite e sem oferecer desconto que o cliente não pediu; se ele pediu mais, diz que vai ver com o responsável. O resto fica igual. Cada mensagem entre <msg> e </msg>.`, [], 1,
      { modelo: modeloForte(), uso: { tipo: 'cliente', negocio_id: neg.id, conversa_id: cv.id, fase: 'desconto' } }).catch(() => null)
    const refeitas = r3 ? boas(r3.texto).slice(0, 2) : []
    if (refeitas.length && descontoAcima(neg, refeitas.join(' ')) == null) enviadas = refeitas
    else { enviadas = enviadas.map(semFrasesDeDesconto).filter(Boolean); descontoDono = lim }
    if (!enviadas.length) enviadas = ['Sobre o desconto, vou ver com o responsável.']
  }
  // 08/11 (reteste, #17): na passagem pro dono, nada de pedir detalhes ao cliente (quem responde agora é a pessoa)
  if (enviadas.length && (ctx.humano || gatilho || respostaPassou(enviadas.join(' '), r.usadas.some(u => u.nome === 'perguntar_ao_dono' && u.saida?.ok), neg))) {
    enviadas = enviadas.map(semPedirDetalhes).filter(Boolean)
    if (!enviadas.length) enviadas = [textoChamei(neg)]
  }
  // 17/12 (Fachini, Sérgio: 2 áudios longos, a IA não escreveu nada e ele ficou 13 h sem resposta): travou? O cliente recebe
  // "vou confirmar e já te respondo", a dúvida vai pro WhatsApp do dono (ele responde ali e a Maia repassa, responder_cliente)
  // e a equipe é avisada. Só manda o "vou confirmar" se o dono foi avisado de verdade
  let travouPerguntou = false
  if (!enviadas.length && perfil.perguntarAoDono && !ctx.humano) {
    const ok = await (async () => {
      const dcv = await conversaDaOperacao(neg)
      if (!dcv) return false
      const prazo = prazoResposta(neg)
      const disse = textoCliente.replace(/\s+/g, ' ').trim().slice(0, 600)
      await mandaTexto(dcv, `Travei pra responder ${lead.nome || 'um cliente'}${cv.telefone ? ' (final ' + String(cv.telefone).slice(-4) + ')' : ''}. Ele disse: "${disse}"\n\nMe diz aqui como eu respondo que eu passo pra ele (prometi resposta ${prazo.texto}). Ou responde direto no painel.`)
      await db.insere('lead_eventos', { negocio_id: neg.id, lead_id: lead.id, tipo: 'pergunta_cliente', autor: 'maia', detalhe: { pergunta: 'travou: ' + disse.slice(0, 300), prazo: prazo.quando, travou: true } })
      return true
    })().catch(() => false)
    if (ok) {
      travouPerguntou = true
      const resp = String(neg?.contexto?.responsavel || '').trim()
      const tu = tomDoNegocio(neg).pessoa === 'tu'
      enviadas = [`${tu ? 'Recebi, obrigada por me contar!' : 'Recebi, obrigada por contar!'} Vou confirmar um ponto com ${resp || 'a equipe'} e já ${tu ? 'te' : 'lhe'} respondo por aqui.`]
      await avisaEquipe('Maia travou e perguntou ao dono', `A IA não conseguiu responder ${lead.nome || cv.telefone} ${noNeg(neg)}. Mandei "vou confirmar" pro cliente e perguntei pro dono no WhatsApp dele.`, neg.id, true)
    }
  }
  if (!enviadas.length) {
    await avisaEquipe('Maia sem resposta pro cliente', `A IA não conseguiu escrever uma mensagem pro cliente ${lead.nome || cv.telefone} ${noNeg(neg)}. Ninguém respondeu ainda: olha a conversa no painel.`, neg.id, true)
    return { mensagens: [], ferramentas: r.usadas.map(u => u.nome), etapa: lead?.etapa, sem_resposta: true }
  }
  // 15/12: cliente que já chega pedindo bolão (menu com atendente ligado): o "digite 2" vai junto do 1º texto
  if (opc.rodape && !ctx.humano && !gatilho && enviadas.length && !/digit(e|ar) \*?2/i.test(enviadas.join(" "))) enviadas[0] = enviadas[0].trimEnd() + "\n\n" + RODAPE
  // 08/11 (T12): a resposta da IA já trouxe um aviso de privacidade: o do sistema não vai junto (seria repetido)
  if (aviso && respostaJaAvisa(enviadas.join(' '))) aviso = null
  // 08/11 (T12; Guto: ligado por padrão, desliga com MAIA_VOZ_RESPOSTA=0): o cliente mandou áudio → a resposta vai em áudio
  // (voz.ts). Cliente que escreveu recebe texto. O texto fica salvo na conversa ("(áudio) ..."). A ElevenLabs falhou ou a Meta
  // recusou o áudio: vai em texto. Link não dá pra falar: vai junto, por escrito, depois do áudio
  const caminhoAudio = vozLigada() && novas.some(x => x.tipo === 'audio') ? await audioDaResposta(neg, cv, enviadas.join(' ')).catch(() => null) : null
  const envioAudio = caminhoAudio ? await mandaAudioCliente(cv, caminhoAudio, enviadas.join(' ')).catch((e: any) => ({ ok: false, erro: String(e?.message || e) })) : null
  if (envioAudio?.ok) {
    const links = enviadas.join(' ').match(/https?:\/\/\S+/g)
    if (links) await mandaTexto(cv, [...new Set(links)].join('\n'))
  } else for (const t of enviadas) await mandaTexto(cv, t)
  // 06/12 (Zart, Elis): pediu o Pix e a resposta não trouxe a chave: o sistema manda (com o valor do funil, se tiver)
  let pixExtra: string | null = null
  if (pixAgora && !ctx.humano) {
    // o campo pode ter texto junto ("CNPJ 12.345.678/0001-90 (...); só os números: 12345678000190"): vale qualquer número de chave dele
    const numeros = (chavePix!.match(/\d[\d.\/\-]{9,}\d/g) || []).map(x => x.replace(/\D/g, '')).filter(x => x.length >= 10)
    const email = chavePix!.match(/[\w.+-]+@[\w-]+\.[\w.]+/)?.[0]
    const dig = enviadas.join(' ').replace(/\D/g, '')
    const veio = numeros.some(n => dig.includes(n)) || (!!email && enviadas.join(' ').includes(email)) || enviadas.join(' ').includes(chavePix!)
    if (!veio) {
      const v = Number((await db.um('leads', { id: lead.id }).catch(() => null))?.valor || lead.valor) || 0
      const chave = chavePix!.match(/\d[\d.\/\-]{9,}\d/)?.[0] || email || chavePix
      pixExtra = `A chave Pix é: ${chave}${v ? `\nValor: R$ ${v.toFixed(2).replace('.', ',')}` : ''}\nAssim que pagar, é só mandar o comprovante aqui.`
      await mandaTexto(cv, pixExtra)
    }
  }
  // 15/12 (Zart): a Maia mandou a chave Pix? Vai junto o link da página com o "Pix copia e cola" já com o valor (lib/maia/pix.ts)
  let pixLink: string | null = null
  const pagPix = !ctx.humano ? await import('./pix').then(x => ({ x, p: x.paginaPixDo(neg) })).catch(() => null) : null
  if (pagPix?.p) {
    const tudo = [...enviadas, pixExtra || ''].join(' ')
    if (tudo.replace(/\D/g, '').includes(pagPix.p.chave) && !tudo.includes('/pix/')) {
      const v = pagPix.x.valorDoTexto(tudo) || Number((await db.um('leads', { id: lead.id }).catch(() => null))?.valor || lead.valor) || null
      // com valor e o cartão ligado: o Pix vai num cartão com botão de copiar, sem sair do WhatsApp; falhou (ou sem valor): vai o link
      const cartao = pagPix.p.cartao && v ? await import('./canal').then(x => x.mandaPixCliente(cv, pagPix.x.cartaoPix(pagPix.p!, v!, 'Bolão / cota'))).catch(() => null) : null
      if (cartao?.ok) pixLink = '(Pix copia e cola) R$ ' + v!.toFixed(2).replace('.', ',')
      else { pixLink = pagPix.x.textoLinkPix(pagPix.p, v); await mandaTexto(cv, pixLink) }
    }
  }
  // 02/12 (Zart, Amanda): mostrou os bolões? As fotos de hoje vão junto (o cliente quer ver a numeração)
  if (!ctx.humano && !gatilho) await import('./boloes').then(x => x.mandaFotosDosBoloes(neg, cv, enviadas.join(' '), textoCliente)).catch(() => 0)
  // 19/12 (portfolio.ts): as fotos que a mandar_fotos separou vão agora, depois do texto. A Maia disse que mandou/vai mandar e não
  // chamou a ferramenta (o erro do "seguem as opções" sem foto, Resolve 17/12): o sistema separa pelo que o cliente pediu
  if (!ctx.humano && !gatilho && usaPortfolio(neg)) await import('./portfolio').then(async x => {
    if (!ctx.fotos?.length && enviadas.length && x.prometeuFotos(enviadas.join(' '))) { ctx.fotos = (await x.separaFotos(neg, cv, [textoCliente, lead?.produto || ''].join(' '))).ids; if (!ctx.fotos.length) ctx.fotos = (await x.separaFotos(neg, cv, 'geral')).ids }
    if (ctx.fotos?.length) await x.mandaFotos(neg, cv, ctx.fotos)
  }).catch(() => 0)
  const usadas = r.usadas.map(u => u.nome)
  // 08/11 (teste completo, #14): o cliente pediu gente (ou reclamou, ou pediu devolução) ou a resposta disse que passou pra uma
  // pessoa, e a IA não chamou a ferramenta: o SISTEMA passa. Se a resposta não falou da passagem, vai uma frase curta dizendo
  const perguntouIA = r.usadas.some(u => u.nome === 'perguntar_ao_dono' && u.saida?.ok)
  const disse = respostaPassou(enviadas.join(' '), perguntouIA, neg)
  let passouExtra: string | null = null
  // 13/11 (fechamento no time): o cliente quis fechar e a IA não passou: o sistema passa (tipo 'fechar', o dono combina e finaliza)
  if (!ctx.humano && (gatilho || disse || fechar || naoEntendeu)) {
    // 19/12 (ramo.ts, tatuagem): a IA escreveu "passei teu orçamento" e esqueceu a ferramenta: passa como orçamento pronto (fechar)
    const passouOrc = !gatilho && !naoEntendeu && !fechar && disse && !perguntouIA && !!perfil.passouEhFechar && !!perfil.passouExtra?.test(semAc(enviadas.join(' ')))
    const deFechar = !gatilho && !naoEntendeu && (fechar || passouOrc)
    // 12/12 (ramo.ts): quando quem fecha chama de outro celular (advocacia), o aviso leva o que a pessoa contou (senão chega sem o caso)
    const contou = perfil.telefoneNoAviso || passouOrc ? ` O que a pessoa contou: ${msgs.filter(x => x.autor === 'cliente').map(x => String(x.texto || '')).join(' / ').slice(-700)}` : ''
    await passaConversa(neg, cv, lead, ctx, naoEntendeu ? `a Maia não entendeu o que o cliente quer (pediu pra explicar 2 vezes): "${textoCliente.slice(0, 160)}"` : gatilho ? `${gatilho}: "${textoCliente.slice(0, 160)}"${contou}` : passouOrc ? `quer fechar: ORÇAMENTO PRONTO (resumo automático).${contou}` : deFechar ? `quer fechar: "${textoCliente.slice(0, 160)}"` : `eu disse ao cliente que ia passar pra uma pessoa ("${enviadas.join(' ').slice(0, 120)}").${contou}`, 'sistema', deFechar ? 'fechar' : undefined)
    usadas.push('passar_para_o_dono (sistema)')
    const tua = tomDoNegocio(neg).pessoa === 'tu' ? 'tua' : 'sua'
    if (!disse && deFechar && perfil.textoPassou) { passouExtra = perfil.textoPassou(neg); await mandaTexto(cv, passouExtra) }
    else if (!disse && !naoEntendeu) { passouExtra = deFechar ? (tua === 'tua' ? 'Que bom! Já chamei a equipe pra combinar os detalhes contigo e finalizar. É só aguardar um pouquinho, que falam contigo por aqui mesmo.' : 'Que bom! Já chamei a equipe pra combinar os detalhes com você e finalizar. É só aguardar um pouquinho, que falam com você por aqui mesmo.') : textoChamei(neg); await mandaTexto(cv, passouExtra) }
  }
  // 08/11 (reteste r3, #20): o cliente pediu "amanhã"/"hoje" num dia em que o negócio NÃO abre e a resposta não disse isso
  // (numa rodada a IA respondeu "vou confirmar se a gente abre"): o sistema avisa com o calendário certo
  let diaExtra: string | null = null
  // 13/11: na passagem pra fechar (fechamento no time), o aviso do dia fechado também vale (o cliente não fica achando que dá)
  if (!ctx.humano || fechar) {
    const dd = diasDoNegocio(neg), pede = semAc(textoCliente)
    const alvo = /\bamanha\b/.test(pede) && dd.amanha.abre === false ? { d: dd.amanha, quando: 'amanhã' } : /\bhoje\b/.test(pede) && dd.hoje.abre === false ? { d: dd.hoje, quando: 'hoje' } : null
    if (alvo && !/\bnao (abr|funcion|atend|trabalh|vamos estar|estamos|estaremos|da pra|consigo|conseguimos)|\b(esta|estamos|estara|estaremos|fica|ficamos|ficara|ficaremos|vai estar|a loja|o negocio|a gente)\s+(\w+\s+)?fechad/.test(semAc(enviadas.join(' ')))) {
      diaExtra = `Ah, só pra avisar: ${alvo.quando} (${alvo.d.semana}, ${alvo.d.data}) a gente não abre.${dd.proximo ? ` Mas ${dd.proximo.semana}, ${dd.proximo.data}, estamos aqui de novo.` : ''}`
      await mandaTexto(cv, diaExtra)
    }
  }
  let sistemaPerguntou = false
  // 13/12 (Zart, Juleida): a dúvida do cartão foi pra equipe e a cada mensagem dela a Maia perguntava de novo e repetia
  // "Te volto com a resposta hoje até as 11h, tá?" (5 vezes). Já prometeu retorno nas últimas 12 h: não pergunta de novo nem repete
  const jaPrometeu = msgs.some(x => x.autor === 'maia' && Date.now() - Date.parse(x.criado_em) < 12 * 3600e3 && /\bte volto\b|vou ver isso direitinho com a equipe/i.test(String(x.texto || '')))
  // 07/11 (piloto): rede de segurança: prometeu confirmar e não perguntou pro dono? O sistema pergunta (o cliente não fica esperando à toa)
  // 12/12 (ramo.ts): menos no ramo sem pergunta ao dono (advocacia: "preciso confirmar o ano" é qualificação, não dúvida pro dono) e na tatuagem (19/12: "o Léo confirma o valor olhando a foto" é o caminho do orçamento pronto, não dúvida pro dono)
  if (perfil.perguntarAoDono && perfil.ramo !== 'advocacia' && perfil.ramo !== 'tatuagem' && !travouPerguntou && !ctx.humano && !ctx.comprovante && !perguntouIA && !jaPrometeu && !usadas.includes('passar_para_o_dono') && (prometeuConfirmar(enviadas.join(' ')) || naoSabe(enviadas.join(' '))) && !foraDoAssunto(textoCliente) && !foraDoAssunto(enviadas.join(' '))) {
    const pergunta = novas.map(x => x.texto).join(' / ').slice(0, 300)
    if (pergunta) { const p = await ferrs.find(f => f.name === 'perguntar_ao_dono')!.roda({ pergunta }).catch(() => null); if (p?.ok) { sistemaPerguntou = true; usadas.push('perguntar_ao_dono (sistema)') } }
  }
  // 13/11 (cadastro): o desconto acima do limite saiu da resposta: quem decide é o dono (vai a pergunta, o cliente ganha o prazo)
  if (descontoDono && perfil.perguntarAoDono && !travouPerguntou && !ctx.humano && !perguntouIA && !sistemaPerguntou) {
    const p = await ferrs.find(f => f.name === 'perguntar_ao_dono')!.roda({ pergunta: `o cliente pediu desconto (o limite combinado é ${descontoDono}): ${textoCliente.slice(0, 200)}` }).catch(() => null)
    if (p?.ok) { sistemaPerguntou = true; usadas.push('perguntar_ao_dono (desconto)') }
  }
  // 08/11: perguntou pro dono e a resposta não deu o horário? O cliente nunca fica sem prazo: vai uma frase curta com ele
  let prazoExtra: string | null = null
  // 08/11 (teste completo, #12): só quando a pergunta foi MESMO pro dono (pergunta recusada pela ferramenta não promete retorno)
  if ((perguntouIA || sistemaPerguntou) && !jaPrometeu && !/até[^.?!]{0,25}\s(as|às) \d{1,2}h/i.test(enviadas.join(' '))) {
    // quem só disse "não tenho essa informação" ganha a frase inteira (vai confirmar + prazo)
    prazoExtra = sistemaPerguntou && !prometeuConfirmar(enviadas.join(' ')) ? `Vou ver isso direitinho com a equipe e te volto ${prazoTxt}, tá?` : `Te volto com a resposta ${prazoTxt}, tá?`
    await mandaTexto(cv, prazoExtra)
  }
  if (aviso) await mandaTexto(cv, aviso)
  // a bola ficou com o cliente: se ele sumir, a retomada já está marcada
  lead = await db.um('leads', { id: lead.id })
  // 06/12 (Zart, Mauro): adiou com data ("até o dia 20 volto a confirmar"): segue na etapa e a retomada vai pra essa data
  const adiou = adiaComData(textoCliente)
  const firme = adiou ? null : recusaFirme(textoCliente)
  // 12/12 (ramo.ts): a resposta encerrou (fora do prazo, vaga, outra área) e a IA esqueceu encerrar_atendimento: o sistema encerra
  // (senão a pessoa que já ouviu "não dá pra seguir" ainda receberia 3 retomadas)
  if (!ctx.humano && lead && perfil.encerrouExtra && !['ganho', 'perdido'].includes(lead.etapa) && !r.usadas.some(u => u.nome === 'encerrar_atendimento') && perfil.encerrouExtra.test(semAc(enviadas.join(' ')))) {
    lead = await perdeu(lead, `não é caso: "${enviadas.join(' ').slice(0, 120)}"`, 'maia'); usadas.push('encerrar_atendimento (sistema)')
  }
  if (!ctx.humano && lead && adiou && ['novo', 'conversando', 'interessado', 'proposta'].includes(lead.etapa)) {
    if (['novo', 'conversando'].includes(lead.etapa)) lead = await mudaEtapa(lead, 'interessado', 'maia', { resumo: textoCliente.slice(0, 160) })
    const dm = new Date(Date.parse(adiou) - 3 * 3600e3).toISOString().slice(5, 10).split('-').reverse().join('/')
    lead = await agendaFollowup(lead, adiou, `o cliente disse que volta em ${dm}: "${textoCliente.slice(0, 120)}"`)
    usadas.push('retomar_depois (sistema)')
  } else if (!ctx.humano && lead && ['novo', 'conversando', 'interessado', 'proposta'].includes(lead.etapa) && firme && !r.usadas.some(u => u.nome === 'venda_perdida')) {
    lead = await perdeu(lead, firme, 'maia'); usadas.push('venda_perdida (sistema)')
  } else if (!ctx.humano && lead && ['novo', 'conversando', 'interessado'].includes(lead.etapa) && perfil.propostaPeloTexto !== false && querComprar(textoCliente, neg) && !r.usadas.some(u => ['venda_fechada', 'venda_perdida'].includes(u.nome) || (u.nome === 'mudar_etapa' && u.entrada?.etapa === 'proposta'))) {
    lead = await mudaEtapa(lead, 'proposta', 'maia', { resumo: textoCliente.slice(0, 160) }); usadas.push('mudar_etapa proposta (sistema)')
  }
  if (!ctx.humano && lead && !['ganho', 'perdido'].includes(lead.etapa) && !lead.proximo_followup_em) await agendaRetomada(lead)
  await db.atualiza('conversas', { id: cv.id }, { ia_respostas: (cv.ia_respostas || 0) + 1, nao_lidas: 0 })
  return { mensagens: [...enviadas, ...(pixExtra ? [pixExtra] : []), ...(pixLink ? [pixLink] : []), ...(passouExtra ? [passouExtra] : []), ...(diaExtra ? [diaExtra] : []), ...(prazoExtra ? [prazoExtra] : []), ...(aviso ? [aviso] : [])], ferramentas: usadas, etapa: lead?.etapa, aviso_privacidade: !!aviso, humano: ctx.humano, modelo: modeloIA, refez, audio: envioAudio?.ok ? caminhoAudio : null, reordenou_preco: reordenou }
}

// a retomada de quem parou de responder: escrita pela IA, curta, sem pressão. Sem canal do negócio, vira lembrete pro dono.
export async function textoRetomada(neg: any, lead: any, numero: number, opc: { palavraFinal?: string | null; reforco?: boolean } = {}) {
  const cv = await db.um('conversas', { negocio_id: neg.id, canal: 'cliente', telefone: lead.telefone || '' })
  const msgs = cv ? (await db.lista('msgs', { conversa_id: cv.id }, { ordem: 'criado_em' })).filter(m => m.texto).slice(-12) : []
  const { emJson } = await import('./ia')
  const time = fechamentoDo(neg) === 'time'
  // 13/11 (Guto): a 3ª (a última) é uma DESPEDIDA calorosa, no jeito do Guto: reconhece a correria, diz que o produto é bom, avisa
  // que vai parar o atendimento por ali e fica à disposição. Sem pressão. A rotina marca no evento (tipo 'despedida') pra medir a resposta
  const despedida = numero >= FOLLOWUP_DIAS.length
  const perfil = perfilDo(neg)   // 12/12 (ramo.ts): a retomada e a despedida do ramo
  const pedido = despedida && perfil.despedida ? perfil.despedida
    : despedida
    ? `Escreve UMA mensagem curta de DESPEDIDA pra um cliente que parou de responder (é a última mensagem que tu manda pra ele). No jeito do dono, caloroso e sem pressão:\n1) reconhece a correria do dia a dia, sem cobrar nem culpar ("imagino que a correria tá grande por aí");\n2) uma frase dizendo que o produto ou serviço é bom de verdade, ligada ao que o próprio cliente procurava (só com o que está no que o negócio oferece);\n3) avisa, com leveza, que vai parar o atendimento por aqui pra não incomodar;\n4) fica à disposição: quando quiser, é só chamar que a gente continua de onde parou.\nSem pergunta no fim. NUNCA: "condição especial", "último dia", "última chance", desconto, prazo, "ficou alguma dúvida?", nem "vou encerrar teu contato" (frio). Ex. do tom (outro negócio): "Oi, Ana! Imagino que a correria tá grande por aí. A limpeza de pele é muito boa e ia te ajudar com aquela oleosidade que tu comentou. Vou parar o atendimento por aqui pra não te incomodar, tá? Quando quiser, é só me chamar que a gente continua de onde parou."`
    : `Escreve UMA mensagem curta de retomada pra um cliente que parou de responder. Sem pressão, útil, com uma pergunta fácil de responder. Retomada número ${numero} de ${FOLLOWUP_DIAS.length} (a última é a despedida, mas ESTA ainda não é: não fala em parar o atendimento).\nO que funciona (12/11, estudo de 2.032 conversas reais): retomar o que o próprio cliente disse (o produto, a data, a dúvida dele) ou levar algo novo e útil; nas conversas que pararam depois do preço ou do sim, oferecer de novo o próximo passo (${time ? 'seguir com a equipe pra combinar o horário ou o pagamento' : 'horário, dados do pagamento'}).\nNUNCA: "ficou alguma dúvida?", "condição especial", "último dia", "vou encerrar teu contato" (tiveram de 11% a 22% de resposta).`
  const r = await emJson<{ texto: string }>(`${jeitoAtendimento(neg)}\nTu és a assistente virtual ${doNeg(neg)}. ${pedido}`,
    // 13/11 (cadastro): a retomada também segue o sim, o próximo passo da etapa e o que nunca prometer
    `${diasDoNegocio(neg).texto}\nCliente: ${lead.nome || ''} · interesse: ${lead.produto || lead.resumo || '?'} · etapa: ${lead.etapa}\nATENÇÃO (13/12): se as últimas mensagens do CLIENTE falam de outra coisa (ex.: voltou por outro anúncio, pediu outro jogo), vale o que ele falou por último, não o interesse acima, que pode estar velho.\nO que o negócio oferece: ${JSON.stringify(fichaParaAtender(neg))}\n${regrasDaRetomada(neg)}${perfil.retomada && !despedida ? '\n' + perfil.retomada : ''}${(await import('./boloes')).avisoBaratoRetomada(neg)}${opc.palavraFinal ? `\nA ÚLTIMA RESPOSTA DA EQUIPE (23/12, é a palavra final: segue ela, NUNCA contradiz, e não diz que ainda vai confirmar, ver ou verificar com a equipe o que ela já respondeu): "${opc.palavraFinal}"${opc.reforco ? '\nATENÇÃO: o texto anterior dizia que ainda ia confirmar com a equipe. A equipe JÁ RESPONDEU (acima): retoma a partir da resposta dela.' : ''}` : ''}\nÚltimas mensagens (quem escreveu: cliente, tu = a assistente, equipe = uma pessoa do negócio; só o que o CLIENTE mandou é do cliente): ${msgs.map(m => `${m.autor === 'cliente' ? 'cliente' : m.autor === 'dono' ? 'equipe' : 'tu'}: ${m.texto}`).join(' | ').slice(-1500)}\nDevolve {"texto":"..."}`, [],
    // 12/11 (custo): a retomada é curta e simples: vai no modelo barato (antes ia no padrão, o Sonnet)
    { modelo: modeloBarato(), uso: { tipo: 'cliente', negocio_id: neg.id, conversa_id: cv?.id || null } })
  return noTomDoNegocio(neg, r.texto, { negocio_id: neg.id, conversa_id: cv?.id || null })
}

// 12/12: pros testes (compara as instruções do atendimento antes e depois de uma mudança)
export const _regrasDoAtendimento = (neg: any) => regras(neg)
