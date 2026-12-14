// Raio-X do Negócio: gera o relatório de um pedido pago, chamando o motor (lib/raiox via ./motor).
// Trava: rxDb.pegaProximo (função rx_pega_proximo do banco, "for update skip locked") marca o pedido "gerando" antes de começar;
// duas chamadas ao mesmo tempo nunca pegam o mesmo pedido. Um pedido que ficou "gerando" mais de 7 minutos (a função caiu) volta pra fila.
// O progresso (frase do motor) vai pro pedido na hora, pra página de obrigado e o relatório mostrarem ao vivo.
// Erro: volta pra fila (status "pago") e a varredura tenta de novo; no 3º erro fica "erro" e avisa o Guto.
import { rxDb as db } from './db'
import { rxConfig as cfg, DIA, linkRelatorio } from './config'
import { enviaEmail, emailPronto } from './email'
import { gerarRaioX, fontesReais, type RaioX } from './motor'
import { fontesComColadas, completaComColadas, type Colada } from './avaliacoes'

const LIMITE_MS = 280e3   // a rota tem 300 s; passou disso conta como erro (e a próxima tentativa recomeça)

export async function gerarUm(codigo: string | null, motivo = ''): Promise<{ ok: boolean; codigo?: string; status?: string; motivo?: string; erro?: string }> {
  const p = await db.pegaProximo(codigo)
  if (!p) return { ok: true, motivo: 'nada pra gerar' }
  const inicio = Date.now()
  await db.evento('gerar_inicio', p.id, { tentativa: p.tentativas, motivo })

  // avaliações que o cliente colou na página de obrigado: entram na ficha dele (fonte: 'cliente'); as que chegam durante a coleta também
  let coladas: Colada[] = Array.isArray(p.avaliacoes_coladas) ? p.avaliacoes_coladas : []
  const emb = fontesComColadas(fontesReais, p.entrada || {}, coladas)
  const releColadas = async () => { const q = await db.um('pedidos', { id: p.id }).catch(() => null); const l = Array.isArray(q?.avaliacoes_coladas) ? q.avaliacoes_coladas : coladas; if (l.length !== coladas.length) { coladas = l; emb.sincroniza(l) } return l }
  const vigia = setInterval(() => { releColadas().catch(() => null) }, 4000)

  // cada frase do motor vai pro banco em ordem, sem segurar o motor
  let fila: Promise<any> = Promise.resolve()
  const aoProgresso = (frase: any, _pct?: any) => {
    let t = String(frase ?? '').replace(/\s+/g, ' ').trim().slice(0, 200)
    // o Google não devolve o texto das avaliações: a frase do motor não pode prometer que leu
    if (/^lendo as avalia/i.test(t)) t = coladas.length ? 'lendo as avaliações que tu colou e escrevendo o teu relatório...' : 'escrevendo o teu relatório e os textos prontos...'
    if (!t) return
    fila = fila.then(() => db.atualiza('pedidos', { id: p.id, status: 'gerando' }, { progresso: t, progresso_em: new Date().toISOString() })).catch(() => null)
  }

  let raiox: RaioX
  try {
    let relogio: any
    const estouro = new Promise<never>((_, rej) => { relogio = setTimeout(() => rej(new Error('passou de 280 s gerando')), LIMITE_MS) })
    try { raiox = await Promise.race([gerarRaioX(p.entrada, aoProgresso, { fontes: emb.fontes }), estouro]) } finally { clearTimeout(relogio); clearInterval(vigia) }
    if (!raiox || typeof raiox !== 'object' || !raiox.voce) throw new Error('o motor devolveu um relatório vazio')
  } catch (e: any) {
    await fila
    const erro = String(e?.message || e).slice(0, 300)
    const desiste = (+p.tentativas || 0) >= cfg.maxTentativas
    await db.atualiza('pedidos', { id: p.id }, desiste
      ? { status: 'erro', erro, gerando_desde: null, progresso: 'Não consegui terminar o teu raio-x. A equipe já foi avisada e te chama.', progresso_em: new Date().toISOString() }
      : { status: 'pago', erro, gerando_desde: null, progresso: 'Deu um tropeço na busca dos dados. Vou tentar de novo em instantes.', progresso_em: new Date().toISOString() })
    await db.evento('gerar_erro', p.id, { erro, tentativa: p.tentativas, desiste, segundos: Math.round((Date.now() - inicio) / 1000) })
    console.error('rx/gerar', p.codigo, erro)
    if (desiste && !p.origem?.teste) {
      try {
        const { avisaDono } = await import('@/lib/recado/avisa-dono')
        const en = p.entrada || {}, ct = p.contato || {}
        await avisaDono('ERRO Raio-X do Negócio', `O relatório não saiu depois de ${p.tentativas} tentativas.\n${en.negocio || ''} · ${en.cidade || ''}\n${ct.nome || ''} · ${ct.email || ''} · ${ct.whatsapp || ''}\nErro: ${erro.slice(0, 160)}\nPedido ${p.codigo}`, 'warning')
      } catch { /* aviso nunca quebra */ }
    }
    return { ok: false, codigo: p.codigo, status: desiste ? 'erro' : 'pago', erro }
  }

  await fila
  // toda avaliação colada sai com resposta pronta (as que o motor não respondeu, o Haiku escreve aqui)
  const completa = async (r: RaioX, l: Colada[]) => { try { return await completaComColadas(r, l, p.entrada?.negocio || '', p.entrada?.ramo || '') } catch (e) { console.error('rx/gerar coladas', p.codigo, String(e).slice(0, 200)); return 0 } }
  await releColadas()
  if (coladas.length) await completa(raiox, coladas)
  const usadas = coladas.length
  const agora = new Date()
  const primeira = !p.pronto_em
  const campos: any = { status: 'pronto', raiox, erro: null, gerando_desde: null, progresso: 'Pronto.', progresso_em: agora.toISOString() }
  if (primeira) { campos.pronto_em = agora.toISOString(); campos.refazer_em = new Date(agora.getTime() + cfg.diasRefazer * DIA).toISOString() }
  await db.atualiza('pedidos', { id: p.id }, campos)
  // colaram bem na hora em que ficou pronto: responde essas também
  const depois = await releColadas()
  if (depois.length > usadas) { await completa(raiox, depois); await db.atualiza('pedidos', { id: p.id }, { raiox }) }
  await db.evento('pronto', p.id, { coladas: depois.length, nota: raiox.voce?.nota_geral ?? null, posicao: raiox.posicao ?? null, segundos: Math.round((Date.now() - inicio) / 1000), refeito: !!p.refeito })

  const ct = p.contato || {}
  if (ct.email && p.token) {
    const r = await enviaEmail(ct.email, p.refeito ? 'Teu novo raio-x está pronto' : 'Teu raio-x do negócio está pronto',
      emailPronto(ct.nome || '', p.entrada?.negocio || '', raiox.voce?.nota_geral ?? null, linkRelatorio(p.token), !!p.refeito), { nomeDe: 'Maia, da Carreira no Digital' })
    await db.evento('email_pronto', p.id, r)
  }
  return { ok: true, codigo: p.codigo, status: 'pronto' }
}
