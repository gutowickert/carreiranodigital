// 18/12 (Guto: "desativa o de verde" + "sobe o vídeo novo também"): o vídeo "reta final" do Rodrigo (fotos dos 5 bolões com a voz
// dele dizendo cada preço, 31,8 s) entra na campanha de teste (R$ 10/dia) no lugar do verde "bolão ou jogo simples" (pausado). Verba não muda.
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const NEG = 'fb0da70b-b512-45bc-9429-7016384f48e6', TESTE = '06aa79fc-0888-4e04-bf90-c0a6cab9c2ac'
const ARQ = 'C:/Users/carre/Desktop/Clientes/Loterica do Zart/Videos 18-12/PRONTOS/reta-final-boloes-virada-9x16.mp4'
const agora = new Date().toISOString()
const post = async b => (await fetch('https://www.carreiranodigital.com/api/maia/operacao', { method: 'POST', headers: { 'content-type': 'application/json', 'x-senha': process.env.MAIA_PAINEL_SENHA }, body: JSON.stringify(b) })).json()
const cv = `${NEG}/pecas/${crypto.randomUUID()}-reta-final-boloes-virada.mp4`
await db.sobe(cv, fs.readFileSync(ARQ), 'video/mp4')
const pv = await db.insere('pecas', { negocio_id: NEG, tipo: 'anuncio_video', status: 'aprovada', titulo: 'Rodrigo · reta final · os 5 bolões da Virada (18/12)', gancho: 'Reta final da Mega da Virada: prêmio estimado de R$ 1 bilhão.',
  texto: 'O Rodrigo mostra as opções de bolão da Virada: de 10, 12, 15, 16 e 20 números, com cotas a partir de R$ 81. Bolão oficial da Caixa, com o bilhete registrado. Escolha a sua cota pelo WhatsApp. Lotérica do Zart, em Estrela/RS. Proibido para menores de 18 anos.',
  cta: 'Confira os bolões', midia_ids: [], arquivo_path: cv, versao: 1,
  nota_equipe: 'Vídeo do Rodrigo de 18/12 (Videos 18-12/PRONTOS/reta-final-boloes-virada-9x16.mp4, 31,8 s, legendado), pedido da Amanda. Subido em 18/12 na campanha de teste, no lugar do verde.', aprovado_equipe_por: 'Guto', aprovado_equipe_em: agora, aprovado_dono_em: agora })
console.log('peça vídeo', pv.id)
const r = await post({ acao: 'adicionar_na_campanha', campanha_id: TESTE, peca_ids: [pv.id], por: 'Guto' })
console.log('teste:', JSON.stringify({ ok: r.ok, erro: r.erro, adicionados: r.adicionados ?? r.dados?.adicionados, ads: (r.campanha || r.dados?.campanha)?.meta_ad_ids?.slice(-1) }))
