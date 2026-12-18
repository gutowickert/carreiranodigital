// 18/12 (Guto: "sobe os anúncios em imagem e vídeo do Zart, como fizemos, mantendo o orçamento"): os 3 anúncios em imagem
// das fotos novas da equipe (17/12) entram na campanha principal (R$ 30/dia) e o vídeo "Bolão ou jogo simples?" (Rodrigo,
// 17/12, 49 s) na de teste (R$ 10/dia). Verba não muda, nada é pausado.
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..'); process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = /^([A-Z_0-9]+)=(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const NEG = 'fb0da70b-b512-45bc-9429-7016384f48e6', PRINCIPAL = '787f4a62-0716-4bdf-9277-a604ab6f60bf', TESTE = '06aa79fc-0888-4e04-bf90-c0a6cab9c2ac'
const Z = 'C:/Users/carre/Desktop/Clientes/Loterica do Zart'
const agora = new Date().toISOString()
const post = async b => (await fetch('https://www.carreiranodigital.com/api/maia/operacao', { method: 'POST', headers: { 'content-type': 'application/json', 'x-senha': process.env.MAIA_PAINEL_SENHA }, body: JSON.stringify(b) })).json()
const FIM = ' Lotérica do Zart, em Estrela/RS. Proibido para menores de 18 anos.'
const IMGS = [
  { arq: 'zart-virada-1-equipe-4x5.png', titulo: 'Equipe de Natal · R$ 1 bilhão · cota R$ 40', gancho: 'Mega da Virada: prêmio estimado de R$ 1 bilhão.', texto: 'Bolão oficial da Caixa, com o bilhete registrado. Escolha sua cota pelo WhatsApp e a nossa equipe separa pra você. Cota a partir de R$ 40.' + FIM },
  { arq: 'zart-virada-2-cota-40-4x5.png', titulo: 'Atendentes com o cartaz · cota a partir de R$ 40', gancho: 'Bolão da Mega da Virada com cota a partir de R$ 40.', texto: 'Divida o jogo e o prêmio: bolão oficial da Caixa, prêmio estimado de R$ 1 bilhão. Garanta sua cota pelo WhatsApp, sem sair de casa.' + FIM },
  { arq: 'zart-virada-3-torcida-4x5.png', titulo: 'A torcida já começou · R$ 1 bilhão', gancho: 'A torcida pela Mega da Virada já começou.', texto: 'Prêmio estimado de R$ 1 bilhão. Escolha sua cota do bolão oficial e torça junto com a gente. Bolões a partir de R$ 40, pelo WhatsApp.' + FIM },
]
const ids = []
for (const a of IMGS) {
  const caminho = `${NEG}/pecas/${crypto.randomUUID()}-${a.arq}`
  await db.sobe(caminho, fs.readFileSync(`${Z}/Anuncios imagem 17-12/${a.arq}`), 'image/png')
  const p = await db.insere('pecas', { negocio_id: NEG, tipo: 'anuncio_imagem', status: 'aprovada', titulo: a.titulo, gancho: a.gancho, texto: a.texto, cta: 'Confira os bolões', arquivo_path: caminho,
    nota_equipe: 'Fotos novas da equipe de Natal (17/12), aprovado pelo Guto no chat em 18/12.', aprovado_equipe_por: 'Guto', aprovado_equipe_em: agora, aprovado_dono_em: agora })
  ids.push(p.id); console.log('peça imagem', p.id, a.titulo)
}
const r1 = await post({ acao: 'adicionar_na_campanha', campanha_id: PRINCIPAL, peca_ids: ids, por: 'Guto' })
console.log('principal:', JSON.stringify({ ok: r1.ok, erro: r1.erro, adicionados: r1.adicionados ?? r1.dados?.adicionados, ads: (r1.campanha || r1.dados?.campanha)?.meta_ad_ids?.slice(-3) }))
const cv = `${NEG}/pecas/${crypto.randomUUID()}-bolao-ou-jogo-simples.mp4`
await db.sobe(cv, fs.readFileSync(`${Z}/Videos 17-12/PRONTOS/bolao-ou-jogo-simples-9x16.mp4`), 'video/mp4')
const pv = await db.insere('pecas', { negocio_id: NEG, tipo: 'anuncio_video', status: 'aprovada', titulo: 'Rodrigo · bolão ou jogo simples? (17/12)', gancho: 'Bolão ou jogo simples? O Rodrigo mostra a diferença.',
  texto: 'No jogo simples você paga tudo sozinho. No bolão você divide o valor e o prêmio com mais pessoas, num jogo com mais números. Bolão oficial da Caixa da Mega da Virada, prêmio estimado de R$ 1 bilhão. Chame no WhatsApp e veja as cotas.' + FIM,
  cta: 'Confira os bolões', midia_ids: [], arquivo_path: cv, versao: 1,
  nota_equipe: 'Vídeo do Rodrigo de 17/12 (Videos 17-12/PRONTOS/bolao-ou-jogo-simples-9x16.mp4, 49 s, legendado). Subido em 18/12 na campanha de teste.', aprovado_equipe_por: 'Guto', aprovado_equipe_em: agora, aprovado_dono_em: agora })
console.log('peça vídeo', pv.id)
const r2 = await post({ acao: 'adicionar_na_campanha', campanha_id: TESTE, peca_ids: [pv.id], por: 'Guto' })
console.log('teste:', JSON.stringify({ ok: r2.ok, erro: r2.erro, adicionados: r2.adicionados ?? r2.dados?.adicionados, ads: (r2.campanha || r2.dados?.campanha)?.meta_ad_ids?.slice(-1) }))
