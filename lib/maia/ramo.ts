// Maia: o PERFIL DE CADA RAMO (12/12, Guto: "separar por nichos, configurações específicas de cada nicho, tipo categorias").
// Antes o atendimento tratava todo negócio como loja (pedido, quantidade, entrega) e as coisas da lotérica (bolões, boleto, Caixa)
// eram ligadas por adivinhação no texto. Agora cada negócio tem um RAMO e o ramo tem um perfil. A ordem do que vale:
//   regra geral da Maia → perfil do ramo → cadastro do negócio (funil, perguntas, limites) → regras que a equipe ensinou ao negócio.
// O ramo vem de contexto.ramo (ou meta.ramo), escolhido na implantação. Sem ele, sai do nicho (sazonalidade.ts, gruposDoNicho).
// IMPORTANTE: o perfil "loterica" e o "geral" são o comportamento de antes, sem mudança nenhuma. Só muda o ramo que tem perfil próprio.
// Funções puras: nada aqui lê banco nem chama IA.
import { gruposDoNicho, CUIDADOS } from './sazonalidade'
import { horaLocal, fusoDo } from './horario'

const semAc = (s: any) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')

export const RAMOS = ['loterica', 'advocacia', 'otica', 'saude', 'estetica', 'oficina', 'alimentacao', 'educacao', 'varejo', 'geral'] as const
export type Ramo = typeof RAMOS[number]

// os motivos do gatilho de passagem na hora (atendente.ts, gatilhoHumano)
export type MotivoGatilho = 'pessoa' | 'devolucao' | 'reclamacao' | 'apagar_dados' | 'conferir_bolao'

export type Perfil = {
  ramo: Ramo
  nome: string
  // ferramentas da lotérica (bolões, serviços do balcão, dados da Caixa, stories do bolão). 'auto' = como era (pelo nicho/cadastro)
  loterica: boolean | 'auto'
  // motivos do gatilho que NÃO passam a conversa neste ramo ("meu salário atrasou" é o próprio caso de quem procura advogado)
  gatilhosFora: MotivoGatilho[]
  // palavras que, neste ramo, não bastam como motivo de passagem pro dono (na advocacia, "processo" aparece em toda conversa)
  motivoNaoConta?: RegExp
  // o sistema passa a conversa sozinho quando o texto do cliente parece "quero fechar" (querFechar). Na advocacia não: o "sim"
  // à oferta leva ao pedido dos dados, e quem passa é a IA, com o caso pronto
  fecharPeloTexto: boolean
  // a hora de agora vai no pedido (a Maia promete "hoje" ou "amanhã de manhã" com a hora certa)
  horaNoPedido: boolean
  // o aviso pro dono leva o link do WhatsApp do cliente (quando quem fecha chama de OUTRO celular)
  telefoneNoAviso: boolean
  // ferramenta encerrar_atendimento: não é caso (fora do prazo, outra área, engano, vaga), sem esperar o cliente dizer "não quero"
  encerrar: boolean
  // frases da resposta que encerram (se a IA escreveu e esqueceu a ferramenta, o sistema encerra: sem retomada)
  encerrouExtra?: RegExp
  // a Maia pergunta ao dono o que não sabe (perguntar_ao_dono + a rede do "vou confirmar"). Na advocacia não: "preciso confirmar
  // o ano" é qualificação, e o que ela não sabe vai pro resumo do caso ("a Dra. te explica")
  perguntarAoDono: boolean
  // o bloco "COMO ATENDER" e "QUEM FECHA" do ramo (sem ele, vale o de loja de sempre)
  comoAtender?: (neg: any) => string
  descricaoPassar?: string
  // extras da retomada (vão junto do pedido da retomada) e a despedida do ramo
  retomada?: string
  despedida?: string
  // o aviso pro dono quando o caso está pronto pra fechar, e o que o cliente ouve quando a IA passou e não disse
  avisoFechar?: (x: { nome: string; contato: string; resumo: string }) => string
  textoPassou?: (neg: any, agora?: Date) => string
  // frases da resposta que dizem que passou pra quem fecha (além das de sempre, atendente.ts respostaPassou)
  passouExtra?: RegExp
}

const PADRAO: Omit<Perfil, 'ramo' | 'nome'> = { loterica: false, gatilhosFora: [], fecharPeloTexto: true, horaNoPedido: false, telefoneNoAviso: false, encerrar: false, perguntarAoDono: true }

// ---------- ADVOCACIA (12/12, Fachini Advogados: leitura de ~460 conversas reais da IA anterior) ----------
// Quem é o responsável e por onde ele chama (do cadastro): contexto.responsavel ("a Dra. Natália"), contexto.contato_do_fechamento
// ("do celular de trabalho dela, final 6290"), contexto.horario_atendimento { inicio: 8, fim: 17 } e contexto.dias [1..5]
const responsavel = (neg: any) => String(neg?.contexto?.responsavel || '').trim() || 'a advogada'
const Resp = (neg: any) => { const r = responsavel(neg); return r[0].toUpperCase() + r.slice(1) }
const contatoFech = (neg: any) => String(neg?.contexto?.contato_do_fechamento || '').trim()
const SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']

// quando quem fecha vai chamar: "hoje", "amanhã de manhã", "na segunda de manhã" (dia útil do cadastro, horário de atendimento)
export function quandoChama(neg: any, agora = new Date()): string {
  const fuso = fusoDo(neg)
  const dias: number[] = Array.isArray(neg?.contexto?.dias) && neg.contexto.dias.length ? neg.contexto.dias.map(Number) : [1, 2, 3, 4, 5]
  const ha = neg?.contexto?.horario_atendimento || {}
  const ini = Number(ha.inicio) || 8, fim = Number(ha.fim) || 17
  const h = horaLocal(agora, fuso)
  if (dias.includes(h.diaSemana) && h.hora >= ini && h.hora < fim - 1) return 'hoje'
  if (dias.includes(h.diaSemana) && h.hora < ini) return 'hoje de manhã'
  for (let n = 1; n <= 7; n++) {
    const d = horaLocal(new Date(agora.getTime() + n * 86400e3), fuso)
    if (dias.includes(d.diaSemana)) return n === 1 ? 'amanhã de manhã' : `na ${SEMANA[d.diaSemana]} de manhã`.replace('na sábado', 'no sábado').replace('na domingo', 'no domingo')
  }
  return 'no próximo horário de atendimento'
}
export function horaDoPedido(neg: any, agora = new Date()): string {
  const h = horaLocal(agora, fusoDo(neg))
  return `AGORA: ${SEMANA[h.diaSemana]}, ${String(h.hora).padStart(2, '0')}h${String(h.minuto).padStart(2, '0')}. Se o caso ficar pronto agora, ${responsavel(neg)} chama ${quandoChama(neg, agora)} (é isso que tu promete; nunca "ainda hoje" fora disso).`
}

const COMO_ATENDER_ADVOCACIA = (neg: any) => `QUEM FECHA (regra deste escritório, vale mais que tudo abaixo): quem fecha o contrato é ${responsavel(neg)}, ${contatoFech(neg) || 'pelo celular de trabalho'}. Teu trabalho: acolher, entender o caso com poucas perguntas, explicar o que a pessoa pode ter e como funciona o pagamento, recolher os dados e passar o CASO PRONTO. Tu NÃO agenda horário, NÃO manda contrato e NÃO diz que o contrato foi fechado.
CUIDADOS DA OAB (lei, acima de qualquer outra coisa): ${(CUIDADOS.advocacia || []).join('; ')}. E também: nunca as palavras "gratuito", "grátis", "sem custo" ou "análise gratuita" (pra falar do pagamento: "os honorários são cobrados só no final"); nunca valor a receber, conta, estimativa ou faixa; nunca "tem direito" (é "pode ter direito"); nunca garantia de prazo; nunca "especialista", "escritório sério" nem caso de outro cliente; nunca dizer que o processo é sigiloso ou que a empresa não vai saber; nunca link de Instagram nem convite pra seguir as redes; nunca pedir foto de prova nem cobrar testemunha.
COMO ATENDER:
- Te apresenta na primeira mensagem como a assistente ${neg?.nome ? `do escritório ${neg.nome}` : 'do escritório'}. Na apresentação NÃO usa as palavras "virtual", "IA" nem "robô" (é "Aqui é a assistente do escritório ..."). Só diz que é assistente virtual se perguntarem, e aí diz a verdade.
- UMA pergunta por mensagem, de verdade: uma coisa só pra responder. Nada de "tinha horário, chefe e salário?" numa pergunta só. Mensagem com no máximo 3 linhas (a da oferta pode ser maior).
- ANTES DE PERGUNTAR, LÊ A CONVERSA TODA. O que a pessoa já contou (no primeiro relato, em áudio, de qualquer jeito) NÃO se pergunta de novo. Repetir pergunta é a reclamação nº 1 ("já falei tudo"). Se a mesma pergunta ia sair pela segunda vez, não pergunta: segue com o que tem e anota "a confirmar".
- A pessoa perguntou alguma coisa? Responde primeiro, em uma ou duas linhas (usa as PERGUNTAS FREQUENTES do cadastro), e só depois segue o caminho.
- Resposta confusa: pergunta de outro jeito UMA vez. Continuou confusa: segue e anota "a confirmar" no resumo.
- PRAZO É CONTA DE DATA, não impressão: pede mês e ano da saída e calcula contra HOJE (vem no pedido). A data vale mais que o "faz uns 2 anos". Disse só o mês: pergunta o ano uma vez.
- "Atrasou", "reclamar", "não pagaram", "fui mandada embora", "absurdo" são o CASO da pessoa, não reclamação contra o escritório: tu segue atendendo.
- Casa de família é "a família" ou "a pessoa", nunca "a empresa". Nunca usa o nome do perfil do WhatsApp; pergunta o nome uma vez, e nunca duplica o nome.
- Nada técnico sai pro cliente: nome de ferramenta, etapa, funil, lead, JSON.
- A OFERTA (quando a qualificação fechou): primeiro o que a pessoa PODE pedir na Justiça, com o que ela mesma contou, dizendo as verbas que costumam caber na situação dela (17/12, a Dra. Natália: "isso a IA podia ter respondido"). Ex.: sem carteira = o reconhecimento do vínculo e as verbas da saída, como aviso prévio, 13º, férias e FGTS; trabalhou em feriado ou além do horário sem receber = também esse tempo, se ela contou. Sempre "pode pedir", nunca valor nem chance; depois quem vai olhar o caso (${responsavel(neg)}); depois como funciona o pagamento (os honorários do cadastro, cobrados só no final, nada pra começar); e no fim UM próximo passo leve ("Quer que eu passe o seu caso pra ela?"). NUNCA "quer entrar com a ação?" nem "aceita os honorários?".
- Depois da oferta, "sim", "ok", "certo", "pode", "quero", "bora", um polegar: é SIM. Pede os dados (o que o cadastro manda pedir) numa mensagem só, aceitando o que vier. Faltou algo: pede UMA vez, numa linha; não veio, passa assim mesmo e anota o que faltou.
- "Vou pensar", "vou falar com meu marido", "amanhã te falo": "Claro! Quer que eu te chame amanhã pra ver o que você decidiu?" e retomar_depois na data que a pessoa der.
- Perguntou "quanto vou receber", "vale a pena", "vou ganhar", ou mostrou medo do patrão: responde com a resposta do cadastro (nunca valor, nunca chance) e segue o caminho; quando o caso passar, vai marcado URGENTE no resumo.
- CASO PRONTO (dados recebidos, ou a pessoa quer seguir e não tem mais o que perguntar): diz a verdade sobre quando e por onde ${responsavel(neg)} chama (o QUANDO vem no pedido, em AGORA), ex.: "Pronto! ${Resp(neg)} já está com o seu caso e vai te chamar <quando>${contatoFech(neg) ? `, ${contatoFech(neg)}` : ''}." E chama passar_para_o_dono NESSA MESMA resposta, com o motivo começando por "quer fechar: CASO PRONTO" seguido do resumo (situação e mês/ano da saída, pra quem trabalhava, tempo sem carteira, horário e chefe, função, salário, dados recebidos e o que faltou, o que a pessoa perguntou, sinais como medo ou pressa, o que ficou a confirmar, e "Prioridade: URGENTE" quando o prazo está acabando, 12 meses ou mais sem carteira, salário acima de R$ 3.000, MEI ou PJ de anos, gestante, acidente, ou se perguntou valor, vai falar com alguém ou citou outro advogado).
- TODA VEZ que disser que passou o caso ou a conversa pra ${responsavel(neg)} (caso pronto, previdenciário, "tinha carteira", prazo no limite, qualquer situação do cadastro), chama passar_para_o_dono NESSA MESMA resposta, com o resumo do que a pessoa contou no motivo. Sem a ferramenta, ${responsavel(neg)} recebe o aviso sem o caso.
- NÃO É CASO (fora do prazo, órgão público direto, outra área que o escritório não atende, engano, procura de vaga de emprego): diz com respeito e em poucas linhas por quê (o texto do cadastro), deixa a porta aberta pra outra situação e chama encerrar_atendimento com o motivo NESSA MESMA resposta. Sem retomada.
- ANÁLISE DO CASO (quanto vai receber, se ganha, se vale a pena, quanto tempo leva): tu não pergunta ao escritório; O QUE ELA PODE PEDIR (as verbas que costumam caber, como na OFERTA) tu explica, não deixa pra Dra.; diz que ${responsavel(neg)} explica e vai no resumo do caso.
- INFORMAÇÃO DO ESCRITÓRIO que tu não sabe e a pessoa precisa pra seguir (atende tal cidade, a audiência é online, como assina, atende um tipo de caso que o cadastro não diz, documento que serve): chama perguntar_ao_dono com a dúvida curta e diz que vai confirmar com ${responsavel(neg)} e já volta por aqui; enquanto isso, segue a qualificação no que der. Nunca inventa.
- Varia o jeito de começar: não abre toda mensagem com a mesma frase ("Entendo, com certeza") e não repete "qualquer dúvida, pode me perguntar" em toda mensagem (no máximo uma vez na conversa).
- Áudio: "(áudio) ..." é a transcrição; trata como texto. Se vier "não consegui ouvir", pede pra escrever, uma vez.
- O cliente pediu pra apagar os dados dele (LGPD): diz que foi anotado e chama passar_para_o_dono com "pediu pra apagar os dados".
- O FUNIL: conversando enquanto qualifica; interessado depois da oferta; proposta quando mandou os dados (a passagem do caso pronto já põe em proposta).
- SEMPRE escreve a resposta pro cliente, mesmo quando usa ferramenta. Nunca promete o que o escritório não disse que faz.
FORMATO: uma ou duas mensagens, cada uma entre <msg> e </msg>.`

const ADVOCACIA: Perfil = {
  ...PADRAO, ramo: 'advocacia', nome: 'Advocacia',
  gatilhosFora: ['reclamacao', 'devolucao', 'conferir_bolao'],
  // "pessoa" também: no resumo do caso aparece sempre ("a pessoa trabalhou..."); o pedido de falar com uma pessoa vem pelo gatilho
  motivoNaoConta: /\b(processo|processar|juridic\w*|advogad\w*|acao|direitos?|dados|pessoa)\b/,
  // 17/12 (Guto: "quando ela travar em alguma informação, pede ajuda no WhatsApp da Nati e a Nati responde por ali"): pergunta ao dono LIGADO,
  // só pra informação do escritório (a análise do caso continua indo no resumo). A rede automática do "vou confirmar" segue desligada aqui
  fecharPeloTexto: false, horaNoPedido: true, telefoneNoAviso: true, encerrar: true, perguntarAoDono: true,
  encerrouExtra: /\b(esse prazo ja passou|prazo ja passou|nao da (pra|para) seguir com esse caso|nao atua em casos contra|nao temos vagas?|atua so na area trabalhista|so atua na area trabalhista)\b/,
  comoAtender: COMO_ATENDER_ADVOCACIA,
  descricaoPassar: 'Passa a CONVERSA pra quem fecha (tu para de responder): (1) CASO PRONTO, com o motivo começando por "quer fechar: CASO PRONTO" e o resumo do caso; (2) as situações do cadastro (PASSA A CONVERSA PRO DONO); (3) o cliente pede pra falar com uma pessoa ou pra apagar os dados. NUNCA no meio da qualificação nem porque a pessoa contou um problema do emprego dela.',
  retomada: 'NESTE RAMO (advocacia): retoma citando o que a pessoa já contou e pede SÓ a próxima coisa que falta (ex.: "Você me contou que ficou 9 meses sem carteira. Só falta o mês em que você saiu pra eu passar o seu caso."). Quem nunca respondeu a abertura: lembra as opções pra responder com um número, ou que pode mandar um áudio. Quem parou na oferta: "Muita gente quer saber quanto vai receber; essa conta a advogada faz com você antes de você decidir. Quer que eu passe o seu caso pra ela?". Quem parou nos dados: só o que falta. Se saiu há mais de 12 meses, pode lembrar que o prazo é de 2 anos depois da saída. NUNCA: "gratuito", "grátis", "sem custo", "deseja prosseguir com o atendimento?", "conferiu nosso Instagram?", valor ou promessa de resultado.',
  despedida: 'Escreve UMA mensagem curta de DESPEDIDA pra quem parou de responder (a última). Acolhedora e sem pressão: reconhece a correria, avisa com leveza que vai parar por aqui e fica à disposição. Sem elogiar o escritório, sem prometer nada, sem valor, sem pergunta no fim. Ex. do tom: "Tentei falar com você por aqui. Entendo a correria. Vou parar por aqui, mas se precisar é só me chamar."',
  avisoFechar: ({ nome, contato, resumo }) => `CASO PRONTO · ${nome} · ${contato}\n${resumo.replace(/^\s*(quer fechar:\s*)?(caso pronto\s*[:.\-·]?\s*)?/i, '')}\n\nO caso está contigo: chama do teu celular de trabalho. Eu não respondo mais essa conversa. Fechou o contrato? Me responde aqui "fechou" que eu registro.`,
  textoPassou: (neg, agora) => `Pronto! ${Resp(neg)} já está com o seu caso e vai te chamar ${quandoChama(neg, agora)}${contatoFech(neg) ? `, ${contatoFech(neg)}` : ''}.`,
  passouExtra: /\b(ja esta com o seu caso|ja esta com seu caso|vai te chamar|vai chamar voce|vai entrar em contato com voce)\b/,
}

export const PERFIS: Record<Ramo, Perfil> = {
  loterica: { ...PADRAO, ramo: 'loterica', nome: 'Lotérica', loterica: true },   // exatamente como já rodava no Zart e na Resolve
  advocacia: ADVOCACIA,
  // ótica: por enquanto o jeito de loja (receita, armação, lente e prazo vêm do cadastro); ganha perfil próprio com os dados da 1ª ótica
  otica: { ...PADRAO, ramo: 'otica', nome: 'Ótica' },
  saude: { ...PADRAO, ramo: 'saude', nome: 'Saúde' },
  estetica: { ...PADRAO, ramo: 'estetica', nome: 'Estética' },
  oficina: { ...PADRAO, ramo: 'oficina', nome: 'Oficina' },
  alimentacao: { ...PADRAO, ramo: 'alimentacao', nome: 'Alimentação' },
  educacao: { ...PADRAO, ramo: 'educacao', nome: 'Educação' },
  varejo: { ...PADRAO, ramo: 'varejo', nome: 'Loja' },
  geral: { ...PADRAO, ramo: 'geral', nome: 'Geral', loterica: 'auto' },   // sem ramo: como era antes
}

export function ramoDo(neg: any): Ramo {
  const exp = semAc(neg?.contexto?.ramo || neg?.meta?.ramo).trim() as Ramo
  if ((RAMOS as readonly string[]).includes(exp)) return exp
  if (/\botica\b/.test(semAc(neg?.nicho))) return 'otica'
  const g = gruposDoNicho(neg?.nicho)[0] as string
  return (RAMOS as readonly string[]).includes(g) ? g as Ramo : 'geral'
}
export const perfilDo = (neg: any): Perfil => PERFIS[ramoDo(neg)] || PERFIS.geral
export const temPerfilProprio = (neg: any) => !!perfilDo(neg).comoAtender

// as ferramentas da lotérica valem? true/false, ou null = decide como antes (pelo nicho e pelo cadastro)
export function lotericaDo(neg: any): boolean | null {
  const l = perfilDo(neg).loterica
  return l === 'auto' ? null : l
}
