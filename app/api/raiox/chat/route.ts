// Raio-X do Negócio: o chat com a Maia na página do relatório. POST { t, texto } → resposta em texto corrido (streaming).
// Mesmo padrão do chat do Clientes de Volta: claude-opus-5-5 (RX_MODELO troca), pensamento adaptativo com esforço baixo, fallbacks "default" do servidor
// (beta server-side-fallback-2026-07-01), sistema com cache (o relatório inteiro vai nele). 60 mensagens por pedido, por 30 dias a partir do primeiro relatório.
// A conversa fica em rx_mensagens (a pergunta antes de chamar a IA; a resposta só se veio inteira).
import { NextRequest } from 'next/server'
import Anthropic from '@anthropic-ai/sdk'
import { rxDb as db } from '@/lib/raiox-loja/db'
import { rxConfig as cfg, limpa } from '@/lib/raiox-loja/config'
import { sistemaMaia } from '@/lib/raiox-loja/maia'
import { resposta, pedidoDoToken, estadoChat } from '@/lib/raiox-loja/http'

export const dynamic = 'force-dynamic'
export const maxDuration = 120
const HISTORICO = 30
const RECUSA = 'Essa eu não consigo responder por aqui. Vamos voltar pro teu raio-x? Me diz qual parte tu quer entender melhor.'
const FALHA = '\n\n(Não consegui terminar a resposta agora. Tenta mandar de novo em instantes.)'

export async function POST(req: NextRequest) {
  const b: any = await req.json().catch(() => ({}))
  const p = await pedidoDoToken(b.t)
  if (!p) return resposta({ erro: 'relatório não encontrado' }, 404)
  if (!p.raiox || !p.pronto_em) return resposta({ erro: 'o teu raio-x ainda está sendo preparado' }, 409)
  const st = estadoChat(p)
  if (!st.aberto) return resposta({ erro: st.usadas >= cfg.limiteMensagens
    ? `Tu usou as ${cfg.limiteMensagens} mensagens com a Maia. O relatório continua aberto. Se precisar de ajuda, responde o e-mail do raio-x.`
    : `O chat com a Maia ficou aberto por ${cfg.diasChat} dias e já encerrou. O relatório continua aberto.`, limite: true }, 429)
  const texto = limpa(b.texto, 3000)
  if (!texto) return resposta({ erro: 'escreve a tua mensagem' }, 400)
  if (!process.env.ANTHROPIC_API_KEY) return resposta({ erro: 'a Maia está indisponível agora, tenta mais tarde' }, 503)

  const antes = await db.busca('mensagens', { pedido_id: p.id }, { ordem: 'criado_em.desc', limite: HISTORICO })
  await db.insere('mensagens', { pedido_id: p.id, papel: 'user', texto })
  await db.atualiza('pedidos', { id: p.id }, { mensagens_usadas: st.usadas + 1 })

  const historico: Anthropic.Beta.BetaMessageParam[] = antes.reverse().map((m: any) => ({ role: m.papel === 'assistant' ? 'assistant' : 'user', content: String(m.texto) }))
  while (historico.length && historico[0].role !== 'user') historico.shift()
  historico.push({ role: 'user', content: [{ type: 'text', text: texto, cache_control: { type: 'ephemeral' } }] })
  const sistema = sistemaMaia(p)

  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })
  const enc = new TextEncoder()
  const corpo = new ReadableStream({
    async start(controller) {
      let tudo = ''
      // igual ao Clientes de Volta (12/12): o modelo às vezes embrulha a resposta numa etiqueta (<print>...</print>); segura o fim pra tirar
      let pend = '', etiqueta: string | null = null, comecou = false
      const manda = (s: string) => { try { controller.enqueue(enc.encode(s)) } catch { /* fechou a tela: segue pra salvar */ } }
      const emite = (fim: boolean) => {
        if (!comecou) {
          const m = pend.match(/^\s*<([a-z_]{2,20})>/i)
          if (m) { etiqueta = m[1]; pend = pend.slice(m[0].length) }
          else if (!fim && /^\s*<[a-z_]{0,20}$/i.test(pend)) return
          comecou = true
        }
        if (etiqueta) pend = pend.split(`</${etiqueta}>`).join('')
        const sai = fim ? pend : pend.slice(0, Math.max(0, pend.length - 24))
        pend = pend.slice(sai.length)
        if (sai) { tudo += sai; manda(sai) }
      }
      try {
        const params: any = {
          model: cfg.modelo, max_tokens: 4000,
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default',
          thinking: { type: 'adaptive' },
          output_config: { effort: 'low' },
          system: [{ type: 'text', text: sistema, cache_control: { type: 'ephemeral' } }],
          messages: historico,
        }
        const stream = client.beta.messages.stream(params)
        stream.on('text', (t: string) => { pend += t; emite(false) })
        const final: any = await stream.finalMessage()
        emite(true); tudo = tudo.replace(/\s+$/, '')
        if (final.stop_reason === 'refusal') {
          await db.evento('chat_recusa', p.id, { categoria: final.stop_details?.category || null })
          const extra = (tudo ? '\n\n' : '') + RECUSA
          manda(extra); tudo += extra
        }
        if (final.stop_reason === 'max_tokens') { const extra = '\n\n(A resposta ficou longa e foi cortada. Pede "continua" que eu sigo.)'; manda(extra); tudo += extra }
        if (tudo.trim()) await db.insere('mensagens', { pedido_id: p.id, papel: 'assistant', texto: tudo })
        const u = final.usage || {}
        // custo estimado (preço do Opus 5.5 por milhão de tokens, US$: entrada 4, saída 20, cache lido 0,20, cache gravado 5), como no Clientes de Volta
        const custo_usd = +(((u.input_tokens || 0) * 4 + (u.output_tokens || 0) * 20 + (u.cache_read_input_tokens || 0) * 0.2 + (u.cache_creation_input_tokens || 0) * 5) / 1e6).toFixed(5)
        await db.evento('chat', p.id, { modelo: final.model, entrada: u.input_tokens, saida: u.output_tokens, cache_lido: u.cache_read_input_tokens, cache_gravado: u.cache_creation_input_tokens, custo_usd, fim: final.stop_reason })
      } catch (e: any) {
        console.error('rx/chat', p.codigo, String(e?.message || e).slice(0, 300))
        try { emite(true) } catch {}
        try { controller.enqueue(enc.encode(tudo ? FALHA : 'A Maia não conseguiu responder agora. Tenta mandar de novo em instantes.')) } catch {}
        await db.evento('chat_erro', p.id, { erro: String(e?.message || e).slice(0, 300) })
      } finally {
        try { controller.close() } catch {}
      }
    },
  })
  const restantes = cfg.limiteMensagens - (st.usadas + 1)
  return new Response(corpo, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no', 'X-Restantes': String(restantes) } })
}
