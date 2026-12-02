import { NextRequest, NextResponse } from 'next/server'
import { createHmac, timingSafeEqual } from 'crypto'
import { after } from 'next/server'
import { transcreverAudioMsg } from '@/lib/transcrever-audio'
import { supabaseAdmin as supabase } from '@/lib/supabase-admin'
import { foneOficial } from '@/lib/whatsapp-oficial'
import { enviarPush } from '@/lib/push'
import { criarOuAtribuirLeadDoWa } from '@/lib/lead-do-wa'
import { classificarTemperatura } from '@/lib/temperatura'
import { lerRespostaDeReconfirmacao } from '@/lib/reconfirmar'
import { ORG_CND } from '@/lib/org'
import { usuarioDoNumero, responder as responderAssistente } from '@/lib/assistente'
import { processarFds, naJanela } from '@/lib/ia-fds'
import { tocarCampainha } from '@/lib/campainha'
import { lerReferral, leadDoAnuncio, ehDeuVenda } from '@/lib/ctwa'
import { atenderDeuVenda } from '@/lib/ia-deu-venda'
import { atenderPlantao, leadDoPlantao } from '@/lib/ia-plantao'
import { disparoDoTime, timeAssumeDoDisparo } from '@/lib/disparo-do-time'
import { anexarDisparoPendente } from '@/lib/disparo-historico'
import { modoPlantao, plantaoLigado } from '@/lib/plantao'

// a IA do fim de semana espera ~45s o lead terminar de escrever antes de agir (lib/ia-fds.ts); a do
// plantão espera 30s e, quando manda proposta, ainda escreve a capa (mais uns 60s): por isso 300
export const maxDuration = 300

// Webhook da API Oficial (Cloud API): recebe STATUS das mensagens enviadas
// (sent/delivered/read/failed) e atualiza cada envio do disparo pelo wamid.
// Também trata RESPOSTAS: quem manda "SAIR" entra no opt-out.
const VERIFY_TOKEN = process.env.WA_OFICIAL_VERIFY_TOKEN || 'cnd-wa-2026'

// palavras que disparam opt-out (resposta exata, sem acento, minúscula)
const PALAVRAS_OPTOUT = new Set(['sair', 'parar', 'pare', 'cancelar', 'descadastrar', 'remover', 'stop', 'sair.'])
const semAcento = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '')

async function registrarOptout(telefone: string) {
  const tel = foneOficial(telefone)
  if (!tel || tel.length < 12) return
  const { data: ja } = await supabase.from('wa_optout').select('telefone').eq('telefone', tel).maybeSingle()
  if (!ja) await supabase.from('wa_optout').insert({ telefone: tel })
  await supabase.from('wa_contatos').update({ status: 'optout', atualizado_em: new Date().toISOString() }).eq('telefone', tel)
}

// Guarda uma RESPOSTA recebida no número de disparo (canal 'oficial'): cria/acha a
// conversa, grava a mensagem e atualiza o funil do contato (respondeu / opt-out).
async function registrarRecebida(m: any, value: any) {
  const tel = foneOficial(m.from || '')
  if (!tel || tel.length < 12) return
  const nome = value?.contacts?.[0]?.profile?.name || null

  let tipo = 'texto'
  let texto: string | null = null
  let midiaUrl: string | null = null
  let midiaMime: string | null = null
  const proxy = (mid: string) => `/api/wa-oficial/midia?id=${mid}`
  if (m.type === 'text') texto = m.text?.body || ''
  else if (m.type === 'image') { tipo = 'imagem'; texto = m.image?.caption || null; midiaMime = m.image?.mime_type || 'image/jpeg'; if (m.image?.id) midiaUrl = proxy(m.image.id) }
  else if (m.type === 'audio' || m.type === 'voice') { tipo = 'audio'; midiaMime = m.audio?.mime_type || 'audio/ogg'; if (m.audio?.id) midiaUrl = proxy(m.audio.id) }
  else if (m.type === 'video') { tipo = 'video'; texto = m.video?.caption || null; midiaMime = m.video?.mime_type || 'video/mp4'; if (m.video?.id) midiaUrl = proxy(m.video.id) }
  else if (m.type === 'document') { tipo = 'documento'; texto = m.document?.filename || 'documento'; midiaMime = m.document?.mime_type || null; if (m.document?.id) midiaUrl = proxy(m.document.id) }
  else if (m.type === 'sticker') { tipo = 'imagem'; midiaMime = 'image/webp'; if (m.sticker?.id) midiaUrl = proxy(m.sticker.id) }
  // REAÇÃO — o cliente responde com um emoji EM CIMA da mensagem, em vez de escrever.
  //
  // ⚠️ Isto caía no `else` genérico lá embaixo e virava o texto literal "(reaction)": o time via
  // isso na conversa e o emoji sumia. Aconteceu 22 vezes nas últimas 1.500 mensagens recebidas.
  // Não é detalhe — muita gente responde 👍 em vez de escrever "ok", e esse sinal estava sendo
  // perdido.
  //
  // A Meta manda { reaction: { emoji, message_id } }. `message_id` diz a QUAL mensagem a pessoa
  // reagiu — aqui a gente ignora e mostra a reação como uma mensagem comum. Pra grudar na mensagem
  // original, como no WhatsApp, seria preciso uma coluna nova e mudança na tela.
  //
  // Emoji VAZIO quer dizer que a pessoa REMOVEU a reação que tinha posto.
  else if (m.type === 'reaction') {
    const emo = (m.reaction?.emoji || '').trim()
    texto = emo || '↩️ removeu a reação'
  }
  else if (m.type === 'button') texto = m.button?.text || ''
  else if (m.type === 'interactive') texto = m.interactive?.button_reply?.title || m.interactive?.list_reply?.title || ''
  else if (m.type === 'contacts') {
    // contato (vCard) enviado pelo cliente — mostra nome + telefone, não "(contacts)"
    tipo = 'contato'
    texto = (m.contacts || []).map((c: any) => {
      const nome = c?.name?.formatted_name || [c?.name?.first_name, c?.name?.last_name].filter(Boolean).join(' ') || 'Contato'
      const fone = c?.phones?.[0]?.phone || c?.phones?.[0]?.wa_id || ''
      return `👤 ${nome}${fone ? ' — ' + fone : ''}`
    }).join('\n') || '👤 Contato'
  }
  else if (m.type === 'location') { tipo = 'localizacao'; const lo = m.location || {}; texto = `📍 ${lo.name || 'Localização'}${lo.address ? ' — ' + lo.address : (lo.latitude ? ` (${lo.latitude}, ${lo.longitude})` : '')}` }
  else texto = `(${m.type || 'mensagem'})`

  // dedup por wamid (guardado em zapi_id)
  if (m.id) {
    const { data: ja } = await supabase.from('wa_mensagens').select('id').eq('zapi_id', m.id).limit(1)
    if (ja && ja.length) return
  }

  // CRIA o lead (chegada pelo botão do site: 1ª msg traz #ref → UTM/turma/rateio/CAPI) OU
  // vincula ao lead existente pelo telefone. Mesma lógica do webhook Z-API (lib/lead-do-wa.ts).
  // Resposta de disparo FRIO (sem #ref/turma no texto) NÃO vira lead — só marca "respondeu".
  // ANÚNCIO DIRETO PRO WHATSAPP: a 1ª mensagem traz o cartão de origem (referral) com o anúncio e o
  // id do clique. Esse lead nasce pelo anúncio (lib/ctwa.ts), não pelo #ref do site.
  const referral = lerReferral(m)
  const doAnuncio = referral ? await leadDoAnuncio({ telefone: tel, nome, referral }).catch(() => null) : null
  const { lead: leadAtribuido } = doAnuncio
    ? { lead: { id: doAnuncio.id, nome: doAnuncio.nome } }
    : await criarOuAtribuirLeadDoWa(supabase, { telefone: tel, texto, nome, ehLid: false, ehGrupo: false, fromMe: false })
  const leadMatch = leadAtribuido

  // acha/cria a conversa do canal oficial
  let { data: conv } = await supabase.from('wa_conversas').select('*').eq('telefone', tel).eq('canal', 'oficial').maybeSingle()
  if (!conv) {
    const { data: nova } = await supabase.from('wa_conversas').insert({ telefone: tel, nome, canal: 'oficial', lead_id: leadMatch?.id || null }).select().single()
    conv = nova
    // respondeu um disparo sem ter conversa ainda: a nossa mensagem entra antes da resposta (lib/disparo-historico.ts)
    if (nova?.id) await anexarDisparoPendente(ORG_CND, nova.id, tel)
  } else if (!conv.lead_id && leadMatch) {
    await supabase.from('wa_conversas').update({ lead_id: leadMatch.id }).eq('id', conv.id)
    conv.lead_id = leadMatch.id
  }
  if (!conv) return

  const { data: msgIns } = await supabase.from('wa_mensagens').insert({
    conversa_id: conv.id, zapi_id: m.id || null, direcao: 'recebida',
    tipo, texto, midia_url: midiaUrl, midia_mime: midiaMime, status: 'recebida', canal: 'oficial',
  }).select('id').single()

  // ⚠️ O ÁUDIO VIRA TEXTO NA CHEGADA, não quando alguém precisa dele.
  //
  // Antes, quem transcrevia era só o caminho da IA (lib/atendimento-ia, lib/atender-lead). Lead
  // atendido na mão nunca passava por lá: 77 áudios do sistema estão mudos até hoje, e o Patrick
  // Rosa chegou na hora da proposta com a conversa inteira em áudio e nada pra IA ler.
  //
  // Vai no `after()` porque a Meta espera resposta rápida deste webhook — transcrever leva
  // segundos, e um webhook lento a Meta reenvia, o que duplicaria a mensagem na conversa.
  if (tipo === 'audio' && msgIns?.id) {
    after(async () => { try { await transcreverAudioMsg(msgIns.id) } catch { /* melhor esforço */ } })
  }
  // campainha: as abas abertas do sistema conferem o WhatsApp NA HORA (lib/campainha.ts)
  after(tocarCampainha)
  const resumo = texto || (tipo === 'imagem' ? '📷 Imagem' : tipo === 'audio' ? '🎤 Áudio' : tipo === 'video' ? '🎬 Vídeo' : tipo === 'documento' ? '📎 Documento' : '')
  await supabase.from('wa_conversas').update({
    ultima_msg: resumo.slice(0, 200), ultima_msg_em: new Date().toISOString(),
    nao_lidas: (conv.nao_lidas || 0) + 1, nome: conv.nome || nome || null,
  }).eq('id', conv.id)

  // push no celular: se é um LEAD (chegada de site ou lead existente), joga pro inbox principal;
  // se é resposta de disparo frio (sem lead), mantém na caixa de Disparos.
  if (leadMatch) await enviarPush('Nova mensagem 💬', `${conv.nome || nome || tel}: ${resumo}`.slice(0, 120), '/dashboard/whatsapp')
  else await enviarPush('Nova resposta (Disparos) 💬', `${conv.nome || nome || tel}: ${resumo}`.slice(0, 120), '/dashboard/whatsapp-disparos')

  // funil: "SAIR" => opt-out; qualquer outra resposta => respondeu.
  // Casa por sufixo (8 últimos dígitos) pra resolver o 9º dígito do BR.
  const limpo = semAcento((m.text?.body || '').trim().toLowerCase())
  const sufixo = tel.slice(-8)
  // LANÇAMENTO DA MAIA (15/11/2026, lib/maia/lancamento): quem está na lista do lançamento (a "etiqueta maia") é atendido
  // pela Maia, não pela IA do CRM. Só com MAIA_LANCAMENTO_LIGADO=1. "sair" no modo teste da Maia sai do teste, não é opt-out.
  const lanc = await lancamentoEntrada(tel, m, nome, tipo, texto)
  if (lanc && PALAVRAS_OPTOUT.has(limpo) && lanc.emTeste) {
    // segue sem opt-out: a Maia trata o "sair" do teste
  } else if (PALAVRAS_OPTOUT.has(limpo)) {
    await registrarOptout(tel)
  } else {
    const agora = new Date().toISOString()
    await supabase.from('wa_contatos').update({ status: 'respondeu', atualizado_em: agora }).ilike('telefone', `%${sufixo}`).neq('status', 'optout')
    // atribui a resposta à campanha de disparo mais recente desse número
    const { data: ult } = await supabase.from('wa_disparo_envios').select('id').ilike('telefone', `%${sufixo}`).is('respondeu_em', null).order('enviado_em', { ascending: false }).limit(1).maybeSingle()
    if (ult) await supabase.from('wa_disparo_envios').update({ respondeu_em: agora }).eq('id', ult.id)
  }

  // ⚠️ É A RESPOSTA DE UMA RECONFIRMAÇÃO DE ENCONTRO? Isso vem ANTES de qualquer tratamento de
  // lead: quem responde aqui é CLIENTE EM ENTREGA, que muitas vezes nem está no funil. O clique no
  // botão volta como texto ("Sim, confirmado" / "Não vou poder"), e quem trata é lib/reconfirmar.
  // Tratada, a mensagem não precisa de mais nada — a IA de atendimento não tem o que responder a
  // um "sim" de confirmação, e responder viraria conversa onde já estava resolvido.
  try {
    if (texto && await lerRespostaDeReconfirmacao(ORG_CND, tel, texto)) return
  } catch { /* se falhar, segue o fluxo normal — melhor responder duas vezes que não responder */ }

  // LANÇAMENTO DA MAIA: tratado pela Maia → a IA do CRM, o plantão e a devolução pro time não rodam pra esta mensagem
  if (lanc?.tratado) {
    after(async () => { try { const { processa } = await import('@/lib/maia/lancamento/conversa'); await processa(lanc.contato_id!, lanc.msg_id!) } catch { /* melhor esforço */ } })
    return
  }

  // LEAD respondeu no canal oficial. MODELO AUTÔNOMO: a IA ATENDE quem responde — NÃO tira o lead da IA.
  // O lead só sai da IA quando ESCALA (pede humano / a IA tem dúvida) — isso é o handoff_em, setado pelo respondedor.
  let leadId = leadMatch?.id || conv.lead_id
  // PLANTÃO LIGADO: quem escreve do nada (sem vir do site nem do anúncio) normalmente não vira lead e
  // espera o time. Com o time fora, vira lead pra IA atender (lib/ia-plantao.ts, leadDoPlantao) — menos
  // aluno e quem só está respondendo um disparo (esses seguem na caixa de Disparos).
  if (!leadId && msgIns?.id && await plantaoLigado()) {
    const novo = await leadDoPlantao(ORG_CND, tel, nome).catch(() => null)
    if (novo) { leadId = novo; await supabase.from('wa_conversas').update({ lead_id: novo }).eq('id', conv.id) }
  }
  // LEAD DO DEU VENDA COM A IA (veio do anúncio de WhatsApp): quem responde é a IA do Deu Venda
  // (lib/ia-deu-venda.ts), e o lead NÃO volta pro time a cada mensagem. Ela mesma passa pro time
  // quando o lead esquenta. Os outros leads seguem o caminho de sempre, logo abaixo.
  // Respeita o mesmo interruptor geral das outras automações (webhook_logs origem 'ia-automacao'):
  // desligado, a IA do Deu Venda não responde e o lead segue pro time, pelo caminho de baixo (19/10/2026).
  const { data: chave } = await supabase.from('webhook_logs').select('payload').eq('org_id', ORG_CND).eq('origem', 'ia-automacao').order('recebido_em', { ascending: false }).limit(1).maybeSingle()
  const iaDesligada = (chave?.payload as any)?.ligado === false
  // PLANTÃO DA IA (lib/ia-plantao.ts, 27/10/2026): em sombra ou ligado, quem responde é ele — a IA antiga
  // do Deu Venda e a do fim de semana não rodam junto, pra o lead nunca receber duas respostas.
  const plantao = leadId && msgIns?.id ? await modoPlantao() : 'desligado'
  // DISPARO DO TIME (02/12/2026, lib/disparo-do-time.ts): respondeu um disparo que é conversa de pessoa (o "análise
  // grátis" do Rick)? A IA não entra: pausa no lead, tarefa pra quem disparou e aviso. Nenhuma IA roda pra esta mensagem.
  const doTime = leadId && msgIns?.id ? await disparoDoTime(ORG_CND, tel).catch(() => null) : null
  if (leadId && doTime) await timeAssumeDoDisparo(ORG_CND, leadId, doTime, texto)
  if (leadId && msgIns?.id && !iaDesligada && plantao === 'desligado' && !doTime) {
    const { data: lq } = await supabase.from('leads').select('atendido_por, handoff_em, codigo_turma').eq('id', leadId).maybeSingle()
    if (lq && lq.atendido_por === 'ia' && !lq.handoff_em && ehDeuVenda(lq.codigo_turma)) {
      after(async () => { try { await atenderDeuVenda(ORG_CND, conv.id, msgIns.id) } catch { /* melhor esforço */ } })
      return
    }
  }
  if (leadId) {
    // MODELO: IA faz os follow-ups; o TIME atende quem responde. Lead RESPONDEU → as tarefas de CADÊNCIA da IA
    // não fazem mais sentido (ex.: "Seguir no WhatsApp / D2 se não respondeu"). Cancela SEMPRE (qualquer dono),
    // pra não poluir a fila de Tarefas do time — antes só cancelava se o lead fosse da IA e só o tipo seguir_followup.
    const CADENCIA = ['seguir_followup', 'triagem_mensagem', 'lote_virando', 'pos_virada_lote', 'msg_horario', 'apresentacao_completa', 'bolsa_1', 'bolsa_2', 'seguir_whatsapp', 'followup']
    await supabase.from('tarefas_lead').update({ cancelada: true, cancelada_em: new Date().toISOString() }).eq('lead_id', leadId).eq('concluida', false).eq('cancelada', false).in('tipo', CADENCIA)
    // se estava com a IA, devolve pro time (inbox)
    const { data: flip } = await supabase.from('leads').update({ atendido_por: 'humano', atualizado_em: new Date().toISOString() }).eq('id', leadId).eq('atendido_por', 'ia').select('id')
    if (flip && flip.length) {
      await supabase.from('lead_andamentos').insert({ lead_id: leadId, tipo: 'reconciliacao', observacao: '🤖 Cliente respondeu → saiu da Esteira IA; atendimento com o time na caixa de entrada.' })
    }
    try { await classificarTemperatura(leadId, conv.id) } catch { /* não quebra */ }
    // IA DO FIM DE SEMANA (sexta 17h → segunda 5h): tenta marcar a ligação de segunda.
    // Hoje em modo SOMBRA — só registra o que faria (lib/ia-fds.ts, tela /dashboard/ia-fds).
    if (doTime) { /* conversa do time: nenhuma IA */ }
    else if (msgIns?.id && plantao !== 'desligado') after(async () => { try { await atenderPlantao(ORG_CND, conv.id, msgIns.id) } catch { /* melhor esforço */ } })
    else if (msgIns?.id && naJanela()) after(async () => { try { await processarFds(conv.id, msgIns.id) } catch { /* melhor esforço */ } })
  }
}

// LANÇAMENTO DA MAIA (15/11/2026): a pessoa está na lista do lançamento? Guarda a mensagem na conversa da Maia e diz se a
// Maia trata. Com a chave desligada (MAIA_LANCAMENTO_LIGADO diferente de 1) não consulta nada: o CRM segue como sempre.
async function lancamentoEntrada(tel: string, m: any, nome: string | null, tipo: string, texto: string | null) {
  if (process.env.MAIA_LANCAMENTO_LIGADO !== '1') return null
  try {
    const { entrada } = await import('@/lib/maia/lancamento/conversa')
    const { contatoDoTelefone, demoLigado } = await import('@/lib/maia/lancamento/base')
    const antes = await contatoDoTelefone(tel)
    // 30/11: fora da lista, só entra quem mandou a frase do LINK DE DEMONSTRAÇÃO (com MAIA_DEMO_LINK=1); a entrada() cria o contato
    if (!antes) {
      const { ehLinkDemo } = await import('@/lib/maia/lancamento/interpreta')
      if (!demoLigado() || !ehLinkDemo(texto)) return null
    }
    const emTeste = antes?.estado?.modo === 'teste' && Date.parse(antes?.estado?.teste_ate || 0) > Date.now()
    const midia = m.image || m.video || m.audio || m.voice || null   // o áudio também: a Maia transcreve (16/11)
    const r = await entrada({ telefone: tel, nome, tipo: m.type === 'button' ? 'botao' : tipo, texto, midia_id: midia?.id || null, mime: midia?.mime_type || null, wamid: m.id || null })
    return { ...r, emTeste }
  } catch (e: any) {
    await supabase.from('webhook_logs').insert({ org_id: ORG_CND, origem: 'maia-lancamento', evento: 'erro', status: 'erro', payload: { erro: String(e?.message || e).slice(0, 300) } }).then(() => null, () => null)
    return null
  }
}

// Verificação do webhook (a Meta chama via GET ao configurar)
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams
  const mode = sp.get('hub.mode')
  const token = sp.get('hub.verify_token')
  const challenge = sp.get('hub.challenge')
  if (mode === 'subscribe' && token === VERIFY_TOKEN) {
    return new NextResponse(challenge || '', { status: 200 })
  }
  return new NextResponse('forbidden', { status: 403 })
}

const MAP: Record<string, string> = { sent: 'enviado', delivered: 'entregue', read: 'lido', failed: 'falha' }

// ASSINATURA DA META (o "carimbo"; o mesmo da Dani e do núcleo, 08/10). Sem conferir, qualquer um que
// soubesse este endereço mandava um aviso falso e o sistema tratava como mensagem de lead (conversa
// inventada, a IA respondendo, "sair" em nome de outra pessoa). A Meta assina o corpo de cada aviso com
// o segredo do app (HMAC-SHA256) no cabeçalho `X-Hub-Signature-256`; a conta é sobre o corpo CRU.
// Observação por padrão (anota em webhook_logs, origem 'wa-assinatura', sem recusar nada); bloqueia só
// com `WA_OFICIAL_EXIGIR_ASSINATURA=true`. Sem `META_APP_SECRET` (na Vercel do Guto) segue como antes.
const APP_SECRET = process.env.META_APP_SECRET || ''
const EXIGIR_ASSINATURA = process.env.WA_OFICIAL_EXIGIR_ASSINATURA === 'true'
type Assinatura = 'ok' | 'nao_confere' | 'sem_cabecalho' | 'sem_segredo'
function conferirAssinatura(corpo: string, cabecalho: string | null): Assinatura {
  if (!APP_SECRET) return 'sem_segredo'
  if (!cabecalho) return 'sem_cabecalho'
  const esperado = Buffer.from('sha256=' + createHmac('sha256', APP_SECRET).update(corpo, 'utf8').digest('hex'))
  const recebido = Buffer.from(cabecalho.trim())
  if (recebido.length !== esperado.length) return 'nao_confere'  // timingSafeEqual exige o mesmo tamanho
  return timingSafeEqual(recebido, esperado) ? 'ok' : 'nao_confere'
}

export async function POST(req: NextRequest) {
  let corpo = ''
  try { corpo = await req.text() } catch { return NextResponse.json({ ok: true, ignorado: 'corpo invalido' }) }
  const assinatura = conferirAssinatura(corpo, req.headers.get('x-hub-signature-256'))
  const recusar = EXIGIR_ASSINATURA && assinatura !== 'ok' && assinatura !== 'sem_segredo'
  if (assinatura !== 'sem_segredo' && (recusar || !EXIGIR_ASSINATURA)) {
    await supabase.from('webhook_logs').insert({
      org_id: ORG_CND, origem: 'wa-assinatura', evento: assinatura,
      status: assinatura === 'ok' ? 'processado' : recusar ? 'ignorado' : 'erro',
      payload: { modo: EXIGIR_ASSINATURA ? 'bloqueio' : 'observacao', tamanho: corpo.length },
    }).then(() => null, () => null)
  }
  if (recusar) return NextResponse.json({ ok: false, error: 'assinatura invalida' }, { status: 401 })
  try {
    const body = JSON.parse(corpo)
    const entries = body.entry || []
    for (const e of entries) {
      for (const ch of (e.changes || [])) {
        // respostas recebidas: guarda na caixa "WhatsApp Disparos" + funil (respondeu/opt-out)
        for (const m of (ch.value?.messages || [])) {
          if (!m.from) continue
          // GENTE DO TIME NÃO É LEAD. Mensagem vinda do WhatsApp de alguém de usuarios_perfil vai
          // pro assistente pessoal e NÃO passa por registrarRecebida: não cria lead, não cria
          // conversa, não aparece na caixa de entrada. Responde no after() porque a Meta quer o
          // 200 rápido e a IA leva segundos.
          // LANÇAMENTO DA MAIA: quem do time está na lista do lançamento (o teste interno) passa pela Maia como cliente
          // 30/11: quem do time manda a frase do link de demonstração (MAIA_DEMO_LINK=1) também passa pela Maia, pra testar o link
          const naListaMaia = process.env.MAIA_LANCAMENTO_LIGADO === '1'
            ? await import('@/lib/maia/lancamento/base').then(async b => (await b.contatoDoTelefone(m.from))
              || (b.demoLigado() && m.type === 'text' && (await import('@/lib/maia/lancamento/interpreta')).ehLinkDemo(m.text?.body) ? { demo: true } : null)).catch(() => null)
            : null
          const doTime = naListaMaia ? null : await usuarioDoNumero(m.from).catch(() => null)
          // "#lead" no começo: quem é do time TESTA COMO CLIENTE — a mensagem vai pra caixa do time
          // (sem o "#lead"), abre a janela de 24h pro atendente e segue o caminho de um lead. Sem isto
          // o Nando e o Guto nunca conseguiam responder como cliente: tudo ia pro assistente (28/09/2026).
          const comoLead = !!doTime && m.type === 'text' && /^\s*#lead\b/i.test(m.text?.body || '')
          if (doTime && !comoLead) {
            const origin = req.nextUrl.origin
            after(async () => { try { await responderAssistente(doTime, m, origin) } catch { /* melhor esforço */ } })
            continue
          }
          const msg = comoLead ? { ...m, text: { ...m.text, body: (m.text?.body || '').replace(/^\s*#lead\b[\s:,.-]*/i, '') || '(teste)' } } : m
          await registrarRecebida(msg, ch.value)
        }
        const statuses = ch.value?.statuses || []
        for (const st of statuses) {
          const wamid = st.id
          const novo = MAP[st.status] || st.status
          const erro = (st.errors && st.errors[0]) ? `${st.errors[0].code || ''} ${st.errors[0].title || st.errors[0].message || ''}`.trim() : null
          if (!wamid) continue
          const patch: any = { status: novo, atualizado_em: new Date().toISOString() }
          if (erro) patch.erro = erro
          await supabase.from('wa_disparo_envios').update(patch).eq('wamid', wamid)
          // TAMBÉM atualiza a mensagem de ATENDIMENTO (card): assim entregue/lido/FALHOU fica visível,
          // e o time enxerga quando uma mensagem NÃO foi entregue (ex.: fora da janela de 24h).
          await supabase.from('wa_mensagens').update({ status: novo }).eq('zapi_id', wamid)
          // O MOTIVO DA FALHA (04/11/2026: o bom dia das 7h50 e o resumo das 8h45 do agente pararam de chegar,
          // a Meta aceitava o envio e falhava na entrega, e o código do erro era jogado fora). Toda falha fica
          // em Webhook Logs (origem 'wa-falha'), com o código da Meta e se o destino é alguém do time.
          if (novo === 'falha') {
            const destino = String(st.recipient_id || '')
            const { data: doTime } = destino ? await supabase.from('usuarios_perfil').select('nome').ilike('whatsapp', `%${destino.slice(-8)}`).limit(1) : { data: null as any }
            await supabase.from('webhook_logs').insert({
              org_id: ORG_CND, origem: 'wa-falha', evento: doTime?.length ? 'time' : 'lead', status: 'erro',
              payload: { wamid, erro, codigo: st.errors?.[0]?.code || null, detalhe: st.errors?.[0]?.error_data?.details || null, destino: destino.slice(-4), time: doTime?.[0]?.nome || null },
            }).then(() => null, () => null)
          }
        }
      }
    }
    return NextResponse.json({ ok: true })
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: (e && e.message) || 'erro' }, { status: 200 })
  }
}
