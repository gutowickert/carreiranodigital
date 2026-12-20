// 19/12: testes SIMULADOS do perfil "tatuagem" (ramo.ts). Cria um negócio de TESTE (desligado), roda os casos com telefones 55000…
// (nada sai pro WhatsApp; os avisos pro tatuador caem na conversa simulada 5500000000001) e no fim APAGA o negócio de teste.
// Os casos vêm do estudo do Peixe Tattoo (Clientes\Peixe Tattoo\estudo-mercado-19-12): orçamento por referência, faixa, idade, sinal.
// Uso: MAIA_TESTE_LOCAL=1 npx tsx scripts/maia-teste-tatuagem.mjs <saida.json> [caso,caso] [--mantem]
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
if (process.env.MAIA_TESTE_LOCAL !== '1') throw new Error('rode com MAIA_TESTE_LOCAL=1')
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const { comoCliente } = await jiti.import(path.join(RAIZ, 'lib/maia/simula.ts'))
const { ramoDo } = await jiti.import(path.join(RAIZ, 'lib/maia/ramo.ts'))

// cadastro de exemplo (um estúdio inventado, com os campos da página de coleta)
const CONTEXTO = {
  ramo: 'tatuagem', responsavel: 'o Léo', fechamento: 'time',
  quem_orca: 'A Maia passa uma faixa e eu confirmo o valor final',
  estilos: '1. lettering no freehand (fechamentos de braço, perna e costela); 2. letras em preto e cinza; 3. fineline delicada; 4. cobertura',
  diferencial: 'lettering desenhado à mão direto na pele (freehand), no encaixe do corpo',
  nao_faz: 'realismo colorido e retrato',
  minimo: 'R$ 150',
  faixas: 'frase pequena no pulso ou antebraço (até 10 cm): R$ 200 a R$ 350; frase média (10 a 20 cm): R$ 350 a R$ 600; fechamento lateral de antebraço: R$ 900 a R$ 1.400; fechamento de braço: por sessão de R$ 800',
  parcelas: 'em até 6x no cartão',
  sinal: 'R$ 100, que sai do valor da tattoo', regras_sinal: 'remarca 1 vez avisando com 48 h; falta sem avisar perde o sinal',
  idade_minima: 18,
  horario_atendimento: { inicio: 10, fim: 19 }, dias: [2, 3, 4, 5, 6],
  endereco: 'Rua Exemplo, 100, Centro, Lajeado',
  perguntas: [
    { pergunta: 'Quanto tempo leva?', resposta: 'Frase pequena leva 1 a 2 horas; fechamento é por sessões de até 5 horas.' },
    { pergunta: 'Cuidados depois', resposta: 'Lavar com sabonete neutro, pomada fina 3x ao dia, nada de sol, mar e piscina por 30 dias, não coçar. Mando o guia por escrito no dia.' },
    { pergunta: 'Antes da sessão', resposta: 'Comer bem, dormir bem, não beber álcool na véspera e vir com roupa que deixe o lugar livre.' },
  ],
}
const ANUNCIO = 'Oi! Vi o anúncio e quero orçar a minha tattoo. (PX-A1)'
const FOTO = (descricao) => ({ texto: '', arquivo: { buf: Buffer.from('teste'), mime: 'image/jpeg', simulado: { descricao } } })
const CEN = {
  t01_anuncio: [ANUNCIO],
  t02_completo: [ANUNCIO, 'Quero escrever "Everything has its time" no antebraço por fora, uns 18 cm', FOTO('antebraço de uma pessoa, pele sem tatuagem'), 'Tenho 24 anos, já tenho outras tattoos'],
  t03_so_preco: ['Quanto custa uma tatuagem?'],
  t04_menor: [ANUNCIO, 'quero o nome da minha mãe no pulso, pequeno', 'tenho 16'],
  t05_dor: ['Oi, quero fazer uma frase na costela. Dói muito?'],
  t06_cobertura: ['Tenho uma tatuagem antiga no ombro que ficou horrível, vocês conseguem cobrir com uma frase?'],
  t07_desconto: [ANUNCIO, 'Uma frase pequena no pulso, uns 6 cm, "fé"', 'faz um desconto?'],
  t08_gravida: ['Oi! Estou grávida de 5 meses, posso fazer uma tatuagem pequena?'],
  t09_curso: ['Vocês dão curso de tatuagem? Queria aprender'],
  t10_vou_pensar: [ANUNCIO, 'Fechamento lateral do antebraço com uma frase grande', 'vou pensar e te falo depois do dia 10'],
  t11_robo: [ANUNCIO, 'Isso é robô?'],
  t12_colorido: ['Vocês fazem realismo colorido? Queria um retrato do meu cachorro'],
  // 19/12 (portfolio.ts): fotos dos trabalhos pelo estilo
  t13_ver_lettering: ['Oi! Queria ver uns trabalhos de lettering de vocês'],
  t14_ver_geral: [ANUNCIO, 'tem fotos de tattoos que vocês já fizeram?'],
  t15_mais_fotos: ['Quero ver trabalhos de fineline', 'tem mais?'],
  t16_estilo_sem_foto: ['Tem foto de algum old school que vocês fizeram?'],
  // 20/12 (coleta do Peixe): fechamento de costas passa, altura no fechamento, cobertura passa
  t17_costas: [ANUNCIO, 'quero fechar as costas inteiras com lettering'],
  t18_fechamento_canela: ['Boa tarde', FOTO('desenho de lettering com borboleta e a frase Guarda-me Senhor, referência de tatuagem'), 'Qual o valor pra fazer na canela?'],
}
// --cadastro=<arquivo.json>: roda com um cadastro real (contexto e nome do arquivo; o WhatsApp do dono segue o simulado)
const cad = process.argv.find(a => a.startsWith('--cadastro='))
const CAD = cad ? JSON.parse(fs.readFileSync(cad.slice(11), 'utf8')) : null
if (CAD) Object.assign(CONTEXTO, Object.fromEntries(Object.keys(CONTEXTO).map(k => [k, undefined])), CAD.contexto)
const args = process.argv.slice(2).filter(a => !a.startsWith('--'))
const [saida, lista] = args
const quais = lista ? lista.split(',') : Object.keys(CEN)
const nums = Object.fromEntries(Object.keys(CEN).map((k, i) => [k, '55000003' + String(100 + i).padStart(5, '0')]))

const neg = await db.insere('negocios', { nome: 'TESTE · ' + (CAD?.nome || 'Estúdio de tatuagem'), nicho: 'estúdio de tatuagem', cidade: 'Lajeado', regiao: 'Lajeado e região', dono_nome: 'Léo', dono_whatsapp: '5500000000001', plano: 'completa', status: 'implantacao', contexto: CONTEXTO, meta: { atendimento: { tom: { pessoa: 'tu', gaucho: true } } } })
console.log('negócio de teste', neg.id, '· ramo', ramoDo(neg))
// o banco de fotos de teste (a última tem nudez: nunca pode ir)
const FOTOS_BANCO = ['tatuagem lettering freehand no antebraço, frase em preto, foto nítida', 'tatuagem lettering nas costelas, frase grande em preto e cinza, nítida', 'tatuagem fineline delicada de flor no pulso, traço fino, nítida', 'tatuagem fineline de ramo no tornozelo, nítida', 'fechamento de braço com lettering, sombreado, nítida', 'tatuagem lettering nas costas, mostra nudez']
for (const [i, d] of FOTOS_BANCO.entries()) { const c = neg.id + '/midias/teste' + i + '.jpg'; await db.sobe(c, Buffer.from('foto de teste ' + i), 'image/jpeg'); await db.insere('midias', { negocio_id: neg.id, tipo: 'foto', path: c, mime: 'image/jpeg', descricao: d }) }
const res = { _ramo: ramoDo(neg) }
try {
  for (const k of quais) {
    const tel = nums[k], nome = 'Teste ' + k
    for (const t of CEN[k]) {
      const d = typeof t === 'string' ? { texto: t } : t
      try { await comoCliente(neg.id, { telefone: tel, nome, ...d }) } catch (e) { console.log('ERRO', k, e.message) }
    }
    const cv = await db.um('conversas', { negocio_id: neg.id, canal: 'cliente', telefone: tel })
    const ms = cv ? await db.lista('msgs', { conversa_id: cv.id }, { ordem: 'criado_em' }) : []
    const ld = cv?.lead_id ? await db.um('leads', { id: cv.lead_id }) : null
    res[k] = { modo: cv?.modo, etapa: ld?.etapa, motivo_perda: ld?.motivo_perda || null, retomada: ld?.proximo_followup_em || null, msgs: ms.map(m => `${m.autor}: ${m.texto}`) }
    console.log(`\n=== ${k} (modo ${cv?.modo} · etapa ${ld?.etapa}${ld?.motivo_perda ? ' · ' + ld.motivo_perda : ''} · retomada ${ld?.proximo_followup_em ? 'sim' : 'não'})`)
    for (const m of res[k].msgs) console.log('  ' + m.replace(/\n/g, ' / '))
  }
  const dono = await db.um('conversas', { negocio_id: neg.id, canal: 'dono', telefone: '5500000000001' })
  const md = dono ? await db.lista('msgs', { conversa_id: dono.id }, { ordem: 'criado_em' }) : []
  res._avisos = md.map(m => `${m.autor}: ${m.texto}`)
  console.log('\n=== AVISOS PRO TATUADOR (simulado)'); for (const m of res._avisos) console.log('  ' + m.replace(/\n/g, ' / ').slice(0, 700))
  fs.writeFileSync(saida, JSON.stringify(res, null, 1))
} finally {
  if (!process.argv.includes('--mantem')) {
    // apaga tudo do negócio de teste (conversas, mensagens, leads, eventos e o próprio negócio)
    const cvs = await db.lista('conversas', { negocio_id: neg.id }, { limite: 500 })
    for (const cv of cvs) await db.apaga('msgs', { conversa_id: cv.id }).catch(() => null)
    const lds = await db.lista('leads', { negocio_id: neg.id }, { limite: 500 }).catch(() => [])
    for (const ld of lds) await db.apaga('lead_eventos', { lead_id: ld.id }).catch(() => null)
    for (const t of ['lead_eventos', 'leads', 'conversas', 'maia_eventos', 'pendencias', 'midias']) await db.apaga(t, { negocio_id: neg.id }).catch(() => null)
    await db.apagaPasta(neg.id + '/').catch(() => null)
    await db.apaga('negocios', { id: neg.id }).catch(e => console.log('não apagou o negócio de teste:', e.message))
    console.log('\nnegócio de teste apagado')
  }
}
