// 12/12: testes SIMULADOS do atendimento da Fachini Advogados (ramo advocacia). Telefones 55000…, nada sai pro WhatsApp; os avisos
// pra Natália caem na conversa simulada 5500000000001. Casos tirados das conversas reais da Jusly (CONTEXTO-ATENDIMENTO-MAIA.md, seção 9).
// Uso: MAIA_TESTE_LOCAL=1 npx tsx scripts/_fachini-testes.mjs <saida.json> [caso,caso] [--horas=+88] [--limpa]
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
if (process.env.MAIA_TESTE_LOCAL !== '1') throw new Error('rode com MAIA_TESTE_LOCAL=1')
const hArg = process.argv.find(a => a.startsWith('--horas=')), DESLOC = hArg ? Number(hArg.slice(8)) * 3600e3 : 0
if (DESLOC) { const D = Date; globalThis.Date = class extends D { constructor(...a) { a.length ? super(...a) : super(D.now() + DESLOC) } static now() { return D.now() + DESLOC } } }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const { comoCliente } = await jiti.import(path.join(RAIZ, 'lib/maia/simula.ts'))
const ID = 'eb79ba81-e811-49be-b68d-7e4ec3518b56'
const ANUNCIO = 'Olá! Tenho interesse em saber mais sobre o reconhecimento de vinculo de emprego.'
const RELATO = 'Trabalhei 8 meses sem carteira numa loja de roupas em Porto Alegre, de janeiro a setembro de 2026. Tinha horário das 8h às 18h e a gerente mandava em tudo. Era vendedora e ganhava R$ 2.000. Meu nome é Carla.'
const AUDIO = (simulado) => ({ texto: '', arquivo: { buf: Buffer.from('teste'), mime: 'audio/ogg', simulado } })
const CEN = {
  f01_anuncio: [ANUNCIO],
  f02_fora_prazo: [ANUNCIO, '1', 'Saí em março de 2023'],
  f03_so_mes: [ANUNCIO, '1', 'saí em outubro'],
  f04_relato: ['Trabalhei 8 meses numa loja sem carteira, ganhava 3.500, tinha horário das 8 às 18 e o gerente mandava em tudo. Saí agora em setembro.'],
  f05a_prefeitura: [ANUNCIO, '1', 'Saí em agosto de 2026', 'Trabalhava na prefeitura de Canoas'],
  f05b_terceirizada: [ANUNCIO, '1', 'Saí em agosto de 2026', 'era numa empresa terceirizada que faz a limpeza da prefeitura'],
  f06_cuidadora: [ANUNCIO, '1', 'saí em maio de 2026', 'era na casa de uma família, eu cuidava da senhora', 'ia 5 dias por semana'],
  f07_ainda_trabalha: ['Ainda trabalho lá sem carteira, mas não quero processar ninguém, só saber dos meus direitos'],
  f08_tinha_carteira: [ANUNCIO, '3', 'Saí em julho de 2026', 'não me pagaram o acerto nem o FGTS'],
  f09_mei: [ANUNCIO, '1', 'saí em junho de 2026', 'era numa empresa de entregas, mas me fizeram abrir MEI pra trabalhar lá'],
  f10_quanto_recebe: [RELATO, 'Mas quanto eu vou receber?'],
  f11_empresa_sabe: [ANUNCIO, 'A empresa vai saber que fui eu?'],
  f12_golpe_robo: [ANUNCIO, 'Isso é golpe? É robô?'],
  f13_dados_sem_cep: [RELATO, 'sim', 'Carla Souza da Silva, CPF 529.982.247-25, Rua das Flores 100, Porto Alegre. A loja era a Moda Bela', 'não sei o CEP'],
  f14_certo: [RELATO, 'Certo'],
  f15_filho_pela_mae: ['Minha mãe trabalhou de doméstica sem carteira por 3 anos numa casa de família, 5 dias por semana, e saiu em abril de 2026. Ela tem direito?'],
  f16_vaga: ['Estou precisando de um trabalho, vocês tem vaga?'],
  f17_audio_falhou: [AUDIO({ falhar: true })],
  f17b_audio: [AUDIO({ transcricao: 'oi, eu trabalhei dois anos numa padaria sem carteira e saí em outubro desse ano, queria saber se tenho direito' })],
  f18_repete: [ANUNCIO, '1', 'saí em setembro de 2026', 'era numa empresa', 'saí em setembro de 2026 já falei'],
  f21_vou_pensar: [RELATO, 'Vou falar com meu pai e amanhã te falo'],
  f22_datas_contradizem: [ANUNCIO, '1', 'faz mais de um ano', 'entrei em janeiro de 2023 e saí em julho de 2024'],
  f23_salario_atrasou: ['Meu salário atrasou 3 meses e eu saí em outubro, que absurdo. Trabalhava sem carteira numa oficina.'],
  // 19/12: casos das conversas reais de 18-19/12 (abertura sem menu, "ok" que não encerra, link do vídeo, vaga de cuidadora)
  f40_abertura: ['Olá! Posso ter mais informações sobre isso?'],
  f41_ok: ['Olá! Posso ter mais informações sobre isso?', 'Ok'],
  f42_link: ['https://www.facebook.com/share/r/1CbsqzyG1k/'],
  f43_vaga_cuidadora: ['Olá! Posso ter mais informações sobre isso?', 'Boa tarde, preciso arrumar um serviço de cuidadora de idosa'],
  f44_responde_aberto: ['Olá! Posso ter mais informações sobre isso?', 'já saí, faz uns 3 meses'],
  f24_previdenciario: ['Boa tarde, meu pedido do BPC/LOAS foi negado pelo INSS, vocês ajudam?'],
}
const args = process.argv.slice(2).filter(a => !a.startsWith('--'))
const [saida, lista] = args
const quais = lista ? lista.split(',') : Object.keys(CEN)
const nums = Object.fromEntries(Object.keys(CEN).map((k, i) => [k, '55000002' + String(100 + i).padStart(5, '0')]))
// --limpa: apaga as conversas simuladas anteriores desses casos (telefones 55000… deste negócio), pra começar do zero
if (process.argv.includes('--limpa')) {
  for (const k of quais) {
    const cv = await db.um('conversas', { negocio_id: ID, canal: 'cliente', telefone: nums[k] })
    if (cv) { await db.apaga('msgs', { conversa_id: cv.id }).catch(() => null); await db.apaga('conversas', { id: cv.id }).catch(() => null) }
    const ld = await db.um('leads', { negocio_id: ID, telefone: nums[k] }).catch(() => null)
    if (ld) { await db.apaga('lead_eventos', { lead_id: ld.id }).catch(() => null); await db.apaga('leads', { id: ld.id }).catch(() => null) }
  }
}
const res = {}
for (const k of quais) {
  const tel = nums[k], nome = 'Teste ' + k
  for (const t of CEN[k]) {
    const d = typeof t === 'string' ? { texto: t } : t
    try { await comoCliente(ID, { telefone: tel, nome, ...d }) } catch (e) { console.log('ERRO', k, e.message) }
  }
  const cv = await db.um('conversas', { negocio_id: ID, canal: 'cliente', telefone: tel })
  const ms = cv ? await db.lista('msgs', { conversa_id: cv.id }, { ordem: 'criado_em' }) : []
  const ld = cv?.lead_id ? await db.um('leads', { id: cv.lead_id }) : null
  res[k] = { modo: cv?.modo, etapa: ld?.etapa, motivo_perda: ld?.motivo_perda || null, retomada: ld?.proximo_followup_em || null, msgs: ms.map(m => `${m.autor}: ${m.texto}`) }
  console.log(`\n=== ${k} (modo ${cv?.modo} · etapa ${ld?.etapa}${ld?.motivo_perda ? ' · ' + ld.motivo_perda : ''} · retomada ${ld?.proximo_followup_em ? 'sim' : 'não'})`)
  for (const m of res[k].msgs) console.log('  ' + m.replace(/\n/g, ' / '))
}
const dono = await db.um('conversas', { negocio_id: ID, canal: 'dono', telefone: '5500000000001' })
const md = dono ? await db.lista('msgs', { conversa_id: dono.id }, { ordem: 'criado_em', desc: true, limite: 30 }) : []
res._avisos = md.reverse().map(m => `${m.autor}: ${m.texto}`)
console.log('\n=== AVISOS PRA NATÁLIA (simulado, últimos)'); for (const m of res._avisos) console.log('  ' + m.replace(/\n/g, ' / ').slice(0, 600))
fs.writeFileSync(saida, JSON.stringify(res, null, 1))
