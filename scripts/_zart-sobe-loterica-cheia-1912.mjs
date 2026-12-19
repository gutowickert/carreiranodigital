// 19/12 (Guto: "pode aplicar"): o vídeo "reta final, lotérica cheia" do Rodrigo (5 takes, 41,5 s) entra na campanha PRINCIPAL
// (R$ 30/dia), no lugar da imagem Equipe de Natal (pausada). Verba não muda. (a variável TESTE aqui aponta pra principal)
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const NEG = 'fb0da70b-b512-45bc-9429-7016384f48e6', TESTE = '787f4a62-0716-4bdf-9277-a604ab6f60bf'
const ARQ = 'C:/Users/carre/Desktop/Clientes/Loterica do Zart/Videos 19-12/PRONTOS/reta-final-loterica-cheia-9x16.mp4'
const agora = new Date().toISOString()
const post = async b => (await fetch('https://www.carreiranodigital.com/api/maia/operacao', { method: 'POST', headers: { 'content-type': 'application/json', 'x-senha': process.env.MAIA_PAINEL_SENHA }, body: JSON.stringify(b) })).json()
const cv = `${NEG}/pecas/${crypto.randomUUID()}-reta-final-loterica-cheia.mp4`
await db.sobe(cv, fs.readFileSync(ARQ), 'video/mp4')
const pv = await db.insere('pecas', { negocio_id: NEG, tipo: 'anuncio_video', status: 'aprovada', titulo: 'Rodrigo · reta final · lotérica cheia (19/12)', gancho: 'Reta final da Mega da Virada: prêmio estimado de R$ 1 bilhão.',
  texto: 'O Rodrigo mostra as opções de bolão da Virada: de 15, 16 e 20 números, com a lotérica cheia na reta final. Bolão oficial da Caixa, com o bilhete registrado. Escolha a sua cota pelo WhatsApp. Lotérica do Zart, em Estrela/RS. Proibido para menores de 18 anos.',
  cta: 'Confira os bolões', midia_ids: [], arquivo_path: cv, versao: 1,
  nota_equipe: 'Vídeo do Rodrigo de 18/12 (Videos 19-12/PRONTOS/reta-final-loterica-cheia-9x16.mp4, 31,8 s, legendado), pedido da Amanda. Subido em 18/12 na campanha de teste, no lugar do verde.', aprovado_equipe_por: 'Guto', aprovado_equipe_em: agora, aprovado_dono_em: agora })
console.log('peça vídeo', pv.id)
const r = await post({ acao: 'adicionar_na_campanha', campanha_id: TESTE, peca_ids: [pv.id], por: 'Guto' })
console.log('teste:', JSON.stringify({ ok: r.ok, erro: r.erro, adicionados: r.adicionados ?? r.dados?.adicionados, ads: (r.campanha || r.dados?.campanha)?.meta_ad_ids?.slice(-1) }))
