// Maia: monta (e REGERA) a VITRINE "Mansinho Banho & Tosa" (03/12) — o negócio de demonstração que o Rick usa pra apresentar
// a Maia (ver lib/maia/vitrine.ts). Rode de novo antes de cada apresentação: as datas são relativas a HOJE.
//
//   cd C:\maia-operacao
//   npx tsx --env-file=C:/carreiranodigital/.env.local scripts/maia-vitrine-mansinho.mts            (dono = o que já está, ou o Rick)
//   npx tsx --env-file=C:/carreiranodigital/.env.local scripts/maia-vitrine-mansinho.mts --dono=5551981260498
//   ... --teste         (dono = 5500000000001, o número simulado do teste local: pra testar sem mandar nada pro celular do Rick)
//   ... --sem-ia        (relatório do mês com as conclusões montadas, sem chamar a IA)
//   ... --sem-cards     (não pede à oficina a imagem das últimas análises)
//
// O que faz: apaga TUDO que é do Mansinho (só dele: contatos, conversas, mensagens, peças, campanhas, números, eventos) e monta de
// novo ~60 dias até hoje: fotos e peças reais (pasta DEMO DEU VENDA), campanhas e gasto por anúncio, contatos com conversa
// (agendamentos, preço, objeções, retomadas), vendas, posts, avisos, resumos da semana, análises de 2 em 2 dias e os relatórios
// do mês (outubro e novembro, pelo fluxo normal: geraRelatorioMes). Nada sai pra fora: MAIA_SEM_AVISO=1 e nenhuma função de envio
// é chamada (o que "foi pro dono" é gravado direto como enviado).
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'

process.env.MAIA_SEM_AVISO = '1'   // nada vai pro celular da equipe enquanto monta
const { maiaDb: db } = await import('../lib/maia/db')
const C = await import('../lib/maia/relatorios-conta')
const R = await import('../lib/maia/relatorios')
const RS = await import('../lib/maia/resumo-semana')

const arg = (k: string) => { const a = process.argv.find(x => x === '--' + k || x.startsWith('--' + k + '=')); return a ? (a.includes('=') ? a.split('=').slice(1).join('=') : true) : null }
if (db.modo() !== 'supabase') throw new Error('rode com o banco de verdade (MAIA_SUPABASE_URL): o modo local não serve pra vitrine')

const PASTA = 'C:/Users/carre/Desktop/Clientes/Escola/DEMO DEU VENDA'
const CHAVE = 'mansinho'
const RICK = '5551981260498'
const TESTE = '5500000000001'   // o mesmo da conversa simulada do teste local (canal.ts, MAIA_TESTE_LOCAL)

// ───────────── tempo (tudo no dia do Brasil; o servidor é UTC)
const DIA = 86400e3, H = 3600e3, MIN = 60e3
const AGORA = Date.now()
const HOJE = new Date(AGORA - 3 * H).toISOString().slice(0, 10)
const dia = (offset: number) => new Date(Date.parse(HOJE + 'T12:00:00Z') - offset * DIA).toISOString().slice(0, 10)
const pad = (n: number) => String(n).padStart(2, '0')
const em = (d: string, h: number, m = 0) => Date.parse(`${d}T${pad(Math.floor(h))}:${pad(Math.floor(m))}:00-03:00`)
const iso = (ms: number) => new Date(ms).toISOString()
const diaDe = (ms: number) => new Date(ms - 3 * H).toISOString().slice(0, 10)
const dow = (d: string) => new Date(d + 'T12:00:00Z').getUTCDay()
const abre = (d: string) => dow(d) >= 2 && dow(d) <= 6   // terça a sábado
const SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']
const DIAS = 60
const INICIO = dia(DIAS - 1)

// ───────────── sorte com semente (a demonstração sai igual toda vez, só muda a data)
let semente = 20261203
const rnd = () => { semente |= 0; semente = (semente + 0x6d2b79f5) | 0; let t = Math.imul(semente ^ (semente >>> 15), 1 | semente); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
const um = <T,>(l: T[]) => l[Math.floor(rnd() * l.length)]
const entre = (a: number, b: number) => a + rnd() * (b - a)
const sorteia = <K extends string>(p: Record<K, number>): K => { let x = rnd() * Object.values<number>(p).reduce((s, v) => s + v, 0); for (const [k, v] of Object.entries<number>(p)) { x -= v; if (x <= 0) return k as K } return Object.keys(p)[0] as K }

// ───────────── 1) o negócio
const todos = await db.lista('negocios')
let neg: any = todos.find(n => n.contexto?.demo?.vitrine === CHAVE)
const donoArg = arg('teste') ? TESTE : typeof arg('dono') === 'string' ? String(arg('dono')).replace(/\D/g, '') : null
const dono = donoArg || neg?.dono_whatsapp || RICK
// o número do dono não pode ser de outro negócio (dono ou equipe): a Maia reconhece o dono pelo telefone
const fim8 = (x: string) => String(x || '').replace(/\D/g, '').slice(-8)
const conflito = todos.find(n => n.id !== neg?.id && n.status !== 'cancelado' && (fim8(n.dono_whatsapp) === fim8(dono) || (n.equipe_whatsapp || []).some((x: string) => fim8(x) === fim8(dono)) || fim8(n.meta?.operacao?.whatsapp) === fim8(dono)))
if (conflito) throw new Error(`o número ${dono} já é de outro negócio (${conflito.nome}). Pare e confira antes.`)

const contexto = {
  demo: { vitrine: CHAVE, obs: 'negócio de demonstração: tudo simulado' },
  servicos: 'Banho com hora marcada (secagem na mão com soprador, unha, ouvido e perfume se o tutor quiser), banho + tosa higiênica, tosa completa (tesoura ou máquina), pacote do mês (4 banhos, um por semana, horário fixo) e leva e traz.',
  precos: 'Banho P (até 10 kg) R$ 60 · M (10 a 25 kg) R$ 75 · G (acima de 25 kg) R$ 95. Tosa higiênica + R$ 15 sobre o banho. Tosa completa P R$ 95 · M R$ 120 · G sob consulta. Pacote do mês (4 banhos) P R$ 200 · M R$ 250 · G R$ 320. Leva e traz R$ 15 ida e volta, até 5 km.',
  horario: 'terça a sábado, das 8h às 18h (domingo e segunda fechado)',
  endereco: 'bairro Moinhos, Lajeado/RS',
  regra_da_casa: 'O cachorro fica no máximo 2 horas (banho) ou 2h30 (tosa completa). Não fazemos "deixa de manhã e busca de tarde". Um bicho por vez na mesa, secagem na mão, sem caixa de secagem. Tutor pode olhar pela porta de vidro. Nunca damos calmante.',
  leva_e_traz: 'Moinhos, Centro, São Cristóvão e Hidráulica (até 5 km). Resto de Lajeado, Estrela e Arroio do Meio: hora marcada vale igual, o tutor traz.',
  publico: 'Tutoras e tutores de cachorro pequeno de apartamento (shih-tzu, lhasa, maltês) e de cachorro idoso ou medroso, que já tiveram experiência ruim em outro pet shop.',
  diferencial: 'No máximo duas horas, foto do bicho pronto com o relógio da parede atrás ("entrou 12h20, saiu 13h50"), um bicho por vez, secagem na mão.',
  capacidade: 'Tati e Jéssica, uma mesa cada: até 14 bichos por dia; hoje ocupa uns 9.',
  o_que_evitar: 'Não falar de saúde (dermatite, sarna, remédio é com o veterinário). Não dizer "seu pet", "patudo", "aumigo". Chamar o bicho pelo nome.',
  tom: 'tu, próximo e afetivo, prático; chama o bicho pelo nome',
  trafego: { metricas_secundarias: [{ nome: 'marcou horário', etapa: 'proposta' }], ciclo_venda_dias: 3 },
  whatsapp_publico: '(51) 9 0000-0000 (demonstração)',
}
const marca = { cores: { primaria: '#19A7A1', secundaria: '#FFC83D', texto: '#2A2019' }, fontes: { titulo: 'Fredoka', texto: 'Nunito' } }
const campos = {
  nome: 'Mansinho Banho & Tosa', nicho: 'banho e tosa (pet shop)', cidade: 'Lajeado', regiao: 'Lajeado e região',
  dono_nome: 'Rick', dono_whatsapp: dono, equipe_whatsapp: [], plano: 'completa', status: 'pausado',
  contexto, marca, meta: { atendimento: { dias: [2, 3, 4, 5, 6], fuso: 'America/Sao_Paulo', tom: { pessoa: 'tu', gaucho: true, estilo: 'leve' } }, vitrine: true }, verba_dia: 36,
  wa_phone_id: null, aprovacao_equipe: true, ativa_sozinha: false,
}

if (neg) {
  console.log('apagando os dados antigos do Mansinho', neg.id)
  for (const tab of ['msgs', 'conversas', 'lead_eventos', 'leads', 'tarefas', 'pecas', 'campanhas', 'metricas_dia', 'midias', 'eventos', 'avisos', 'estrategias']) {
    try { await db.apaga(tab, { negocio_id: neg.id }) } catch (e: any) { if (!/404|does not exist|42P01|PGRST205/.test(String(e?.message))) console.log('  (não apagou ' + tab + ': ' + String(e?.message).slice(0, 120) + ')') }
  }
  ;[neg] = await db.atualiza('negocios', { id: neg.id }, campos)
} else {
  neg = await db.insere('negocios', campos)
  console.log('negócio criado', neg.id)
}
const NID = neg.id
await db.atualiza('negocios', { id: NID }, { criado_em: iso(em(INICIO, 9)) })

// ───────────── 2) as fotos, o logo e as peças prontas (arquivos reais do Mansinho)
const sobe = async (local: string, destino: string) => {
  const buf = fs.readFileSync(path.join(PASTA, local))
  const ext = path.extname(local).toLowerCase()
  const mime = ext === '.png' ? 'image/png' : ext === '.mp4' ? 'video/mp4' : 'image/jpeg'
  await db.sobe(`${NID}/${destino}`, buf, mime)
  return { caminho: `${NID}/${destino}`, mime }
}
const logo = await sobe('3-NO-COMPUTADOR/logo/mansinho-horizontal-fundo-claro.png', 'marca/logo.png')   // a oficina põe o logo numa caixa branca
await db.atualiza('negocios', { id: NID }, { marca: { ...marca, logo_path: logo.caminho } })
neg = await db.um('negocios', { id: NID })

const FOTOS: Record<string, string> = {
  'shihtzu-lacinho-relogio.png': 'Shih-tzu pronto, de lacinho, em cima da mesa de banho com o relógio da parede atrás marcando 13h50. Nítida, luz boa, serve pra anúncio.',
  'maos-fotografando-saida.png': 'Mãos da tosadora fotografando com o celular o cachorro pronto na mesa, relógio ao fundo. Nítida, serve pra anúncio.',
  'celular-foto-no-whatsapp.png': 'Celular na mão com a foto do cachorro pronto aberta numa conversa de WhatsApp. Nítida, serve pra anúncio.',
  'mesa-vazia.png': 'Mesa de banho vazia e limpa, sem nenhum bicho esperando. Nítida, serve pra anúncio.',
  'soprador-nas-costas.png': 'Secagem na mão: soprador nas costas de um cachorro pequeno, mão da tosadora junto. Nítida, serve pra anúncio.',
  'secagem-soprador.png': 'Secagem com soprador de perto, cachorro calmo na mesa. Nítida, serve pra anúncio.',
  'mao-no-peito.png': 'Mão da tosadora no peito do cachorro durante a secagem, acalmando. Nítida, serve pra anúncio.',
  'soprador-desligando.png': 'Soprador sendo desligado, cachorro seco e tranquilo. Nítida, serve pra anúncio.',
  'porta-de-vidro.png': 'A porta de vidro vista de fora, com a mesa de banho lá dentro. Nítida, serve pra anúncio.',
  'sofa-depois-do-banho.png': 'Cachorro limpo e arrumado deitado no sofá de casa depois do banho. Nítida, serve pra anúncio.',
  'relogio-de-perto.png': 'Relógio da parede de perto, marcando 13h50. Nítida, serve como detalhe.',
  'maos-na-agenda.png': 'Mãos anotando um horário na agenda de papel. Nítida, serve pra anúncio de hora marcada.',
  'subindo-na-mesa.png': 'Cachorro sendo colocado na mesa de banho com cuidado. Nítida, serve pra anúncio.',
  'filhote-primeiro-banho.png': 'Filhote no primeiro banho, enrolado na toalha. Nítida, serve pra anúncio.',
  'idoso-toalha.png': 'Cachorro idoso enrolado numa toalha depois do banho, olhar calmo. Nítida, serve pra anúncio.',
  'caramelo-no-banho.png': 'Vira-lata caramelo tomando banho, com espuma. Nítida, serve pra anúncio.',
  'escovando-maltes.png': 'Maltês sendo escovado na mesa. Nítida, serve pra anúncio.',
  'leva-e-traz.png': 'Cachorro na caixinha de transporte entrando no carro do leva e traz. Nítida, serve pra anúncio de leva e traz.',
  'fachada.png': 'Fachada do Mansinho, sem carro na frente. Nítida, serve pra anúncio.',
}
const midiaDe: Record<string, string> = {}
let i = 0
for (const [arq, descricao] of Object.entries(FOTOS)) {
  const f = await sobe('3-NO-COMPUTADOR/fotos/' + arq, 'midias/' + arq)
  const m = await db.insere('midias', { negocio_id: NID, tipo: 'foto', path: f.caminho, mime: f.mime, descricao, usos: 0, criado_em: iso(em(INICIO, 10, i++)) })
  midiaDe[arq] = m.id
}
console.log('fotos:', Object.keys(midiaDe).length)

// ───────────── 3) as peças, as campanhas e os anúncios
const peca = async (p: any) => db.insere('pecas', { negocio_id: NID, versao: 1, aprovado_equipe_por: 'equipe', ...p })
const textoAnuncio = 'Se o último banho dele foi faz uma ou duas semanas, o próximo já tá na hora, e ele pode ser aqui no Moinhos, com hora marcada pra deixar e pra buscar.\n\nO banho P, até 10 kg, é R$ 60, o M, de 10 a 25 kg, é R$ 75, e o G, acima de 25 kg, é R$ 95. Em todos vai banho, secagem na mão com soprador, unha cortada, ouvido limpo, e perfume só se tu quiser.\n\nA gente abre de terça a sábado, das 8h às 18h. Se tu mora no Moinhos, no Centro, no São Cristóvão ou na Hidráulica, a gente busca ele e leva de volta por R$ 15.\n\nMe manda o nome dele e o porte que eu te respondo com os horários que eu tenho.'
const t0 = em(INICIO, 11)
const arqP = async (local: string, nome: string) => (await sobe('4-PECAS-PRONTAS/' + local, 'pecas/' + nome)).caminho
const A1 = await peca({ tipo: 'anuncio_imagem', status: 'no_ar', titulo: 'O relógio (feed)', gancho: 'Teu cachorro fica aqui no máximo duas horas', texto: textoAnuncio, cta: 'Marca pelo WhatsApp', midia_ids: [midiaDe['shihtzu-lacinho-relogio.png']], arquivo_path: await arqP('01-anuncio-relogio-feed.jpg', 'a1-relogio-feed.jpg'), criado_em: iso(t0 - 2 * DIA), aprovado_equipe_em: iso(t0 - 2 * DIA + H), enviado_dono_em: iso(t0 - 2 * DIA + H), aprovado_dono_em: iso(t0 - 2 * DIA + 3 * H) })
const A2 = await peca({ tipo: 'anuncio_imagem', status: 'no_ar', titulo: 'O relógio (story)', gancho: 'A foto dele pronto chega no teu WhatsApp', texto: textoAnuncio, cta: 'Marca pelo WhatsApp', midia_ids: [midiaDe['shihtzu-lacinho-relogio.png']], arquivo_path: await arqP('02-anuncio-relogio-story.jpg', 'a2-relogio-story.jpg'), criado_em: iso(t0 - 2 * DIA), aprovado_equipe_em: iso(t0 - 2 * DIA + H), enviado_dono_em: iso(t0 - 2 * DIA + H), aprovado_dono_em: iso(t0 - 2 * DIA + 3 * H) })
const A3 = await peca({ tipo: 'anuncio_imagem', status: 'aprovada', titulo: 'A porta de vidro', gancho: 'Tu vê a mesa dele pela porta de vidro', texto: textoAnuncio, cta: 'Marca pelo WhatsApp', midia_ids: [midiaDe['porta-de-vidro.png']], arquivo_path: await arqP('03-anuncio-porta-de-vidro.jpg', 'a3-porta-de-vidro.jpg'), criado_em: iso(t0 - 2 * DIA), aprovado_equipe_em: iso(t0 - 2 * DIA + H), enviado_dono_em: iso(t0 - 2 * DIA + H), aprovado_dono_em: iso(t0 - 2 * DIA + 3 * H) })
const VIDEO_EM = em(dia(40), 10)
const A4 = await peca({ tipo: 'anuncio_video', status: 'no_ar', titulo: 'Vídeo · a regra das duas horas', gancho: 'Entrou 12h20. Saiu 13h50.', texto: 'Aqui no Moinhos o teu cachorro fica no máximo duas horas. Um bicho por vez na mesa, secagem na mão com gente do lado, e se tu quiser ficar olhando, a porta é de vidro. Me chama no WhatsApp com o nome dele e o porte, que eu te digo os horários.', cta: 'Marca pelo WhatsApp', arquivo_path: await arqP('videos/1-anuncio-a-regra-das-duas-horas.mp4', 'a4-video-duas-horas.mp4'), criado_em: iso(VIDEO_EM - 2 * DIA), aprovado_equipe_em: iso(VIDEO_EM - 2 * DIA + H), enviado_dono_em: iso(VIDEO_EM - 2 * DIA + H), aprovado_dono_em: iso(VIDEO_EM - DIA) })
// o anúncio novo que a Maia fez ontem (o ângulo do cachorro idoso, que a análise sugeriu testar): espera o 👍 do dono
const ONTEM_PECA = em(dia(1), 16, 20)
const A5 = await peca({ tipo: 'anuncio_imagem', status: 'com_dono', titulo: 'Cachorro idoso · secagem na mão', gancho: 'Os mais velhos a gente seca na mão, um de cada vez', texto: 'Cachorro mais velho sente o barulho, o frio e a espera. Aqui ele fica no máximo duas horas, um bicho por vez na mesa, e a secagem é na mão, com soprador e gente do lado, sem caixa de secagem.\n\nBanho P R$ 60 · M R$ 75 · G R$ 95, no Moinhos, com hora marcada pra deixar e pra buscar. Me manda o nome dele e o porte que eu te digo os horários.', cta: 'Marca pelo WhatsApp', midia_ids: [midiaDe['idoso-toalha.png']], arquivo_path: await arqP('06-post-mais-velho.jpg', 'a5-mais-velho.jpg'), criado_em: iso(ONTEM_PECA - 2 * H), aprovado_equipe_em: iso(ONTEM_PECA), enviado_dono_em: iso(ONTEM_PECA), wamid_envio: null })

// os anúncios na Meta (ids da demonstração) e quanto cada um custa por conversa
const AD = {
  relogio: { id: 'mansinho-ad-foto-saida', peca: A1, nome: 'O relógio (feed)', custo: 7.4 },
  story: { id: 'mansinho-ad-foto-saida-story', peca: A2, nome: 'O relógio (story)', custo: 9.1 },
  porta: { id: 'mansinho-ad-porta-de-vidro', peca: A3, nome: 'A porta de vidro', custo: 12.6 },
  video: { id: 'mansinho-ad-video-duas-horas', peca: A4, nome: 'Vídeo · a regra das duas horas', custo: 5.9 },
}
const PAUSA_PORTA = dia(27)   // a análise sugeriu pausar a porta de vidro (conversa bem mais cara) e o dono topou
const C1 = await db.insere('campanhas', { negocio_id: NID, nome: 'Primeiro banho · hora marcada', status: 'ativa', verba_dia: 36, publico: { cidade: 'Lajeado', raio_km: 8, idade: '25-60' },
  peca_ids: [A1.id, A2.id, A4.id], meta_ad_ids: [AD.relogio.id, AD.story.id, AD.video.id], simulada: true, ativada_por: 'equipe', ativada_em: iso(em(INICIO, 11)), criado_em: iso(em(INICIO, 10)) })
const C2 = await db.insere('campanhas', { negocio_id: NID, nome: 'Teste · a porta de vidro', status: 'pausada', verba_dia: 5, publico: { cidade: 'Lajeado', raio_km: 8, idade: '25-60' },
  peca_ids: [A3.id], meta_ad_ids: [AD.porta.id], simulada: true, ativada_por: 'equipe', ativada_em: iso(em(INICIO, 11)), criado_em: iso(em(INICIO, 10)) })
for (const [p, c] of [[A1, C1], [A2, C1], [A4, C1], [A3, C2]] as any[]) await db.atualiza('pecas', { id: p.id }, { campanha_id: c.id })
await db.insere('eventos', { tipo: 'campanha_pausada', negocio_id: NID, detalhe: { campanha: C2.id, por: 'dono (👍 na análise)' }, criado_em: iso(em(PAUSA_PORTA, 10, 30)) })

// a verba por anúncio em cada fase (R$/dia)
function verbas(d: string): Record<string, number> {
  const n = Math.round((Date.parse(HOJE) - Date.parse(d)) / DIA)
  if (n > 40) return { relogio: 14, story: 4, porta: 4 }                    // outubro: começo (R$ 22)
  if (d < PAUSA_PORTA) return { relogio: 12, story: 5, porta: 4, video: 9 } // o vídeo entra (R$ 30)
  if (n > 8) return { relogio: 12, story: 5, video: 13 }                    // a porta pausa, a verba vai pro vídeo (R$ 30)
  return { relogio: 13, story: 5, video: 18 }                               // a análise sugeriu subir o vídeo (R$ 36)
}

// ───────────── 4) os contatos e as conversas
const TUTORAS = ['Carla', 'Fernanda', 'Juliana', 'Patrícia', 'Aline', 'Daniela', 'Camila', 'Luciana', 'Simone', 'Vanessa', 'Tatiane', 'Bruna', 'Letícia', 'Mariana', 'Rosane', 'Cristiane', 'Débora', 'Gabriela', 'Larissa', 'Priscila', 'Renata', 'Sabrina', 'Viviane', 'Andréia', 'Cláudia', 'Eliane', 'Franciele', 'Graziela', 'Joana', 'Kelly', 'Lisiane', 'Michele', 'Natália', 'Paula', 'Raquel', 'Roberta', 'Sandra', 'Tânia', 'Márcia', 'Ivone', 'Neusa', 'Elisa', 'Adriana', 'Sílvia', 'Marcos', 'Rafael', 'Diego', 'Leandro', 'Eduardo', 'Rodrigo', 'Thiago', 'Vinícius', 'Jaqueline', 'Caroline', 'Bianca', 'Fabiana', 'Gisele', 'Helena', 'Ingrid', 'Karen']
const SOBRENOMES = ['Schneider', 'Weber', 'Muller', 'Kunz', 'Lermen', 'Bersch', 'Dresch', 'Schmitt', 'Klein', 'Rosa', 'Silva', 'Souza', 'Pereira', 'Oliveira', 'Costa', 'Machado', 'Scherer', 'Hammes', 'Wermann', 'Diehl', 'Kappes', 'Mallmann', 'Heck', 'Bruxel', 'Fontana', 'Ribeiro', 'Lopes', 'Sehn', 'Thomas', 'Horn']
const PETS = ['Thor', 'Mel', 'Luna', 'Bob', 'Pipoca', 'Nina', 'Fred', 'Bela', 'Toddy', 'Lola', 'Max', 'Pandora', 'Fiona', 'Billy', 'Belinha', 'Theo', 'Paçoca', 'Amora', 'Cacau', 'Chico', 'Zeus', 'Duque', 'Kiara', 'Malu', 'Snoopy', 'Bento', 'Tobias', 'Princesa', 'Floquinho', 'Jade', 'Simba', 'Pingo', 'Lilica', 'Biscoito', 'Mila', 'Toby', 'Dudu', 'Nala', 'Faísca', 'Petit', 'Teddy', 'Mike', 'Babi', 'Lupi', 'Frida', 'Olívia', 'Marley', 'Costela', 'Bidu', 'Pretinha']
const RACAS: Record<'P' | 'M' | 'G', string[]> = { P: ['shih-tzu', 'lhasa', 'maltês', 'yorkshire', 'poodle micro', 'spitz', 'pinscher', 'shih-tzu'], M: ['cocker', 'beagle', 'schnauzer', 'poodle médio', 'vira-lata', 'border collie'], G: ['golden', 'labrador', 'pastor alemão', 'husky'] }
const KG: Record<'P' | 'M' | 'G', [number, number]> = { P: [3, 9], M: [11, 22], G: [26, 38] }
const BANHO = { P: 60, M: 75, G: 95 }, TOSA = { P: 95, M: 120, G: 150 }, PACOTE = { P: 200, M: 250, G: 320 }
const TEMPO = { P: 'uma hora, mais ou menos', M: 'uma hora e meia', G: 'umas duas horas' }
const BAIRROS_PERTO = ['Moinhos', 'Centro', 'São Cristóvão', 'Hidráulica']
const BAIRROS_LONGE = ['Florestal', 'Santo Antônio', 'Montanha', 'Universitário', 'Estrela', 'Arroio do Meio', 'Conventos']

const leads: any[] = [], convs: any[] = [], msgs: any[] = [], levs: any[] = []
let seq = 0
const tel = () => '55000' + String(51900000 + (seq++) * 37).padStart(8, '0')

// o próximo horário livre do Mansinho a partir de um momento (terça a sábado, 8h às 17h)
function horarios(desde: number) {
  const out: number[] = []
  let d = diaDe(desde + 20 * H)
  for (let k = 0; out.length < 2 && k < 10; k++) {
    if (abre(d)) out.push(em(d, um([8, 9, 10, 11, 13, 14, 15, 16]), um([0, 0, 30])))
    d = new Date(Date.parse(d + 'T12:00:00Z') + DIA).toISOString().slice(0, 10)
  }
  return out
}
const quando = (ms: number, ref: number) => {
  const d = diaDe(ms), r = diaDe(ref), hh = new Date(ms - 3 * H).toISOString().slice(11, 16).replace(':00', 'h').replace(':', 'h')
  const amanha = new Date(Date.parse(r + 'T12:00:00Z') + DIA).toISOString().slice(0, 10)
  return `${d === r ? 'hoje' : d === amanha ? 'amanhã' : SEMANA[dow(d)]} às ${hh}`
}

type Cena = 'G' | 'GR' | 'PS' | 'PP' | 'PD' | 'PL' | 'PF' | 'PC' | 'PO'
function novoContato(criado: number, origem: 'anuncio' | 'organico' | 'indicacao', ad: string | null, casa = false) {
  const porte = sorteia({ P: 6, M: 3, G: 1 }) as 'P' | 'M' | 'G'
  const pet = um(PETS), raca = um(RACAS[porte]), kg = Math.round(entre(...KG[porte]))
  const tutor = um(TUTORAS), nome = `${tutor} ${um(SOBRENOMES)}`
  const servico = sorteia({ banho: 48, hig: 10, tosa: 14, pacote: 18, leva: 10 })
  const cena: Cena = origem !== 'anuncio' ? sorteia({ G: 75, GR: 10, PS: 10, PC: 5 }) as Cena : sorteia({ G: 27, GR: 8, PS: 31, PP: 9, PD: 7, PL: 5, PF: 4, PC: 4, PO: 5 }) as Cena
  const medo = rnd() < 0.25, perto = servico === 'leva' || rnd() < 0.55
  const bairro = cena === 'PL' ? um(BAIRROS_LONGE.slice(4)) : perto ? um(BAIRROS_PERTO) : um(BAIRROS_LONGE)
  let valor = servico === 'tosa' ? TOSA[porte] : servico === 'pacote' ? PACOTE[porte] : BANHO[porte] + (servico === 'hig' ? 15 : 0)
  if (servico === 'leva') valor += 15
  const produto = { banho: `Banho ${porte}`, hig: `Banho ${porte} + tosa higiênica`, tosa: `Tosa completa ${porte}`, pacote: `Pacote do mês ${porte} (4 banhos)`, leva: `Banho ${porte} + leva e traz` }[servico]
  const id = crypto.randomUUID(), cvId = crypto.randomUUID(), telefone = tel()
  const L: any = { id, negocio_id: NID, telefone, nome, origem, anuncio_ref: ad, etapa: 'novo', produto: `${produto} · ${pet} (${raca})`, valor: null, motivo_perda: null, followups: 0, proximo_followup_em: null, ganho_em: null, perdido_em: null, criado_em: iso(criado) }
  const M: { autor: string; texto: string; t: number }[] = []
  const E: any[] = []
  let t = criado
  const passa = (min: number, max: number) => { t += entre(min, max) * MIN; return t }
  const cli = (texto: string, min = 1, max = 6) => M.push({ autor: 'cliente', texto, t: passa(min, max) })
  const maia = (texto: string) => M.push({ autor: 'maia', texto, t: passa(0.3, 1.2) })
  const ev = (tipo: string, x: any = {}, quando = t) => E.push({ tipo, autor: x.autor || 'maia', de: x.de || null, para: x.para || null, valor: x.valor ?? null, detalhe: x.detalhe || {}, criado_em: quando })
  const etapa = (para: string, de = L.etapa) => { if (de === para) return; ev('etapa', { de, para }); L.etapa = para }
  ev('criado', { para: 'novo', detalhe: { origem } }, criado)

  // cliente da casa (de antes da Maia) que agora marca pelo WhatsApp: o segundo banho, a tosa do mês, a renovação do pacote
  if (casa) {
    const renova = rnd() < 0.4
    L.produto = `${renova ? `Pacote do mês ${porte} (renovação)` : produto} · ${pet} (${raca})`
    valor = renova ? PACOTE[porte] : valor
    const [h1, h2] = horarios(t)
    M.push({ autor: 'cliente', t, texto: renova ? `Oi! Quero renovar o pacote do ${pet} pro mês que vem.` : um([`Oi, aqui é a ${tutor}, do ${pet}. Tem horário pro banho dele essa semana?`, `Oi! O ${pet} tá precisando de banho de novo, tem horário?`, `Oi, queria marcar o ${pet} de novo.`]) })
    maia(renova ? `Oi, ${tutor}! Renovo sim: o pacote do mês do ${pet} sai R$ ${PACOTE[porte]}, quatro banhos, um por semana, sempre no mesmo horário. Começo ${quando(h1, t)}?` : `Oi, ${tutor}! Tem sim: ${quando(h1, t)} ou ${quando(h2, t)}. Qual fica melhor pro ${pet}?`)
    etapa('conversando'); etapa('interessado')
    const h = rnd() < 0.6 ? h1 : h2
    cli(renova ? 'Pode ser sim, mantém o horário.' : `Pode ser ${quando(h, t)}.`, 2, 30)
    L.resumo = `Cliente da casa. `
    if (rnd() < 0.08) { L.resumo += `${pet} já veio antes; não confirmou o horário.`; return retomadas(3, 'parou de responder depois das retomadas') }
    return agenda(renova ? h1 : h)
  }

  // a primeira mensagem
  M.push({ autor: 'cliente', t, texto: origem === 'indicacao' ? `Oi, a ${um(TUTORAS)} me indicou vocês. Queria marcar um banho pro ${pet}.` : origem === 'organico' ? um([`Oi, vi vocês no Instagram. Tem horário pro ${pet} essa semana?`, 'Oi! Vi o post de vocês, quanto é o banho?']) : um(['Oi, quero marcar o primeiro banho no Mansinho, em Lajeado.', 'Oi! Vi o anúncio, quanto é o banho?', 'Boa tarde, vocês têm horário essa semana?', 'Oi, quero marcar o primeiro banho no Mansinho, em Lajeado.', servico === 'tosa' ? 'Oi, vocês fazem tosa completa?' : 'Oi, como funciona aí?']) })
  maia('Oi, tudo bem? Aqui é do Mansinho. Me conta dele: como ele se chama, mais ou menos quanto pesa e se já tomou banho em outro lugar, que é o que muda o tempo aqui e como a gente recebe ele.')
  if (cena === 'PO') { L.resumo = 'Só perguntou o preço e não respondeu mais.'; return fecha('sumiu') }
  etapa('conversando')
  if (cena === 'PF') {
    cli(`É o ${pet}, filhote de ${raca}, tem 2 meses. Já pode?`, 2, 12)
    maia(`Pode, depois das vacinas, e quem libera é o veterinário dele. Assim que ele liberar, me chama que a gente marca o primeiro banho do ${pet}.`)
    cli('Ah, ainda falta uma dose. Te chamo depois então, obrigada!', 1, 8)
    maia('Combinado! Fico esperando. Beijo pro ' + pet + '.')
    L.resumo = `${pet}, filhote de ${raca}, ainda sem a última vacina.`
    return perde('filhote ainda sem vacina', t + 2 * MIN)
  }
  cli(`É ${um(['o', 'o'])} ${pet}, ${raca} de uns ${kg} kg. ${medo ? 'Já tomou banho em outro lugar, mas da última vez ele voltou tremendo, fiquei com medo.' : um(['Já tomou banho em outro pet sim.', 'Nunca tomou banho fora, sempre dei em casa.', 'Já tomou, mas ficava o dia inteiro lá.'])}`, 2, 15)
  if (medo) maia(`Ainda bem que tu me contou, porque aí a gente já sabe como receber o ${pet}. Aqui ele fica na mesa sozinho, um bicho por vez, e a secagem é na mão, com soprador e gente do lado, sem caixa de secagem. E se tu quiser, tu fica olhando pela porta de vidro o tempo que precisar.`)
  if (rnd() < 0.18) { cli('Vocês dão calmante? Ele é bem agitado.', 1, 4); maia(`Não, nunca. Remédio de qualquer tipo é com o veterinário dele, e aqui, se o ${pet} não estiver bem na mesa, a gente para.`) }
  etapa('interessado')
  if (cena === 'PD') {
    cli('Dá pra deixar de manhã e buscar no fim da tarde? Eu saio do trabalho às 18h.', 1, 6)
    maia(`Isso a gente não faz, e perde cliente por isso, mas é a regra da casa: aqui ele fica no máximo duas horas. Se o que aperta é o horário, a gente busca e leva de volta por R$ 15 (Moinhos, Centro, São Cristóvão e Hidráulica), ou tu traz no sábado. Quer que eu veja um horário assim pro ${pet}?`)
    cli(`Ah, aí não dá pra mim, moro no ${um(BAIRROS_LONGE.slice(0, 4))} e sábado viajo. Obrigada!`, 3, 30)
    maia('Entendo! Quando der, é só me chamar aqui. Beijo pro ' + pet + '.')
    L.resumo = `${pet}, ${raca} ${porte}. Queria deixar o dia todo; recusou leva e traz e sábado.`
    return perde('queria deixar o dia todo', t + 2 * MIN)
  }
  if (cena === 'PL') {
    cli(`Moro em ${bairro}, vocês buscam?`, 1, 6)
    maia(`De ${bairro} a hora marcada vale igual, só que aí tu traz: o leva e traz vai até o Moinhos, Centro, São Cristóvão e Hidráulica. O ${pet} fica aqui no máximo duas horas e a gente te manda a foto quando ele sair da mesa, aí tu já vem buscar.`)
    cli('Ah, fica longe pra mim. Vou ver aqui, obrigada.', 5, 60)
    L.resumo = `${pet}, ${raca} ${porte}, de ${bairro}: fora do leva e traz.`
    return perde('mora fora da área do leva e traz', t + 3 * MIN)
  }
  if (servico === 'leva') { cli(`Vocês buscam? Trabalho o dia todo. Moro no ${bairro}.`, 1, 5); maia(`Eu entendo, é o que mais me dizem. No ${bairro} a gente busca o ${pet} e leva de volta por R$ 15, na hora que a gente combinar, e aqui ele fica as mesmas duas horas no máximo.`) }
  if (servico === 'tosa') { cli('Queria tosa completa, ele tá muito peludo.', 1, 5) }
  const [h1, h2] = horarios(t)
  const precoTxt = servico === 'tosa' ? `A tosa completa do porte ${porte} é R$ ${TOSA[porte]}${porte === 'G' ? ' (o G a gente confirma depois de ver o pelo)' : ''}, e leva até 2h30. Vai banho, secagem na mão, unha e ouvido junto.` : `O ${pet} é porte ${porte}, então ele fica aqui ${TEMPO[porte]}, e no máximo duas horas. É banho, secagem na mão com soprador, unha cortada e ouvido limpo, e perfume só se tu quiser. Quando ele sai da mesa a gente te manda a foto dele pronto, com o relógio da parede atrás.\n\nFica R$ ${BANHO[porte] + (servico === 'hig' ? 15 : 0)}${servico === 'hig' ? ' com a tosa higiênica' : ''}${servico === 'leva' ? ', mais R$ 15 do leva e traz' : ''}.`
  maia(`${precoTxt}\n\nTem ${quando(h1, t)} ou ${quando(h2, t)}, qual fica melhor pra ti?`)
  if (cena === 'PP') {
    cli(um(['Hum, no outro lugar que eu levava é R$ 45.', 'Achei um pouco salgado, vou pensar.', 'Nossa, mais caro do que eu pagava.']), 2, 40)
    maia(`Entendo. A diferença é que aqui é um bicho por vez na mesa, ninguém fica esperando em gaiola, e a secagem é na mão. Se quiser experimentar, ${quando(h1, t)} ainda tá livre.`)
    cli('Vou pensar e te falo.', 10, 120)
    L.resumo = `${pet}, ${raca} ${porte}. Achou caro (comparou com R$ 45).`
    return retomadas(1, 'achou caro')
  }
  if (cena === 'PS' || cena === 'PC') { L.resumo = `${pet}, ${raca} ${porte}. Recebeu o preço e os horários e não respondeu.`; return retomadas(cena === 'PC' ? 1 : 3, cena === 'PC' ? 'marcou em outro lugar' : 'parou de responder depois das retomadas') }
  if (cena === 'GR') {
    L.resumo = `${pet}, ${raca} ${porte}. Sumiu depois do preço; voltou na retomada.`
    // a 1ª retomada (no dia seguinte) e ele volta
    const r1 = Math.max(t + 20 * H, em(diaDe(t + 20 * H), 9, 30))
    if (r1 > AGORA) { L.followups = 0; L.proximo_followup_em = iso(r1); return fim() }
    const [n1] = horarios(r1)
    M.push({ autor: 'maia', texto: `Oi, tudo bem? Passando só pra ver se tu ainda quer marcar o banho do ${pet}. Tem ${quando(n1, r1)}, se servir pra ti.`, t: r1 }); t = r1
    ev('followup', { detalhe: { numero: 1, tipo: 'retomada', como: 'texto' } }, r1); L.followups = 1
    cli(um([`Oi! Desculpa, correria. Pode ser ${quando(n1, r1).replace(/ às.*/, '')} sim.`, 'Oi! Esqueci de responder, pode marcar sim.', 'Oi, pode ser sim! Desculpa a demora.']), 30, 240)
    L.followups = 0
    return agenda(n1)
  }
  // G: marca direto
  if (servico === 'pacote') {
    cli('Tem algum plano pra toda semana? Ele precisa de banho seguido.', 2, 15)
    maia(`Tem o pacote do mês: quatro banhos, um por semana, sempre no mesmo dia e na mesma hora. Pro porte dele sai R$ ${PACOTE[porte]}, no lugar de R$ ${BANHO[porte] * 4} no avulso. Quer que eu já deixe ${quando(h1, t)} guardado pra ele, toda semana?`)
  }
  const escolhe = rnd() < 0.6 ? h1 : h2
  cli(um([`${quando(escolhe, t).replace(/^./, c => c.toUpperCase())} pode ser.`, `Pode ser ${quando(escolhe, t)}!`, 'Fechado, pode marcar.', `${quando(escolhe, t).replace(/^./, c => c.toUpperCase())} fica ótimo.`]), 2, 25)
  return agenda(escolhe)

  function agenda(hora: number) {
    maia(`Fechado, ${quando(hora, t)} o ${pet} tá marcado${servico === 'leva' ? ', e a gente passa buscar uns 15 minutos antes' : ''}. É no bairro Moinhos, e quando ele sair da mesa a gente te manda a foto. Qualquer coisa me chama aqui.`)
    etapa('proposta'); L.valor = valor; L.proximo_followup_em = null
    L.resumo = (L.resumo ? L.resumo + ' ' : '') + `${pet}, ${raca} ${porte}${medo ? ' (voltou estranho de outro pet)' : ''}. ${produto} marcado pra ${SEMANA[dow(diaDe(hora))]}, ${diaDe(hora).slice(8, 10)}/${diaDe(hora).slice(5, 7)}, ${quando(hora, hora).replace(/^hoje /, '')}.`
    // no dia: a foto da saída (a equipe manda pelo celular) e o dono confirma que fechou
    const saiu = hora + (porte === 'P' ? 70 : porte === 'M' ? 95 : 115) * MIN
    if (saiu > AGORA) return fim()
    const hh = (x: number) => new Date(x - 3 * H).toISOString().slice(11, 16).replace(':', 'h')
    M.push({ autor: 'dono', texto: `(foto) Oi ${nome.split(' ')[0]}, o ${pet} já tá pronto, pode vir buscar. Entrou ${hh(hora)} e saiu ${hh(saiu)}, tá ali na foto com o relógio. ${um(['Ficou meio bravinho na hora da unha mas logo passou.', 'Tirei os nózinhos atrás da orelha que tavam bem apertados.', 'Se comportou super bem, até cochilou na secagem.', 'Na próxima dá pra deixar o pelo um pouco mais curto ali na pata.'])} Beijo!`, t: saiu })
    if (rnd() < 0.75) M.push({ autor: 'cliente', texto: um(['Que lindo!! Obrigada', 'Ficou um amor, obrigada!', 'Já tô indo buscar', 'Perfeito, obrigada pelo cuidado']), t: saiu + entre(3, 40) * MIN })
    const ganho = Math.min(em(diaDe(hora), 18, entre(0, 40)), AGORA - 5 * MIN)
    ev('pergunta_dono', {}, em(diaDe(hora), 18) - 30 * MIN)
    ev('ganho', { de: 'proposta', para: 'ganho', valor, autor: 'dono', detalhe: { produto } }, Math.max(ganho, saiu + MIN))
    L.etapa = 'ganho'; L.ganho_em = iso(Math.max(ganho, saiu + MIN))
    return fim()
  }
  function retomadas(volta: number, motivo: string) {
    // 1ª no dia seguinte (~20 h), 2ª em 3 dias, 3ª (despedida) em 6 dias; depois de 4 dias sem resposta encerra
    const quandos = [t + 20 * H, t + 3 * DIA + entre(-2, 2) * H, t + 6 * DIA + entre(-2, 2) * H].map(x => { const d = diaDe(x); return Math.min(Math.max(x, em(d, 9, 15)), em(d, 19, 40)) })
    for (let k = 0; k < 3; k++) {
      const q = quandos[k]
      if (q > AGORA) { L.followups = k; L.proximo_followup_em = iso(q); return fim() }
      const [n1] = horarios(q)
      const texto = k === 0 ? `Oi, tudo bem? Passando só pra ver se tu ainda quer marcar o banho do ${pet}. Tem ${quando(n1, q)}, se servir pra ti.`
        : k === 1 ? `Oi! O horário do ${pet} ainda tá aberto essa semana: ${quando(n1, q)}. Se quiser, é só me dizer que eu já deixo guardado.`
        : `Oi, vou deixar de te chamar pra não incomodar. Quando o ${pet} precisar de banho, é só me mandar uma mensagem aqui que eu vejo os horários. Beijo!`
      M.push({ autor: 'maia', texto, t: q }); t = q
      ev('followup', { detalhe: { numero: k + 1, tipo: k === 2 ? 'despedida' : 'retomada', como: 'texto' } }, q)
      L.followups = k + 1
      if (k + 1 === volta && motivo === 'marcou em outro lugar') { cli('Oi, já marquei em outro lugar, obrigada!', 20, 300); maia('Imagina! Se um dia quiser experimentar, é só chamar. Beijo pro ' + pet + '.'); return perde(motivo, t + MIN) }
      if (k + 1 === volta && motivo === 'achou caro') { cli('Por enquanto vou continuar no outro, obrigada.', 30, 400); return perde(motivo, t + 2 * MIN) }
    }
    const fimQ = t + 4 * DIA
    if (fimQ > AGORA) { L.proximo_followup_em = iso(fimQ); return fim() }
    return perde(motivo, fimQ)
  }
  function fecha(motivo: string) { return retomadas(3, motivo === 'sumiu' ? 'parou de responder depois das retomadas' : motivo) }
  function perde(motivo: string, quando: number) {
    if (quando > AGORA) return fim()
    ev('perdido', { de: L.etapa, para: 'perdido', detalhe: { motivo } }, quando)
    L.etapa = 'perdido'; L.motivo_perda = motivo; L.perdido_em = iso(quando); L.proximo_followup_em = null
    return fim()
  }
  function fim() {
    const ms = M.filter(m => m.t <= AGORA).sort((a, b) => a.t - b.t)
    const ultCli = [...ms].reverse().find(m => m.autor === 'cliente')
    const ult = ms[ms.length - 1]
    L.ultimo_contato_em = iso((ultCli || ult).t)
    L.atualizado_em = iso(Math.max(ult.t, L.ganho_em ? Date.parse(L.ganho_em) : 0, L.perdido_em ? Date.parse(L.perdido_em) : 0))
    leads.push(L)
    convs.push({ id: cvId, negocio_id: NID, canal: 'cliente', telefone, nome, lead_id: id, modo: 'ia', janela_ate: ultCli ? iso(ultCli.t + DIA) : null, ultima_msg: ult.texto.slice(0, 200), ultima_msg_em: iso(ult.t), nao_lidas: 0, ia_respostas: ms.filter(m => m.autor === 'maia').length, simulada: true, criado_em: iso(criado) })
    for (const m of ms) msgs.push({ conversa_id: cvId, negocio_id: NID, autor: m.autor, tipo: m.texto.startsWith('(foto)') ? 'imagem' : 'texto', texto: m.texto, status: m.autor === 'cliente' ? 'recebido' : 'lido', criado_em: iso(m.t) })
    for (const e of E.filter(e => e.criado_em <= AGORA)) levs.push({ negocio_id: NID, lead_id: id, tipo: e.tipo, de: e.de, para: e.para, valor: e.valor, autor: e.autor, detalhe: e.detalhe, criado_em: iso(e.criado_em) })
    return L
  }
}

// as horas do dia em que chegam as conversas (mais de noite e no começo da tarde)
const HORAS = [7, 8, 9, 10, 11, 12, 12, 13, 13, 14, 15, 16, 17, 18, 19, 19, 20, 20, 21, 21, 22]
const metricas: any[] = [], linhas: any[] = []
for (let off = DIAS - 1; off >= 0; off--) {
  const d = dia(off)
  const fracao = off === 0 ? Math.max(0.05, (AGORA - em(d, 0)) / DIA) : 1   // hoje: só até agora
  const v = verbas(d)
  let gastoDia = 0, convDia = 0
  for (const [k, verba] of Object.entries(v)) {
    const ad = (AD as any)[k]
    const gasto = Math.round(verba * entre(0.86, 1.1) * fracao * 100) / 100
    const conversas = Math.max(0, Math.floor(gasto / (ad.custo * entre(0.8, 1.25)) + rnd()))   // arredonda sorteando (verba pequena também conversa)
    gastoDia += gasto; convDia += conversas
    linhas.push({ data: d, ad_id: ad.id, ad_name: ad.nome, campaign_name: k === 'porta' ? C2.nome : C1.nome, gasto, conversas })
    // ~85% das conversas que o anúncio abre viram contato no funil (o resto é repetido ou não responde nada)
    for (let c = 0; c < conversas; c++) {
      if (rnd() > 0.85) continue
      let ms = em(d, um(HORAS), Math.floor(entre(0, 59)))
      if (ms > AGORA - 20 * MIN) ms = AGORA - entre(25, 300) * MIN
      if (diaDe(ms) !== d) continue
      novoContato(ms, 'anuncio', ad.id)
    }
  }
  const cliques = Math.round(convDia * entre(2.3, 3.1))
  metricas.push({ negocio_id: NID, dia: d, gasto: Math.round(gastoDia * 100) / 100, conversas_iniciadas: convDia, cliques, impressoes: Math.round(cliques * entre(38, 55)), alcance: Math.round(cliques * entre(24, 33)) })
  // fora do anúncio: Instagram e indicação (~1 a cada 3 dias)
  if (rnd() < 0.36) { let ms = em(d, um(HORAS), Math.floor(entre(0, 59))); if (ms < AGORA - 30 * MIN) novoContato(ms, rnd() < 0.5 ? 'organico' : 'indicacao', null) }
  // clientes da casa marcando de novo pelo WhatsApp (a Maia atende e conta essas vendas também)
  if (rnd() < 0.25) { let ms = em(d, um(HORAS.slice(0, 15)), Math.floor(entre(0, 59))); if (ms < AGORA - 30 * MIN) novoContato(ms, 'organico', null, true) }
}

// a pergunta que espera o dono (hoje cedo): a Maia não sabe se atende gato
{
  const criado = Math.min(em(dia(0), 9, 12), AGORA - 40 * MIN)
  const id = crypto.randomUUID(), cvId = crypto.randomUUID(), telefone = tel()
  const nome = 'Bianca Heck'
  leads.push({ id, negocio_id: NID, telefone, nome, origem: 'anuncio', anuncio_ref: AD.video.id, etapa: 'interessado', produto: 'Banho · Frajola (gato)', valor: null, followups: 0, criado_em: iso(criado), atualizado_em: iso(criado + 4 * MIN), ultimo_contato_em: iso(criado + 3 * MIN), resumo: 'Tem um gato (Frajola, 5 kg) e quer saber se vocês dão banho em gato.' })
  const ms = [
    ['cliente', 'Oi! Vi o vídeo de vocês. Vocês dão banho em gato também? O Frajola tem 5 kg e é bem tranquilo.', 0],
    ['maia', 'Oi, tudo bem? Aqui é do Mansinho. Deixa eu confirmar isso com a Tati e já te respondo aqui, tá?', 1],
  ] as const
  for (const [autor, texto, m] of ms) msgs.push({ conversa_id: cvId, negocio_id: NID, autor, tipo: 'texto', texto, status: autor === 'cliente' ? 'recebido' : 'lido', criado_em: iso(criado + m * MIN) })
  convs.push({ id: cvId, negocio_id: NID, canal: 'cliente', telefone, nome, lead_id: id, modo: 'ia', janela_ate: iso(criado + DIA), ultima_msg: ms[1][1], ultima_msg_em: iso(criado + MIN), nao_lidas: 0, ia_respostas: 1, simulada: true, criado_em: iso(criado) })
  levs.push({ negocio_id: NID, lead_id: id, tipo: 'criado', para: 'novo', autor: 'maia', detalhe: { origem: 'anuncio' }, criado_em: iso(criado) })
  levs.push({ negocio_id: NID, lead_id: id, tipo: 'etapa', de: 'novo', para: 'interessado', autor: 'maia', detalhe: {}, criado_em: iso(criado + MIN) })
  levs.push({ negocio_id: NID, lead_id: id, tipo: 'pergunta_cliente', autor: 'maia', detalhe: { pergunta: 'Vocês dão banho em gato? (Frajola, 5 kg, tranquilo)' }, criado_em: iso(criado + MIN) })
}

// grava (em lotes)
// o banco quer as mesmas chaves em todas as linhas de um lote: a que falta vai como null
const lote = async (tab: string, linhas0: any[]) => {
  const chaves = [...new Set(linhas0.flatMap(l => Object.keys(l)))]
  const ls = linhas0.map(l => Object.fromEntries(chaves.map(k => [k, l[k] === undefined ? null : l[k]])))
  for (let k = 0; k < ls.length; k += 400) await db.insereMuitos(tab, ls.slice(k, k + 400))
}
await lote('leads', leads)
await lote('conversas', convs)
await lote('msgs', msgs)
await lote('lead_eventos', levs)
await lote('metricas_dia', metricas)
await db.insere('eventos', { tipo: 'vitrine_meta_linhas', negocio_id: NID, detalhe: { linhas, obs: 'gasto e conversas por anúncio, simulados (lib/maia/vitrine.ts)' } })
console.log(`contatos ${leads.length} · conversas ${convs.length} · mensagens ${msgs.length} · eventos ${levs.length} · vendas ${leads.filter(l => l.etapa === 'ganho').length}`)

// ───────────── 5) os posts do Instagram (orgânico, com os resultados) e as peças deles
const POSTS = [
  { arq: '05-post-calmante.png', nome: 'p-calmante.png', tipo: 'foto', tema: 'perguntas que se repetem', legenda: 'Vocês dão calmante? Não, nunca. Remédio de qualquer tipo é com o veterinário dele. Aqui, se ele não estiver bem na mesa, a gente para.', off: 52, alcance: 980 },
  { arq: '07-carrossel-1.jpg', nome: 'p-carrossel-1.jpg', tipo: 'carrossel', tema: 'como é o banho aqui', legenda: 'Como é o banho do teu cachorro aqui, do começo ao fim, em seis fotos. Arrasta pro lado.', off: 45, alcance: 2140 },
  { arq: '04-story-fronteira.png', nome: 'p-fronteira.png', tipo: 'foto', tema: 'a regra das duas horas', legenda: 'Teu cachorro fica aqui no máximo duas horas. É a regra da casa, e a gente perde cliente por ela toda semana.', off: 38, alcance: 1630 },
  { arq: '10-carrossel-4.jpg', nome: 'p-saida.jpg', tipo: 'foto', tema: 'a foto da saída', legenda: 'Entrou 12h20, saiu 13h50. A foto da saída vai pro WhatsApp do tutor antes dele sair de casa.', off: 31, alcance: 1890 },
  { arq: 'videos/2-post-a-secagem-na-mao.mp4', nome: 'p-secagem.mp4', tipo: 'video', tema: 'a secagem na mão', legenda: 'A secagem aqui é na mão, com soprador e gente do lado. Sem caixa de secagem.', off: 24, alcance: 3420 },
  { arq: '11-carrossel-5.png', nome: 'p-perguntas.png', tipo: 'foto', tema: 'perguntas que se repetem', legenda: 'Posso ficar olhando? Pode, pela porta de vidro dá pra ver a mesa dele o tempo todo.', off: 17, alcance: 1210 },
  { arq: '08-carrossel-2.jpg', nome: 'p-mesa.jpg', tipo: 'carrossel', tema: 'como é o banho aqui', legenda: 'Um bicho por vez na mesa. Por isso ninguém espera em gaiola aqui.', off: 10, alcance: 1980 },
  { arq: '09-carrossel-3.png', nome: 'p-pacote.png', tipo: 'foto', tema: 'a regra das duas horas', legenda: 'Pacote do mês: quatro banhos, um por semana, sempre no mesmo dia e hora. O horário dele fica guardado.', off: 4, alcance: 1440 },
]
for (const p of POSTS) {
  const quando = em(dia(p.off), 18, 5)
  const f = await sobe('4-PECAS-PRONTAS/' + p.arq, 'pecas/' + p.nome)
  const pc = await peca({ tipo: 'post', status: 'aprovada', titulo: `Post · ${p.tema}`, gancho: null, texto: p.legenda, cta: null, arquivo_path: f.caminho, criado_em: iso(quando - 2 * DIA), aprovado_equipe_em: iso(quando - 2 * DIA + H), enviado_dono_em: iso(quando - 2 * DIA + H), aprovado_dono_em: iso(quando - DIA) })
  const alc = Math.round(p.alcance * entre(0.9, 1.1))
  await db.insere('eventos', { tipo: 'social_post', negocio_id: NID, criado_em: iso(quando - 2 * DIA), detalhe: {
    peca_id: pc.id, tipo: p.tipo === 'video' ? 'reels' : p.tipo, tema: p.tema, status: 'publicado', quando: iso(quando), publicado_em: iso(quando), redes: ['instagram', 'facebook'],
    midias: [{ caminho: f.caminho, tipo: p.tipo === 'video' ? 'video' : 'foto' }], ig: { media_id: 'vitrine-' + pc.id.slice(0, 8), simulado: true }, fb: { post_id: 'vitrine-' + pc.id.slice(0, 8), simulado: true },
    resultado: { ig: { reach: alc, views: Math.round(alc * entre(1.3, 1.9)), total_interactions: Math.round(alc * entre(0.04, 0.08)), saved: Math.round(alc * entre(0.006, 0.02)) }, fb: { post_total_media_view_unique: Math.round(alc * 0.18), reacoes: Math.round(alc * 0.012), comentarios: Math.round(entre(0, 4)) } } } })
}
console.log('posts:', POSTS.length)

// ───────────── 6) os avisos da Maia, a estratégia da quinzena e a conversa com o dono
const avisos = [
  { dia: PAUSA_PORTA, tipo: 'anuncio_queimando', nivel: 'atencao', titulo: 'O anúncio da porta de vidro está caro', texto: 'A conversa dele sai uns R$ 12, quase o dobro do vídeo das duas horas. Sugeri pausar e passar a verba pro vídeo.', acao: 'Pausado com o teu 👍. A verba foi pro vídeo.', status: 'resolvido' },
  { dia: dia(19), tipo: 'proposta_aberta', nivel: 'info', titulo: 'Sábado lotou', texto: 'Sábado chegou em 14 bichos marcados, o máximo das duas mesas. Quem pediu sábado agora recebe terça ou quarta.', acao: 'Nada a fazer: a Maia já oferece os outros dias.', status: 'resolvido' },
  { dia: dia(9), tipo: 'custo_subiu', nivel: 'info', titulo: 'O vídeo das duas horas é o campeão', texto: 'É o anúncio que traz a conversa mais barata e mais agendamento. Sugeri subir a verba dele de R$ 13 pra R$ 18 por dia.', acao: 'Aprovado. Verba do vídeo em R$ 18/dia.', status: 'resolvido' },
  { dia: dia(5), tipo: 'quente_parado', nivel: 'atencao', titulo: 'Tutores que vieram uma vez e não voltaram', texto: 'Tem tutor que veio no primeiro banho em outubro e ainda não marcou o segundo. A Maia separou a lista pra um recado com o pacote do mês.', acao: 'Recado pronto pra ti aprovar quando quiser.', status: 'enviado' },
  { dia: dia(0), tipo: 'sem_resposta', nivel: 'urgente', titulo: 'Uma pergunta de cliente espera tua resposta', texto: 'A Bianca quer saber se vocês dão banho em gato (o Frajola, 5 kg). Me responde aqui que eu repasso pra ela.', acao: 'Responder no WhatsApp ou no painel.', status: 'enviado' },
]
for (const a of avisos) {
  try { await db.insere('avisos', { negocio_id: NID, dia: a.dia, tipo: a.tipo, nivel: a.nivel, titulo: a.titulo, texto: a.texto, acao: a.acao, numeros: {}, lead_ids: [], status: a.status, enviado_em: iso(em(a.dia, 8, 10)), resolvido_em: a.status === 'resolvido' ? iso(em(a.dia, 12)) : null, criado_em: iso(em(a.dia, 8)) }) }
  catch (e: any) { console.log('  (aviso não gravou: ' + String(e?.message).slice(0, 100) + ')'); break }
}
const quinzena = (d: string) => Number(d.slice(8, 10)) <= 15 ? [d.slice(0, 8) + '01', d.slice(0, 8) + '15'] : [d.slice(0, 8) + '16', new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7), 0)).toISOString().slice(0, 10)]
try {
  const [q1de, q1ate] = quinzena(dia(18)), [q2de, q2ate] = quinzena(HOJE)
  await db.insere('estrategias', { negocio_id: NID, ciclo_de: q1de, ciclo_ate: q1ate, motivo: 'quinzena', status: 'aprovada', criado_por: 'maia', aprovado_equipe_por: 'equipe', aprovado_equipe_em: iso(em(q1de, 10)), aprovado_dono_em: iso(em(q1de, 12)), aprovado_via: 'whatsapp', criado_em: iso(em(q1de, 9)),
    texto: 'Estratégia da quinzena: estimular o vídeo das duas horas (a conversa mais barata), manter o relógio e deixar a porta de vidro pausada.',
    proposta: { acoes: [{ tipo: 'estimular', texto: 'Estimular o vídeo "Entrou 12h20. Saiu 13h50.": é a conversa mais barata e a que mais marca horário' }, { tipo: 'pausar', texto: 'Deixar a porta de vidro pausada (conversa quase no dobro do preço)' }, { tipo: 'testar', texto: 'Oferecer o pacote do mês na foto da saída do primeiro banho' }] } })
  await db.insere('estrategias', { negocio_id: NID, ciclo_de: q2de, ciclo_ate: q2ate, motivo: 'quinzena', status: 'aprovada', criado_por: 'maia', aprovado_equipe_por: 'equipe', aprovado_equipe_em: iso(em(q2de, 10)), aprovado_dono_em: iso(em(q2de, 13)), aprovado_via: 'whatsapp', criado_em: iso(em(q2de, 9)),
    texto: 'Estratégia da quinzena: Natal chegando. Subir o vídeo das duas horas, testar o anúncio do cachorro idoso e preparar o banho de Natal com lacinho a partir de 10/12.',
    proposta: { acoes: [{ tipo: 'verba', texto: 'Verba do vídeo das duas horas de R$ 13 pra R$ 18 por dia (foi a melhor conversa de novembro)' }, { tipo: 'testar', texto: 'Testar o ângulo do cachorro idoso ("Os mais velhos a gente seca na mão")' }, { tipo: 'data', texto: 'Natal: banho de Natal com lacinho e foto de Natal na saída, anúncio a partir de 10/12; o pacote do mês como presente' }] } })
} catch (e: any) { console.log('  (estratégia não gravou: ' + String(e?.message).slice(0, 100) + ')') }

// ───────────── 7) as análises de 2 em 2 dias, os resumos da semana e os relatórios do mês (as contas de sempre)
neg = await db.um('negocios', { id: NID })
const DIA_REL: Record<string, string> = {}
for (const mes of [HOJE.slice(0, 7), dia(32).slice(0, 7)]) { const [a, m] = mes.split('-').map(Number); DIA_REL[mes] = `${mes}-${pad(R.diaDoRelatorio(neg, a, m))}` }
const relDias = new Set(Object.values(DIA_REL))
let ultimaAn = 0
const analises: any[] = []
for (let off = DIAS - 12; off >= 1; off--) {
  const d = dia(off)
  if (!abre(d) || relDias.has(d)) continue
  const agoraA = em(d, 8, 5)
  if (ultimaAn && agoraA - ultimaAn < 44 * H) continue
  const p = await R.periodoDaAnalise(neg, new Date(agoraA))
  const dd = await R.dadosDaAnalise(neg, p.de, p.ate, new Date(agoraA), { semSazonal: true })
  const texto = C.textoAnalise(dd), card = C.cardAnalise(dd, dd.anuncios), legenda = C.legendaAnalise(dd)
  const env = agoraA + 2 * H
  const pc = await db.insere('pecas', { negocio_id: NID, tipo: 'relatorio', status: 'aprovada', titulo: `${C.TITULO_ANALISE} ${p.de.slice(0, 10)} a ${p.ate.slice(0, 10)}`, texto, cta: legenda, aprovado_equipe_por: 'equipe', aprovado_equipe_em: iso(env), enviado_dono_em: iso(env), criado_em: iso(agoraA) })
  await db.insere('eventos', { tipo: 'analise_2dias', negocio_id: NID, criado_em: iso(agoraA), detalhe: { peca_id: pc.id, de: p.de, ate: p.ate, conclusao: dd.decisao.conclusao, julga_por: dd.decisao.julga_por, sugestoes: dd.decisao.sugestoes, em_teste: dd.decisao.em_teste, sazonal: null,
    numeros: { gasto: dd.gasto, conversas: dd.conversas, contatos: dd.contatos, secundaria: dd.secundaria, vendas: dd.vendas, receita: dd.receita }, secundaria_nome: dd.sec.nome, secundaria_padrao: dd.sec.padrao } })
  analises.push({ peca: pc, card, conclusao: dd.decisao.conclusao })
  ultimaAn = agoraA
}
console.log('análises:', analises.length, analises.map(a => a.conclusao).join(','))

let resumos = 0
for (let off = DIAS - 8; off >= 0; off--) {
  const d = dia(off)
  if (dow(d) !== 1) continue
  const ate = new Date(em(d, 7)), de = new Date(ate.getTime() - 7 * DIA)
  const dd = await RS.dadosDaSemana(neg, de, ate)
  await db.insere('pecas', { negocio_id: NID, tipo: 'relatorio', status: 'aprovada', titulo: `Resumo ${dd.periodo.de} a ${dd.periodo.ate}`, texto: RS.textoResumo(neg, dd), aprovado_equipe_por: 'equipe', aprovado_equipe_em: iso(em(d, 9)), enviado_dono_em: iso(em(d, 9)), criado_em: iso(em(d, 7)) })
  resumos++
}
console.log('resumos da semana:', resumos)

for (const mes of Object.keys(DIA_REL).sort()) {
  const envio = em(DIA_REL[mes], 9, 40)
  if (envio > AGORA) continue
  const mesRel = R.mesAnteriorDe(new Date(envio))
  const r: any = await R.geraRelatorioMes(neg, mesRel, { forcar: true, ia: !arg('sem-ia') })
  await db.atualiza('pecas', { id: r.peca.id }, { status: 'aprovada', aprovado_equipe_por: 'equipe', aprovado_equipe_em: iso(envio), enviado_dono_em: iso(envio), criado_em: iso(em(DIA_REL[mes], 8)) })
  const ev = (await db.lista('eventos', { negocio_id: NID, tipo: 'relatorio_mes' })).find(e => e.detalhe?.peca_id === r.peca.id)
  if (ev) await db.atualiza('eventos', { id: ev.id }, { criado_em: iso(em(DIA_REL[mes], 8)) })
  console.log(`relatório de ${mesRel}: ${r.dados.whatsapp.ganhos} vendas, ${C.R$(r.dados.whatsapp.receita)}, investido ${C.R$(r.dados.trafego.gasto)}, conclusões ${r.conclusoes.por_ia ? 'com IA' : 'montadas'}`)
}

// a conversa com o dono (o que já foi pro WhatsApp dele): o relatório, a última análise e o anúncio novo esperando o 👍
{
  const cvId = crypto.randomUUID()
  const hist: [string, string, number][] = []
  const rel = (await db.lista('pecas', { negocio_id: NID, tipo: 'relatorio' })).filter(p => String(p.titulo).startsWith(C.TITULO_MES)).sort((a, b) => (a.enviado_dono_em < b.enviado_dono_em ? 1 : -1))[0]
  if (rel) { hist.push(['maia', `(imagem) ${rel.cta || 'O relatório do mês está pronto.'}`, Date.parse(rel.enviado_dono_em)]); hist.push(['dono', 'Show, gostei. Bora seguir assim em dezembro', Date.parse(rel.enviado_dono_em) + 50 * MIN]); hist.push(['maia', 'Combinado! Vou seguir com o vídeo das duas horas na frente e já preparo o de Natal.', Date.parse(rel.enviado_dono_em) + 51 * MIN]) }
  const ultA = analises[analises.length - 1]
  if (ultA) hist.push(['maia', `(imagem) ${ultA.peca.cta || 'Análise dos anúncios'}`, Date.parse(ultA.peca.enviado_dono_em)])
  hist.push(['maia', `(imagem) ${A5.gancho}\n\n${A5.texto}\n\n${A5.cta}`, ONTEM_PECA])
  hist.push(['maia', 'Rick, esse anúncio tá pronto. Me dá um 👍 que eu deixo engatilhado, ou me diz o que mudar.', ONTEM_PECA + MIN])
  hist.sort((a, b) => a[2] - b[2])
  await db.insere('conversas', { id: cvId, negocio_id: NID, canal: 'dono', telefone: dono, nome: 'Rick', modo: 'ia', janela_ate: iso(Math.max(...hist.filter(h => h[0] === 'dono').map(h => h[2]), 0) + DIA), ultima_msg: hist[hist.length - 1][1].slice(0, 200), ultima_msg_em: iso(hist[hist.length - 1][2]), simulada: dono.startsWith('55000'), criado_em: iso(em(INICIO, 9)) })
  await db.insereMuitos('msgs', hist.map(([autor, texto, t]) => ({ conversa_id: cvId, negocio_id: NID, autor, tipo: texto.startsWith('(imagem)') ? 'imagem' : 'texto', texto, status: autor === 'dono' ? 'recebido' : 'lido', criado_em: iso(t) })))
}

// ───────────── 8) a imagem (card) das últimas análises, pela oficina de sempre (não manda nada pra ninguém: a peça já está aprovada)
if (!arg('sem-cards') && analises.length) {
  const ultimas = analises.slice(-3)
  const tarefas = [] as any[]
  for (const a of ultimas) tarefas.push(await db.insere('tarefas', { negocio_id: NID, tipo: 'relatorio', peca_id: a.peca.id, dados: { analise: a.card } }))
  console.log('esperando a oficina fazer', tarefas.length, 'cards da análise...')
  const ate = Date.now() + 4 * 60e3
  const faltam = new Set(tarefas.map(t => t.id))
  while (faltam.size && Date.now() < ate) {
    await new Promise(r => setTimeout(r, 5000))
    for (const id of [...faltam]) {
      const t = await db.um('tarefas', { id })
      if (t?.status === 'feito' && t.resultado?.arquivo) { await db.atualiza('pecas', { id: t.peca_id }, { arquivo_path: t.resultado.arquivo }); faltam.delete(id) }
      else if (t?.status === 'erro') faltam.delete(id)
    }
  }
  console.log(faltam.size ? `  ${faltam.size} card(s) não ficaram prontos (a oficina está ligada?): a análise aparece só com o texto` : '  cards prontos')
}

// ───────────── 9) o resumo
const { numeros } = await import('../lib/maia/funil')
const { periodo } = await import('../lib/maia/painel-dono')
for (const p of ['semana', 'mes', '30dias']) {
  const [de, ate] = periodo(p); const n = await numeros(NID, de, ate)
  console.log(`${p}: investido ${C.R$(n.gasto)} · contatos ${n.leads_novos} · vendas ${n.ganhos} · ${C.R$(n.receita)} · retorno ${n.retorno}x · custo por venda ${n.custo_por_venda}`)
}
const [deN, ateN] = [R.limitesDoMes(dia(32).slice(0, 7)).de, R.limitesDoMes(dia(32).slice(0, 7)).ate]
const nN = await numeros(NID, deN, ateN)
console.log(`mês passado: investido ${C.R$(nN.gasto)} · vendas ${nN.ganhos} · ${C.R$(nN.receita)} · retorno ${nN.retorno}x`)
console.log(`\nPronto. Negócio ${NID} · dono ${dono}${dono === RICK ? ' (Rick)' : ''}\nLink fixo do painel: https://www.carreiranodigital.com/api/maia/painel?acao=vitrine&v=${CHAVE}`)
