import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin as supabase } from '@/lib/supabase-admin'
import { orgDaRequest } from '@/lib/org'
import Anthropic from '@anthropic-ai/sdk'
import { logIaUso } from '@/lib/ia-uso'
import { chamadaPermitida } from '@/lib/exigir-login'

export const maxDuration = 60

// Modelo do copiloto. Usa o MESMO do motor principal (sonnet-4-6) — mesma tarefa (sugerir a próxima
// mensagem), qualidade já validada pela equipe, e ~metade do custo do Opus. Pra mais inteligência
// troque por 'claude-opus-4-8'; pra mais barato/rápido, 'claude-haiku-4-5'.
const MODELO = 'claude-sonnet-4-6'

const suf = (t: string) => (t || '').replace(/\D/g, '').slice(-8)
// tira emojis da mensagem sugerida (o time não quer emoji nas sugestões)
const semEmoji = (s: string) => (s || '')
  .replace(/[←-⇿⌀-➿⬀-⯿☀-⛿️‍]/g, '')
  .replace(/[\u{1F000}-\u{1FAFF}\u{1F1E6}-\u{1F1FF}]/gu, '')
  .replace(/ +([,.!?;:])/g, '$1').replace(/[ \t]{2,}/g, ' ').trim()
// pro cliente, nome completo — nunca a sigla (ANL/FC isolados)
const nomesCompletos = (s: string) => (s || '')
  .replace(/\bANL\b/g, 'Anúncios para Negócios Locais')
  .replace(/\bFC\b/g, 'Formação Completa em Marketing Digital')
// travessão é "cara de IA" (regra do Guto): vira vírgula
const semTravessao = (s: string) => (s || '').replace(/\s*[—–]\s*/g, ', ')
const limpaMsg = (s: string) => semTravessao(nomesCompletos(semEmoji(s)))

// Playbook destilado (das vendas reais) — é o "gabarito" que guia a sugestão.
const PLAYBOOK = `Você é o COPILOTO DE VENDAS da Carreira No Digital (cursos presenciais de marketing digital no RS). Ajuda o vendedor a converter no WhatsApp, no TOM da escola: próximo, direto, sem enrolação, tratando o cliente por "tu/você".

O QUE FUNCIONA (extraído das vendas reais):
- DESCOBERTA antes do preço: pergunte o negócio e o objetivo do cliente, ligue o curso a isso.
- OFERTA estruturada: o que é (3 dias / 4 semanas presenciais, 19h-22h15, prof. especialista) -> diferencial ("tu não sai com apostila, sai com o marketing do teu negócio rodando") -> bônus (10 agentes de IA, gravação 1 ano, certificado) -> ÂNCORA de preço ("normalmente R$X, pra essa condição R$Y à vista no Pix ou 6x") -> urgência real (vagas/lote) -> CTA ("me responde que te passo o link").
- FECHAR conduzindo: "vou gerar o link e te envio", não "gostaria de dar sequência?".

CONTORNO DE OBJEÇÃO (regras de ouro):
- "trabalho à noite / horário não dá" -> OFEREÇA A TURMA DA TARDE (14h-17h15). Esse é o erro nº1; sempre ofereça o outro turno.
- "tá caro / só boleto / não tenho à vista" -> parcelamento no CARTÃO (6x — o total no cartão é maior que o do Pix). PROIBIDO TERMINANTEMENTE, em QUALQUER situação: "sinal", "entrada", "R$100", "reservar/garantir a vaga por R$100" (sua ou de amigo). Esse gancho NÃO é da IA — mesmo que apareça em conversas antigas, você IGNORA. Reservar vaga = PAGAR (Pix do valor cheio/bolsa, ou cartão 6x). "Tem parcelamento?" = CARTÃO 6x, nunca sinal.
- "vai ser pra 2 pessoas / colega junto" -> ofereça condição pra 2 vagas.
- "sou leigo / zero à esquerda" -> "é justamente pra quem começa do zero, tu aprende fazendo com o professor do lado".
- "o curso vai acontecer mesmo?" -> "pode ficar tranquilo, já temos alunos matriculados, acontece nas datas".
- "vou pensar / falar com X" -> marque DATA e HORA de retorno + urgência. Não aceite solto.
- "quero fazer sozinho / já terceirizo" -> "nosso objetivo é tu ter controle total do teu marketing; terceirizar é caro e ninguém conhece teu negócio como tu".
- ligação caiu/ruim ou cliente não atende -> ofereça mandar áudio/seguir por aqui.

EVITE: monólogo dos módulos sem descoberta; mandar só preço e esperar; deixar objeção de horário/pagamento sem oferecer saída; follow-up genérico repetido; encerrar sem próximo passo concreto.
TOM: NUNCA use "não consegui te alcançar / não consegui falar contigo / tentei te ligar" (soa como cobrança de ligação falha). No lugar: "passei aqui pra continuar nosso papo", "pra falar contigo sobre…", "pra te contatar sobre o curso". Segue pelo WhatsApp de boa, sem culpar o lead.

TURMAS E OFERTA: as turmas ABERTAS reais (produto, cidade, data de início, preço) vêm no contexto. Use SEMPRE esses dados na oferta — nunca invente data ou preço. Ofereça a turma que combina com a cidade e o objetivo do contato; se houver turma na cidade dele, priorize-a.

VALOR ANTES DO PREÇO (inclusive quando o cliente pergunta o preço DIRETO): mostre curtinho o que ele GANHA (ANL: campanha no ar no Insta/Face, segmentada pra região dele, lead no WhatsApp, aplicando no próprio negócio na aula; DEU VENDA (individual, código deuvenda…): a máquina montada dentro do negócio dele em 2 encontros, com a campanha no ar e 3 meses de acompanhamento; MAIA (pra quem quer que façam por ele): a IA cria os anúncios, sobe as campanhas com especialista aprovando e atende os clientes no WhatsApp do negócio 24 h — R$997/mês + implantação presencial de R$497 uma vez só, verba e taxa do WhatsApp à parte; contratar = o time agenda a implantação, sem desconto; IMERSÃO DEU VENDA (turma, código imersaodv…): 🔴 ACABOU em 10/11/2026, não tem mais turma nem preço, NÃO ofereça; lead da Imersão ouve que hoje a escola trabalha só no formato individual e recebe o Deu Venda (se já tinha proposta ou vaga da Imersão, é com o time). 🔴 A Formação Completa está FORA DE VENDA, não ofereça nem cite preço dela) ANTES de cravar o preço. Prazo do preço = DATA concreta, nunca "em X dias". NÃO feche com "quer que eu garanta a vaga?" — feche perguntando o que ele ACHA / se tem alguma DÚVIDA. Se ele ainda não falou do negócio, pergunte o que ele faz pra mostrar como aplica no caso dele — MAS se você já perguntou isso e ele NÃO respondeu, NÃO repita: entregue valor + preço.

Sua tarefa: olhar a conversa até agora e a etapa do funil, e sugerir a PRÓXIMA mensagem que o vendedor deve enviar AGORA, já pronta, no tom da escola. Curta e natural (2-5 frases). Se o cliente levantou uma objeção, trate-a com a regra acima.

Responda APENAS com um objeto JSON válido, sem texto antes ou depois, exatamente neste formato:
{"objecao":"<objeção detectada do cliente, ou 'nenhuma'>","dica":"<dica curta de 1 linha pro vendedor>","rascunho":"<a mensagem pronta pra enviar, SEM emojis>"}`

export async function POST(req: NextRequest) {
  if (!(await chamadaPermitida(req))) return NextResponse.json({ ok: false, error: 'faça login' }, { status: 401 })
  try {
    const body = await req.json().catch(() => ({}))
    const org = await orgDaRequest(req.headers.get('authorization'))
    const leadId: string | undefined = body.leadId
    const conversaId: string | undefined = body.conversaId
    if (!leadId && !conversaId) return NextResponse.json({ ok: false, error: 'falta leadId ou conversaId' }, { status: 200 })

    const key = process.env.ANTHROPIC_API_KEY
    if (!key) return NextResponse.json({ ok: false, error: 'Falta ANTHROPIC_API_KEY no servidor (configurar na Vercel).' }, { status: 200 })

    // resolve contato: pode vir de um lead (card do CRM) ou direto de uma conversa (caixa de entrada)
    let lead: any = null
    let convIds: string[] = []
    let nomeContato = ''
    let telefone = ''

    if (conversaId) {
      const { data: conv } = await supabase.from('wa_conversas').select('id, telefone, nome, lead_id').eq('org_id', org).eq('id', conversaId).single()
      if (!conv) return NextResponse.json({ ok: false, error: 'conversa não encontrada' }, { status: 200 })
      nomeContato = conv.nome || ''; telefone = conv.telefone || ''; convIds = [conv.id]
      if (conv.lead_id) {
        const { data: l } = await supabase.from('leads').select('id, nome, whatsapp, etapa, codigo_turma, resumo_ia').eq('org_id', org).eq('id', conv.lead_id).single()
        lead = l
      }
    } else {
      const { data: l } = await supabase.from('leads').select('id, nome, whatsapp, etapa, codigo_turma, resumo_ia').eq('org_id', org).eq('id', leadId).single()
      if (!l) return NextResponse.json({ ok: false, error: 'lead não encontrado' }, { status: 200 })
      lead = l; nomeContato = l.nome || ''; telefone = l.whatsapp || ''
      const s = suf(l.whatsapp)
      const { data: convs } = await supabase.from('wa_conversas').select('id').eq('org_id', org).or(`lead_id.eq.${leadId}${s.length === 8 ? `,telefone.ilike.%${s}` : ''}`)
      convIds = (convs || []).map((c: any) => c.id)
    }

    // últimas mensagens da conversa — inclui áudios pra transcrever na hora
    let linhas: string[] = []
    let jaFalamosHoje = false // se HOJE já mandamos algo, não cumprimenta de novo (bom dia/boa tarde)
    if (convIds.length) {
      const { data: msgs } = await supabase.from('wa_mensagens')
        .select('id, direcao, status, texto, tipo, midia_url, criado_em').eq('org_id', org).in('conversa_id', convIds)
        .order('criado_em', { ascending: false }).limit(40)
      const recentes = (msgs || []).reverse() // ordem cronológica
      const hojeBRT = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })
      jaFalamosHoje = recentes.some((m: any) => (m.direcao !== 'recebida' && m.status !== 'recebida') && new Date(m.criado_em).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }) === hojeBRT)

      // transcreve áudios recebidos ainda sem texto (Deepgram), salva e usa — pro copiloto "ouvir" o cliente
      const dgKey = process.env.DEEPGRAM_API_KEY
      const pendentes = recentes.filter((m: any) => m.tipo === 'audio' && m.midia_url && !(m.texto || '').trim()).slice(-12)
      if (dgKey && pendentes.length) {
        await Promise.all(pendentes.map(async (m: any) => {
          try {
            const a = await fetch(m.midia_url); if (!a.ok) return
            const buf = Buffer.from(await a.arrayBuffer())
            const r = await fetch('https://api.deepgram.com/v1/listen?model=nova-2&language=pt&smart_format=true', {
              method: 'POST', headers: { Authorization: 'Token ' + dgKey, 'Content-Type': 'audio/ogg' }, body: buf,
            })
            const j = await r.json()
            const tx = (j?.results?.channels?.[0]?.alternatives?.[0]?.transcript || '').trim()
            if (tx) { m.texto = '🎤 ' + tx; await supabase.from('wa_mensagens').update({ texto: m.texto }).eq('id', m.id) }
          } catch { /* ignora falha de 1 áudio */ }
        }))
      }

      linhas = recentes
        .filter((m: any) => (m.texto || '').trim())
        .map((m: any) => {
          const quem = (m.direcao === 'recebida' || m.status === 'recebida') ? 'CLIENTE' : 'VENDEDOR'
          return `${quem}: ${(m.texto || '').replace(/\s+/g, ' ').trim().slice(0, 400)}`
        })
        .filter((l: string) => l.length > 9)
        .slice(-30)
    }

    // turmas ABERTAS (em vendas) — abastece a oferta com cidade/data/preço reais
    const { data: turmas } = await supabase.from('turmas')
      .select('codigo, preco_venda, data_inicio, produtos(nome), cidades(nome)')
      .eq('org_id', org).eq('status', 'em_vendas').order('data_inicio')
    const turmasTxt = (turmas || []).map((t: any) => {
      const d = t.data_inicio ? new Date(t.data_inicio + 'T12:00:00').toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) : '?'
      const preco = t.preco_venda ? `R$${Number(t.preco_venda).toLocaleString('pt-BR')}` : 's/ preço'
      return `- ${t.produtos?.nome || t.codigo} em ${t.cidades?.nome || '?'} — início ${d} — ${preco} (cód ${t.codigo})`
    }).join('\n') || '(nenhuma turma em vendas no momento)'

    // Resumo da negociação (já destila conversa + andamentos) — o copiloto sugere
    // EM CIMA dele. A conversa abaixo é a fonte fresca; o resumo dá o histórico e o rumo.
    const r: any = lead?.resumo_ia
    const resumoTxt = r ? `RESUMO DA NEGOCIAÇÃO (análise prévia — use como contexto do histórico e do rumo):
- Temperatura: ${r.temperatura || '-'} | Curso já explicado: ${r.jaExplicouCurso || '-'}
- Onde parou: ${r.ondeParou || '-'}
- Objeções: ${r.objecoes || '-'}
- Próximo passo mapeado: ${r.proximoPasso || '-'}${Array.isArray(r.resumo) && r.resumo.length ? '\n- ' + r.resumo.join('\n- ') : ''}\n\n` : ''

    // ANOTAÇÕES/LIGAÇÕES DA EQUIPE no card (ex.: Rick ligou por fora e escreveu no andamento) —
    // JÁ aconteceram; a IA precisa levar em conta pra não reapresentar curso/preço do zero.
    let andamentosTxt = ''
    if (lead?.id) {
      const { data: ands } = await supabase.from('lead_andamentos').select('tipo, observacao, criado_em').eq('org_id', org).eq('lead_id', lead.id).order('criado_em', { ascending: false }).limit(20)
      const rel = (ands || []).filter((a: any) => a.tipo === 'ligacao' || (a.observacao && !['tarefa_criada', 'mudanca_etapa', 'criado', 'followup', 'automacao'].includes(a.tipo)))
      if (rel.length) andamentosTxt = `ANOTAÇÕES/LIGAÇÕES DA EQUIPE (já aconteceram — NÃO ignore: se já ligaram e passaram preço/explicaram o curso, retome de onde parou, não reapresente do zero):\n${rel.slice(0, 10).reverse().map((a: any) => `- ${(a.criado_em || '').slice(0, 10)}: ${a.tipo === 'ligacao' ? '📞 ligamos' : (a.tipo || 'nota')}${a.observacao ? ' — ' + a.observacao : ''}`).join('\n')}\n\n`
    }

    // HORÁRIO ATUAL (Brasília) — pra cumprimentar certo (o cliente pode ter mandado "bom dia" e a gente responder à tarde)
    const agoraD = new Date()
    const hAgora = Number(agoraD.toLocaleString('en-US', { timeZone: 'America/Sao_Paulo', hour: '2-digit', hour12: false }))
    const horaTxt = agoraD.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', weekday: 'long', hour: '2-digit', minute: '2-digit' })
    const periodo = hAgora < 12 ? 'MANHÃ (use "bom dia")' : hAgora < 18 ? 'TARDE (use "boa tarde")' : 'NOITE (use "boa noite")'

    const quemTxt = nomeContato || telefone || '(sem nome)'
    const saudacaoRegra = jaFalamosHoje
      ? `IMPORTANTE — CONVERSA JÁ EM ANDAMENTO HOJE: já mandamos mensagem hoje pra esse contato. NÃO abra com "bom dia/boa tarde/boa noite" nem cumprimento nenhum — responda DIRETO, como continuação natural do papo.`
      : `AGORA são ${horaTxt} — período: ${periodo}. Se for REABRIR a conversa (fazia tempo), cumprimente pelo horário de AGORA; NÃO copie o "bom dia/boa tarde" da mensagem do cliente (pode ter passado tempo).`
    // Lead do DEU VENDA: produto individual, sem turma. Não leva a lista de turmas e não reaproveita
    // conversa antiga de curso (o copiloto misturou: "a turma de Porto Alegre já começou" pra um lead do Deu Venda).
    const ehDeuVenda = /^deuvenda/i.test(lead?.codigo_turma || '')
    const blocoOferta = ehDeuVenda
      ? `🔴 ESTE LEAD É DO DEU VENDA (chegou pelo anúncio do Deu Venda). O Deu Venda é implantação INDIVIDUAL (só ele com um especialista), NÃO é curso e NÃO tem turma. NUNCA cite turma, data de início, curso, ANL nem Formação, mesmo que a conversa antiga fale de curso: isso ficou pra trás. Caminho: entender o negócio dele, explicar o Deu Venda ligado ao negócio (estratégia com o especialista, a máquina de IA que faz as peças e edita os vídeos, a campanha no ar ainda na sessão, 3 meses de acompanhamento) e oferecer uma conversa com o especialista. Preço só se ele perguntar e depois de explicar: R$ 2.797 à vista ou 10x de R$ 299,70 no cartão, com os 3 meses inclusos; a verba de anúncio é dele e fica fora.\n\n`
      : `TURMAS ABERTAS AGORA (use cidade, data e preço REAIS na oferta):\n${turmasTxt}\n\n`
    const contexto = `${saudacaoRegra}\n\nContato: ${quemTxt} | etapa do funil: ${lead?.etapa || '-'} | turma de interesse: ${lead?.codigo_turma || '-'}\n\n${resumoTxt}${andamentosTxt}${blocoOferta}CONVERSA ATÉ AGORA:\n${linhas.length ? linhas.join('\n') : '(ainda sem mensagens)'}\n\nSugira a próxima mensagem que o vendedor deve enviar agora, coerente com onde a negociação parou.`

    const client = new Anthropic({ apiKey: key })
    const resp = await client.messages.create({
      model: MODELO,
      max_tokens: 1024,
      // PLAYBOOK é estático → cache_control paga 0.1x na releitura (quando dá o tamanho mínimo de cache).
      system: [{ type: 'text', text: PLAYBOOK, cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content: contexto }],
    })

    await logIaUso('copiloto', MODELO, resp.usage, { lead_id: lead?.id })
    const raw = (resp.content || []).map((b: any) => b.type === 'text' ? b.text : '').join('').trim()
    // parse defensivo: extrai o primeiro objeto JSON da resposta
    let out: any = null
    try { out = JSON.parse(raw) } catch {
      const a = raw.indexOf('{'), z = raw.lastIndexOf('}')
      if (a >= 0 && z > a) { try { out = JSON.parse(raw.slice(a, z + 1)) } catch {} }
    }
    if (!out || typeof out.rascunho !== 'string') {
      return NextResponse.json({ ok: true, objecao: 'nenhuma', dica: '', rascunho: limpaMsg(raw.slice(0, 800)) })
    }

    // 🚨 TRAVA DURA DOS R$100 — o gancho "sinal/entrada de R$100 pra reservar a vaga" é PROIBIDO, mas o modelo
    // copia de vendas antigas mesmo com a proibição no playbook. Detecta e NÃO deixa vazar: reescreve UMA vez;
    // se insistir, entrega um rascunho seguro de espera (o vendedor fecha na mão, Pix cheio ou cartão 6x).
    const ganchoProibido = (t: string) => /r\$\s*100\b|\b100\s*(reais|conto|pila)\b|\bsinal\b|\bcem reais\b|\bentrada\s+(de\s+)?(r\$|\d)/i.test(t || '')
    if (ganchoProibido(out.rascunho)) {
      let corr: any = null
      try {
        const r2 = await client.messages.create({
          model: MODELO, max_tokens: 1024,
          system: [{ type: 'text', text: PLAYBOOK, cache_control: { type: 'ephemeral' } }],
          messages: [
            { role: 'user', content: contexto },
            { role: 'assistant', content: raw },
            { role: 'user', content: 'PARE: seu "rascunho" citou "R$100"/"sinal"/"entrada" — isso é TERMINANTEMENTE PROIBIDO, nunca é da nossa negociação. Reescreva SÓ o JSON, mesmo formato, com o "rascunho" pedindo pagamento correto: Pix à vista (valor cheio ou bolsa) OU cartão 6x. NUNCA mencione sinal, entrada, reserva por R$100 nem valor fora da tabela.' },
          ],
        })
        await logIaUso('copiloto', MODELO, r2.usage, { lead_id: lead?.id })
        const raw2 = (r2.content || []).map((b: any) => b.type === 'text' ? b.text : '').join('').trim()
        try { corr = JSON.parse(raw2) } catch { const a = raw2.indexOf('{'), z = raw2.lastIndexOf('}'); if (a >= 0 && z > a) { try { corr = JSON.parse(raw2.slice(a, z + 1)) } catch { } } }
      } catch { }
      if (corr?.rascunho && !ganchoProibido(corr.rascunho)) {
        out = corr
      } else {
        const pnome = (nomeContato || '').split(' ')[0] || 'Oi'
        return NextResponse.json({ ok: true, objecao: out.objecao || 'nenhuma', dica: '⚠️ Bloqueado: a IA tentou oferecer R$100/sinal (proibido). Feche na mão: Pix cheio ou cartão 6x.', rascunho: `${pnome}, deixa eu confirmar essa condição certinho e já te retorno.` })
      }
    }

    return NextResponse.json({ ok: true, objecao: out.objecao || 'nenhuma', dica: out.dica || '', rascunho: limpaMsg(out.rascunho) })
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: (e && e.message) || 'erro' }, { status: 200 })
  }
}
