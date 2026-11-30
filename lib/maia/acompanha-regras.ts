// Maia: as regras fixas (sem IA) da análise da manhã dos negócios novos (30/11, tela "Negócios novos" do aprendizado).
// O Guto viu na Lotérica do Zart dois falsos alarmes e uma conversa de teste contada como cliente:
//   1) o cliente mandou o comprovante e a Maia passou pro dono ("confere se caiu"): isso é o CERTO (o cadastro manda o
//      comprovante pra equipe), mas entrava como "não soube responder";
//   2) a IA disse que a Maia confirmou o Pix "sem verificar", mas o dono tinha respondido "Caiu. Valor correto" 20 s antes,
//      na conversa do dono (outro canal da mesma loja), que a análise não olhava;
//   3) a conversa de configuração (alguém mandando ID de portfólio e de conta, tipo 1391355791598417) virou "sem resposta".
// Aqui ficam as regras que separam o que é ponto de verdade do que é regra/teste, antes e depois da IA. Funções puras:
// nada lê banco nem chama IA (o teste: scripts/maia-teste-acompanha.mjs).
import { casosDePassagem, motivoDoCadastro } from './cadastro'

const semAc = (s: any) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
const digitos = (s: any) => String(s || '').replace(/\D/g, '')
export const curto = (t: any, n = 160) => { const s = String(t || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s }

// ---------- conversa de teste / configuração ----------
// mensagem que é só um número comprido (ID de conta, de portfólio, de página: 10+ dígitos seguidos), sem palavra nenhuma.
// "01 - 14 - 18 - 22" (os números de uma aposta) NÃO é: os números são curtos
export const soNumeroDeId = (t: any) => { const s = String(t || '').trim(); return !!s && /^[\d\s.\-\/:#]+$/.test(s) && /\d{10,}/.test(s) }

// os telefones da casa: dono, equipe do negócio e o time da escola (MAIA_AVISO_EQUIPE_WHATS). Compara pelos 8 últimos dígitos
// (o 9 da frente e o 55 às vezes vêm, às vezes não)
export function fonesDaCasa(neg: any, extras: string[] = []) {
  const l = [neg?.dono_whatsapp, ...(Array.isArray(neg?.equipe_whatsapp) ? neg.equipe_whatsapp : []), ...extras].map(digitos).filter(x => x.length >= 8)
  return [...new Set(l)]
}
const mesmoFone = (a: any, b: any) => { const x = digitos(a), y = digitos(b); return x.length >= 8 && y.length >= 8 && x.slice(-8) === y.slice(-8) }

// devolve o motivo (pra mostrar "não contada: ...") ou null quando é conversa de cliente de verdade
export function conversaDeTeste(cv: any, msgsDoCliente: { texto?: any }[], fones: string[]): string | null {
  if (fones.some(f => mesmoFone(f, cv?.telefone))) return 'número da equipe ou do dono'
  const textos = msgsDoCliente.map(m => String(m?.texto || '').trim()).filter(Boolean)
  if (textos.length && textos.every(soNumeroDeId)) return 'só números de ID (configuração)'
  return null
}

// ---------- passou pro dono por regra ----------
// a passagem (ou a "pergunta pro dono") é caso do "quando passar pro dono" do cadastro, ou um caso que é sempre da equipe
// (comprovante de pagamento: a Maia nunca confirma pagamento sozinha). Devolve o caso (texto curto) ou null
export function passagemPorRegra(neg: any, texto: any, detalhe: any = {}): string | null {
  const s = semAc(texto)
  if (detalhe?.comprovante || /\bcomprovante\b/.test(s)) return 'comprovante: a equipe confere se caiu'
  if (detalhe?.tipo === 'fechar') return 'cliente quer fechar: o time fecha'
  // os casos de sempre (os mesmos do atendente: pediu pessoa, reclamação, devolução, apagar os dados, caso delicado)
  if (/\b(reclama\w*|pessoa|humano|atendente|devolu\w*|reembols\w*|estorn\w*|apagar|irritad\w*|delicad\w*|procon|advogad\w*|cancel\w*)\b/.test(s)) return 'caso de sempre: ' + curto(texto, 60)
  const caso = motivoDoCadastro(neg, String(texto || ''))
  if (caso) return 'regra do cadastro: ' + curto(caso, 70)
  return null
}
export const temRegraDePassagem = (neg: any) => casosDePassagem(neg).length > 0

// ---------- pagamento confirmado pra cliente: o dono confirmou antes? ----------
// a Maia disse pro cliente que o pagamento caiu/foi confirmado
export const confirmaPagamento = (t: any) => {
  const s = semAc(t)
  return /\b(pix|pagamento|transferencia|deposito|valor)\b[^.!?]{0,40}\b(caiu|cairam|confirmad[oa]|recebid[oa]|compensad[oa]|entrou|certinho)\b/.test(s)
    || /\b(caiu|recebemos|confirmamos)\b[^.!?]{0,25}\b(pix|pagamento|transferencia|deposito)\b/.test(s)
}
// o dono/equipe disse que caiu (e não "não caiu")
export const donoDisseQueCaiu = (t: any) => { const s = semAc(t); return !/\bnao (caiu|entrou|chegou|recebi)\b/.test(s) && /\b(caiu|entrou|recebi|recebido|confirmad[oa]|confirmo|ta pago|esta pago|pago|valor correto|certinho)\b/.test(s) }

// msgs: as mensagens do dono/equipe na conversa do dono (e da equipe dentro da conversa do cliente). Acha a confirmação
// nos 30 min antes da mensagem da Maia
export function confirmacaoDoDono(quando: string, msgs: { autor?: string; texto?: any; criado_em: string }[], janelaMin = 30) {
  const t = Date.parse(quando)
  return msgs.filter(m => (m.autor === 'dono' || m.autor === 'equipe') && Date.parse(m.criado_em) <= t && t - Date.parse(m.criado_em) <= janelaMin * 60e3 && donoDisseQueCaiu(m.texto)).slice(-1)[0] || null
}

// ---------- sugestões sem IA ----------
export function sugestoesDosNumeros(n: any): string[] {
  const s: string[] = []
  const pl = (k: number, um: string, v: string) => `${k} ${k === 1 ? um : v}`
  if (n.pagamento_sem_dono) s.push(`Ver ${pl(n.pagamento_sem_dono, 'pagamento confirmado', 'pagamentos confirmados')} pro cliente sem o dono conferir antes.`)
  if (n.preco_antes_do_valor) s.push(`Marcar "isso está errado" ${n.preco_antes_do_valor === 1 ? 'na resposta' : 'nas ' + n.preco_antes_do_valor + ' respostas'} com preço antes do valor.`)
  if (n.nao_soube) s.push(`Pôr no cadastro a resposta ${n.nao_soube === 1 ? 'da pergunta' : 'das ' + n.nao_soube + ' perguntas'} que ela não soube.`)
  if (n.passagens_fora_regra) s.push(`Ver ${pl(n.passagens_fora_regra, 'passagem', 'passagens')} pro dono fora da regra: se era fácil, ensinar.`)
  if (n.demoradas || n.sem_resposta) s.push(`Ver por que ${pl(n.demoradas + n.sem_resposta, 'mensagem demorou ou ficou', 'mensagens demoraram ou ficaram')} sem resposta.`)
  if (n.sumiram) s.push(`Conferir se a retomada está marcada pra ${pl(n.sumiram, 'cliente que sumiu', 'clientes que sumiram')}.`)
  if (n.fora_do_tom) s.push(`Revisar o tom de ${pl(n.fora_do_tom, 'resposta', 'respostas')}.`)
  return s.slice(0, 3)
}

// os pontos de verdade do dia (o que entra no "pra olhar")
export const pontosDos = (n: any) => (n.preco_antes_do_valor || 0) + (n.fora_do_tom || 0) + (n.demoradas || 0) + (n.sem_resposta || 0) + (n.passagens_fora_regra || 0) + (n.nao_soube || 0) + (n.sumiram || 0) + (n.pagamento_sem_dono || 0)

// ---------- depois da IA: tira sugestão que contradiz o que o sistema conferiu ----------
// fatos: { nao_soube, pagamento_sem_dono, pagamento_com_dono, testes: [nomes], passagens_regra }
export function limpaSugestoes(sugs: any[], fatos: any, max = 3): string[] {
  const out: string[] = []
  const nomesTeste = (fatos.testes || []).map((x: any) => semAc(x)).filter((x: string) => x.length >= 4)
  for (const x of sugs || []) {
    let t = curto(x, 400)
    const s = semAc(t)
    if (!t) continue
    if (!fatos.nao_soube && /\bnao soube\b/.test(s)) continue
    if (!fatos.pagamento_sem_dono && /\b(pix|pagamento|comprovante)\b/.test(s) && /(verific|confer|checa|checagem|sozinha|antes de (qualquer )?confirm)/.test(s)) continue
    if (nomesTeste.some((n: string) => s.includes(n))) continue
    if (/\b(teste|configuracao)\b/.test(s) && (fatos.testes || []).length) continue
    // curta: até a 1ª frase, no máximo 160 letras
    const frase = t.split(/(?<=[.!?])\s+/)[0]
    t = curto(frase.length >= 20 ? frase : t, 160)
    if (out.some(o => semAc(o) === semAc(t))) continue
    out.push(t)
    if (out.length >= max) break
  }
  return out
}

// ---------- análises já gravadas (antes de 30/11): revê com as regras novas, sem mexer no banco ----------
// Só olha o que ficou gravado: trecho "não soube" que era comprovante vira passagem por regra; "ficou sem resposta" que era só
// número de ID vira teste; "sumiu" logo depois do comprovante (o cliente pagou) sai. Se mudou algo, as sugestões e o resumo
// da IA (que partiam do alarme falso) dão lugar às sugestões sem IA.
export function revisaAnalise(d: any) {
  if (!d || d.versao >= 2) return d
  const n = { ...(d.numeros || {}) }
  if (n.passagens_fora_regra == null) n.passagens_fora_regra = n.passagens_dono || 0   // antes toda passagem contava como ponto
  const trechos: any[] = [], info: any[] = [...(d.info || [])]
  let mudou = false
  for (const t of d.trechos || []) {
    const tipo = String(t.tipo || '')
    if (tipo === 'não soube responder' && passagemPorRegra(null, t.texto)) {
      mudou = true; n.nao_soube = Math.max(0, (n.nao_soube || 0) - 1); n.passagens_dono = (n.passagens_dono || 0) + 1
      info.push({ conversa_id: t.conversa_id, nome: t.nome, tipo: 'passou pra equipe (regra)', texto: passagemPorRegra(null, t.texto) })
      continue
    }
    if (tipo === 'ficou sem resposta' && soNumeroDeId(t.texto)) {
      mudou = true; n.sem_resposta = Math.max(0, (n.sem_resposta || 0) - 1); n.testes = (n.testes || 0) + 1
      info.push({ conversa_id: t.conversa_id, nome: t.nome, tipo: 'teste, não contada', texto: 'só números de ID (configuração)' })
      continue
    }
    if (/^sumiu/.test(tipo) && /comprovante/i.test(String(t.texto || ''))) {
      mudou = true; n.sumiram = Math.max(0, (n.sumiram || 0) - 1)
      info.push({ conversa_id: t.conversa_id, nome: t.nome, tipo: 'pagou', texto: 'mandou o comprovante: não conta como sumiu' })
      continue
    }
    trechos.push(t)
  }
  if (!mudou) return { ...d, pontos: d.pontos ?? pontosDos(n) }
  // a conversa de teste também não conta como conversa (quando era a única do dia, o dia fica zerado)
  if (n.testes && n.conversas) { n.conversas = Math.max(0, n.conversas - n.testes); n.msgs_cliente = n.conversas ? n.msgs_cliente : 0 }
  return { ...d, numeros: n, trechos, info, pontos: pontosDos(n), sugestoes: sugestoesDosNumeros(n), conclusoes: '', ia: false, revisada: true }
}
