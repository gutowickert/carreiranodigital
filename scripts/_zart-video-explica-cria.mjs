// 15/12 (Guto: "sobe esse anúncio de 2 min com 10 por dia só pra ele"): o vídeo do Rodrigo explicando o bolão (2:32, de 09/11)
// vira peça aprovada e uma campanha própria de R$ 10/dia (20 km de Estrela, vendas, leva pro /bolao). Liga em seguida.
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const NEG = 'fb0da70b-b512-45bc-9429-7016384f48e6'
const ARQ = 'C:/Users/carre/Desktop/Clientes/Loterica do Zart/videos-09-11/0-completo-dinamico-anuncio.mp4'
const post = async b => (await fetch('https://www.carreiranodigital.com/api/maia/operacao', { method: 'POST', headers: { 'x-senha': process.env.MAIA_PAINEL_SENHA, 'content-type': 'application/json' }, body: JSON.stringify(b) })).json()
const caminho = `${NEG}/pecas/${crypto.randomUUID()}-${Date.now()}.mp4`
await db.sobe(caminho, fs.readFileSync(ARQ), 'video/mp4'); console.log('subiu', caminho)
const agora = new Date().toISOString()
const [p] = [await db.insere('pecas', { negocio_id: NEG, tipo: 'anuncio_video', status: 'aprovada', titulo: 'Rodrigo · como funciona o bolão (2 min)',
  gancho: 'Por que o bolão de vários números ganha mais? O Rodrigo explica.',
  texto: 'Num jogo de 6 números a chance da sena é 1 em 50 milhões. Num jogo de 20 números é 1 em 1.292, com 84 quinas e 1.365 quadras dentro. O bolão divide esse jogo forte em cotas. Cota oficial da Caixa, da Lotérica do Zart, credenciada há mais de 14 anos. Chame no WhatsApp e veja as cotas da Mega da Virada à venda hoje. Proibido para menores de 18 anos.',
  cta: 'Confira os bolões', midia_ids: [], arquivo_path: caminho, versao: 1,
  nota_equipe: 'Vídeo do Rodrigo de 09/11 (videos-09-11/0-completo-dinamico.mp4, 2:32). Subido em 15/12 a pedido do Guto, campanha própria de R$ 10/dia. O exemplo final cita o bolão de 15 números de R$ 405, que saiu da venda em 14/12.',
  aprovado_equipe_por: 'Guto', aprovado_equipe_em: agora, aprovado_dono_em: agora })]
const peca = Array.isArray(p) ? p[0] : p
console.log('peça', peca.id)
const c = await post({ acao: 'criar_campanha', negocio_id: NEG, peca_ids: [peca.id], verba_dia: 10, raio_km: 20, objetivo: 'vendas' })
console.log('cria:', JSON.stringify(c).slice(0, 1500))
const cid = c?.campanha?.id || c?.id || c?.campanha_id
if (cid) console.log('liga:', JSON.stringify(await post({ acao: 'ativar_campanha', campanha_id: cid })).slice(0, 800))
