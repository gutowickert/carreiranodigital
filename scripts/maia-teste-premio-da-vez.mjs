// Maia: teste do ANÚNCIO DO PRÊMIO DA VEZ (07/12, lib/maia/premio-da-vez.ts). Modo local: não toca no banco nem na Meta.
//   - busca os concursos REAIS de hoje na Caixa (com o espelho de reserva) e o histórico de 2 anos de cada jogo
//   - escolhe o top 3, calcula a janela, monta os 2 textos e as 4 imagens (layout A e B, feed e stories) com as fotos reais da loja
//   - simula a publicação (seco): mostra o que seria enviado pra Meta, sem chamar nada
// Uso: node scripts/maia-teste-premio-da-vez.mjs "<pasta das fotos do Zart>" "<pasta de saída>"
import fs from 'node:fs'
import path from 'node:path'
import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..')
const PASTA = '.maia-teste/premio-da-vez'
process.env.MAIA_LOCAL = '1'; process.env.MAIA_LOCAL_PASTA = PASTA; process.chdir(RAIZ)
delete process.env.MAIA_META_REAL
fs.rmSync(path.join(RAIZ, PASTA), { recursive: true, force: true })
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const P = await jiti.import(path.join(RAIZ, 'lib/maia/premio-da-vez.ts'))
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))

const ZART = process.argv[2] || 'C:/Users/carre/Desktop/Clientes/Loterica do Zart'
const SAIDA = process.argv[3] || path.join(ZART, 'Premio da vez 07-12')
fs.mkdirSync(SAIDA, { recursive: true })

// o cadastro do Zart (copiado do banco da Maia em 07/12, só o que importa aqui)
const neg = await db.insere('negocios', {
  nome: 'Lotérica do Zart', cidade: 'Estrela', nicho: 'lotérica', status: 'ativo', verba_dia: 30,
  contexto: { horario: 'Atendimento pelo WhatsApp: segunda a sexta, das 8h45 às 18h; sábado, das 8h45 às 12h; domingo fechado' },
  marca: { cores: { primaria: '#0B1F5C', secundaria: '#FF6A00' } },
  meta: { ad_account_id: 'act_1081810689065059', page_id: '576914989367654', pixel_site: '1747349172709353',
    anuncio: { site: 'https://lotericadozart.com.br/bolao/?utm_source=meta&utm_medium=pago&utm_campaign=maia-zart', objetivo: 'vendas' },
    premio_da_vez: { ligado: false, verba_dia: 15, campanha_base: '120251505286900484' } },
})
const agora = process.env.QUANDO ? new Date(process.env.QUANDO + ':00-03:00') : new Date()
const t0 = Date.now()
const esc = await P.escolhePremio(neg, agora)
console.log(`\nESCOLHA (${esc.agora}, ${Date.now() - t0} ms, lista de bolões hoje: ${esc.listaHoje ? 'sim' : 'não'})`)
for (const [i, c] of esc.top.entries()) console.log(`${i + 1}. nota ${c.nota} · ${c.porque}\n   janela: ${c.janela.inicio} → ${c.janela.fim} (${c.janela.horas} h; fim = ${c.janela.motivo})`)
console.log('\nTodos:', esc.todos.map(c => `${c.nome} ${c.nota}`).join(' | '))
console.log('Fora:', esc.fora.map(f => `${f.jogo}: ${f.motivo}`).join(' | '))
console.log('Bases:', JSON.stringify(esc.bases))
console.log('Avisos:', esc.avisos)
const p = esc.top[0]
if (!p) process.exit(0)
const tx = P.textosDoAnuncio(neg, p)
console.log('\nTEXTOS', JSON.stringify(tx, null, 1))

const foto = f => fs.readFileSync(path.join(ZART, f))
const logo = 'data:image/png;base64,' + fs.readFileSync(path.join(ZART, 'site/material/logo-fundo-escuro.png')).toString('base64')
const fotos = [{ buf: foto('site/material/fachada-loterica.jpg'), layout: 'fachada', posicao: 'centre' }, { buf: foto('site/material/equipe-balcao-guiches.jpg'), layout: 'balcao', posicao: 'north' }]
// as prévias: o 1º colocado e também o 2º e o 3º (pra ver as cores dos outros jogos)
for (const [i, c] of esc.top.entries()) {
  const imgs = await P.geraImagens(neg, c, fotos, { logo })
  for (const im of imgs) {
    const nome = `${i + 1}-${c.api}-${c.concurso}-layout${im.layout}-${im.formato === 'feed' ? '1080x1350' : '1080x1920'}.png`
    fs.writeFileSync(path.join(SAIDA, nome), im.png)
    console.log('salvo', nome, Math.round(im.png.length / 1024) + ' KB')
  }
}
const imagens = (await P.geraImagens(neg, p, fotos, { logo })).map(im => ({ layout: im.layout, formato: im.formato, caminho: `${neg.id}/premio-da-vez/${im.layout}-${im.formato}.png` }))
const pub = await P.publicaPremio(neg, p, imagens, { seco: true })
console.log('\nPUBLICAÇÃO (seco)', JSON.stringify(pub, null, 1))
fs.writeFileSync(path.join(SAIDA, 'simulacao.json'), JSON.stringify({ escolha: esc, textos: tx, publicacao: pub }, null, 1))
