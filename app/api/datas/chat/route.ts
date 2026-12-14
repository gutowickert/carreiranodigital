// Datas que vendem: o chat com a Maia dentro de cada missão (copiado do Clientes de Volta). POST { t, missao, texto } → resposta em texto corrido (streaming).
// Modelo claude-opus-5-5 (DAT_MODELO troca), pensamento adaptativo com esforço baixo (responde rápido), fallbacks "default" do servidor
// (beta server-side-fallback-2026-07-01: se o modelo recusar, a própria API tenta outro), sistema com cache. Limite de mensagens por data comprada em config.ts. O prompt leva a data comprada (config.ts) e o dia de hoje.
// A conversa fica em dat_mensagens (a pergunta antes de chamar a IA; a resposta só se veio inteira).
import { NextRequest } from 'next/server'
import Anthropic from '@anthropic-ai/sdk'
import { datDb as db } from '@/lib/datas/db'
import { datConfig as cfg } from '@/lib/datas/config'
import { missaoPorId, montaSistema } from '@/lib/datas/metodo'
import { dataPorId } from '@/lib/datas/config'
import { hojeBR } from '@/lib/periodos'
import { alunoDoToken, resposta, limpa } from '@/lib/datas/aluno'

export const dynamic = 'force-dynamic'
export const maxDuration = 120
const HISTORICO = 40   // últimas mensagens da missão que vão junto (a conversa de uma missão é curta)
const RECUSA = 'Essa eu não consigo responder por aqui. Vamos voltar pra campanha? Me conta em que parte tu estás que eu te ajudo com o próximo passo.'
const FALHA = '\n\n(Não consegui terminar a resposta agora. Tenta mandar de novo em instantes.)'

// 14/12: quando a peça já veio pronta da campanha, a conversa abre pedindo o ajuste (o mesmo texto que a área mostra)
const AJUSTE = 'Esta parte da tua campanha já está pronta, aqui embaixo em Minha entrega. O que tu quer mudar? Pode ser o tom, um produto, o prazo, ou deixar mais curta.'

export async function POST(req: NextRequest) {
  const b: any = await req.json().catch(() => ({}))
  const a = await alunoDoToken(b.t)
  if (!a) return resposta({ erro: 'acesso não encontrado' }, 404)
  const missao = missaoPorId(String(b.missao || ''))
  if (!missao) return resposta({ erro: 'missão não encontrada' }, 400)
  const texto = limpa(b.texto, 4000)
  if (!texto) return resposta({ erro: 'escreve a tua mensagem' }, 400)
  const usadas = +a.mensagens_usadas || 0
  if (usadas >= cfg.limiteMensagens) return resposta({ erro: `Tu chegaste ao limite de ${cfg.limiteMensagens} mensagens com a Maia nesta data. As missões, as tuas entregas, o gerador de arte e a ferramenta continuam abertos. Se precisar de mais ajuda, responde o e-mail de acesso.`, limite: true }, 429)
  if (!process.env.ANTHROPIC_API_KEY) return resposta({ erro: 'a Maia está indisponível agora, tenta mais tarde' }, 503)

  const antes = await db.busca('mensagens', { aluno_id: a.id, missao_id: missao.id }, { ordem: 'criado_em.desc', limite: HISTORICO })
  await db.insere('mensagens', { aluno_id: a.id, missao_id: missao.id, papel: 'user', texto })
  await db.atualiza('alunos', { id: a.id }, { mensagens_usadas: usadas + 1 })

  const historico: Anthropic.Beta.BetaMessageParam[] = antes.reverse().map((m: any) => ({ role: m.papel === 'assistant' ? 'assistant' : 'user', content: String(m.texto).replace(/^\s*<([a-z_]{2,20})>([\s\S]*)<\/\1>\s*$/i, '$2') }))
  while (historico.length && historico[0].role !== 'user') historico.shift()   // a conversa mandada pra IA começa sempre pelo aluno
  historico.push({ role: 'user', content: [{ type: 'text', text: texto, cache_control: { type: 'ephemeral' } }] })
  // a abertura da missão aparece na tela como a primeira fala da Maia; pra IA ela vai no sistema (a conversa precisa começar pelo aluno)
  const sistema = montaSistema(missao, a.perfil || {}, a.entregas || {}, dataPorId(a.data_id), hojeBR()) + `\n\n## Como a conversa começou\nTu abriste esta missão dizendo: "${(a.entregas || {})[missao.id] ? AJUSTE : missao.abertura}"`

  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })
  const enc = new TextEncoder()
  const corpo = new ReadableStream({
    async start(controller) {
      let tudo = ''
      // 12/12 (teste): o modelo às vezes embrulha a resposta inteira numa etiqueta (<print>...</print>). Segura os últimos caracteres
      // antes de mandar, pra tirar a etiqueta de abertura e a de fechamento mesmo quando ela chega partida em dois pedaços.
      let pend = '', etiqueta: string | null = null, comecou = false
      const manda = (s: string) => { try { controller.enqueue(enc.encode(s)) } catch { /* a pessoa fechou a tela: segue gerando pra salvar */ } }
      const emite = (fim: boolean) => {
        if (!comecou) {
          const m = pend.match(/^\s*<([a-z_]{2,20})>/i)
          if (m) { etiqueta = m[1]; pend = pend.slice(m[0].length) }
          else if (!fim && /^\s*<[a-z_]{0,20}$/i.test(pend)) return   // ainda pode ser o começo de uma etiqueta
          comecou = true
        }
        if (etiqueta) pend = pend.split(`</${etiqueta}>`).join('')
        const sai = fim ? pend : pend.slice(0, Math.max(0, pend.length - 24))
        pend = pend.slice(sai.length)
        if (sai) { tudo += sai; manda(sai) }
      }
      try {
        const params: any = {
          model: cfg.modelo, max_tokens: 6000,
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default',   // a forma "default" ainda não está nos tipos do SDK instalado (0.107): vai como está
          thinking: { type: 'adaptive' },
          output_config: { effort: 'low' },
          system: [{ type: 'text', text: sistema, cache_control: { type: 'ephemeral' } }],
          messages: historico,
        }
        const stream = client.beta.messages.stream(params)   // sem o signal do pedido: se a pessoa sair da tela, a resposta termina e fica salva pra quando ela voltar
        stream.on('text', (t: string) => { pend += t; emite(false) })
        const final: any = await stream.finalMessage()
        emite(true); tudo = tudo.replace(/\s+$/, '')
        if (final.stop_reason === 'refusal') {
          // a cadeia inteira recusou (o fallback também): troca o pedaço que saiu por uma resposta educada
          await db.evento('chat_recusa', { aluno_id: a.id }, { missao: missao.id, categoria: final.stop_details?.category || null })
          const extra = (tudo ? '\n\n' : '') + RECUSA
          manda(extra); tudo += extra
        }
        if (final.stop_reason === 'max_tokens') { const extra = '\n\n(A resposta ficou longa e foi cortada. Pede "continua" que eu sigo.)'; manda(extra); tudo += extra }
        if (tudo.trim()) await db.insere('mensagens', { aluno_id: a.id, missao_id: missao.id, papel: 'assistant', texto: tudo })
        const u = final.usage || {}
        // 13/12 (Guto): grava quanto cada mensagem custou, pra medir o custo real por aluno.
        // Preço do Opus 5.5 por milhão de tokens (US$): entrada 4, saída 20, cache lido 0,20, cache gravado 5. Outro modelo (recusa → reserva) entra no mesmo preço, como estimativa.
        const custo_usd = +(((u.input_tokens || 0) * 4 + (u.output_tokens || 0) * 20 + (u.cache_read_input_tokens || 0) * 0.2 + (u.cache_creation_input_tokens || 0) * 5) / 1e6).toFixed(5)
        await db.evento('chat', { aluno_id: a.id }, { missao: missao.id, modelo: final.model, entrada: u.input_tokens, saida: u.output_tokens, cache_lido: u.cache_read_input_tokens, cache_gravado: u.cache_creation_input_tokens, custo_usd, fim: final.stop_reason })
      } catch (e: any) {
        console.error('dat/chat', a.id, String(e?.message || e).slice(0, 300))
        try { emite(true) } catch {}
        try { controller.enqueue(enc.encode(tudo ? FALHA : 'A Maia não conseguiu responder agora. Tenta mandar de novo em instantes.')) } catch {}
        await db.evento('chat_erro', { aluno_id: a.id }, { missao: missao.id, erro: String(e?.message || e).slice(0, 300) })
      } finally {
        try { controller.close() } catch {}
      }
    },
  })
  const restantes = cfg.limiteMensagens - (usadas + 1)
  return new Response(corpo, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no', 'X-Restantes': String(restantes) } })
}
