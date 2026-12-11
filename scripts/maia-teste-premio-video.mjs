// Maia: teste do PRÊMIO DA VEZ EM VÍDEO (11/12, lib/maia/premio-video.ts), de ponta a ponta, em modo simulado.
// Banco em arquivo (MAIA_LOCAL=1), avisos pro Guto só no console (MAIA_SEM_AVISO=1), telefone da loja de simulação (55000...):
// nada vai pro WhatsApp nem pra Meta. O cadastro é o do Zart (lido do banco da Maia só pra leitura) e os concursos são os de
// verdade da Caixa, agora. Passos:
//   1) a rotina das 8h de hoje (a escolha com o corte, o prazo e a mensagem pro Guto)
//   2) o Guto responde 1 → a mensagem pra loja
//   3) a loja aperta "Sim, quero anunciar" → o roteiro
//   4) chega o vídeo → peça + tarefa da oficina (variante 'premio', selo 18+)
//   5) a oficina devolve (VIDEO_PRONTO=<mp4> usa um vídeo já feito; sem ele, usa o próprio vídeo de teste) → o anúncio que seria criado
// Uso: node scripts/maia-teste-premio-video.mjs [quando=AAAA-MM-DDTHH:MM] (padrão: hoje às 08:00 de Brasília)
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { createJiti } from 'jiti'
const RAIZ = path.resolve(import.meta.dirname, '..')
process.chdir(RAIZ)
const arqEnv = [path.join(RAIZ, '.env.local'), 'C:/carreiranodigital/.env.local'].find(f => fs.existsSync(f))
const env = Object.fromEntries(fs.readFileSync(arqEnv, 'utf8').split(/\r?\n/).filter(l => /^[A-Z_0-9]+=/.test(l)).map(l => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, '')] }))
const [zart] = await (await fetch(env.MAIA_SUPABASE_URL + '/rest/v1/maia_negocios?id=eq.fb0da70b-b512-45bc-9429-7016384f48e6&select=*', { headers: { apikey: env.MAIA_SUPABASE_SERVICE_KEY, Authorization: 'Bearer ' + env.MAIA_SUPABASE_SERVICE_KEY } })).json()
const PASTA = '.maia-teste/premio-video'
process.env.MAIA_LOCAL = '1'; process.env.MAIA_LOCAL_PASTA = PASTA; process.env.MAIA_SEM_AVISO = '1'
delete process.env.MAIA_META_REAL
fs.rmSync(path.join(RAIZ, PASTA), { recursive: true, force: true })
const jiti = createJiti(import.meta.url, { alias: { '@': RAIZ }, interopDefault: true })
const { maiaDb: db } = await jiti.import(path.join(RAIZ, 'lib/maia/db.ts'))
const P = await jiti.import(path.join(RAIZ, 'lib/maia/premio-video.ts'))
const { rotinaPremioDaVez } = await jiti.import(path.join(RAIZ, 'lib/maia/premio-da-vez.ts'))
const { recebeDoDono } = await jiti.import(path.join(RAIZ, 'lib/maia/dono.ts'))
const { oficinaEntregou } = await jiti.import(path.join(RAIZ, 'lib/maia/pecas.ts'))

const quando = (process.argv.find(a => a.startsWith('quando=')) || '').slice(7) || new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10) + 'T08:00'
const agora = new Date(quando + ':00-03:00')
const linha = t => console.log('\n' + '='.repeat(100) + '\n' + t + '\n' + '='.repeat(100))

// o cadastro do Zart sem nenhum número de verdade, com a configuração do modo vídeo (a do scripts/_premio-video-liga.mjs) e seco
const meta = { ...zart.meta }; delete meta.wa; delete meta.operacao; delete meta.numeros_da_equipe; delete meta.whatsapp_conferido
const excluir = meta.premio_da_vez?.excluir || []
meta.premio_da_vez = { ...meta.premio_da_vez, ligado: true, seco: true, modo: 'video', jogos: ['megasena', 'maismilionaria', 'timemania', 'duplasena'].filter(j => !excluir.includes(j)), excluir, corte: { razao: 2, percentil: 0.85 }, verba_dia: 15, min_horas: 44, dias: 4, min_anuncio: 12 }
const DONO = '5500077770001'
const neg = await db.insere('negocios', { nome: zart.nome, nicho: zart.nicho, cidade: zart.cidade, status: 'ativo', plano: zart.plano, marca: zart.marca, meta, contexto: zart.contexto, dono_nome: zart.dono_nome, dono_whatsapp: DONO })
const msgsDaLoja = async (desde) => (await db.lista('msgs', { negocio_id: neg.id }, { ordem: 'criado_em' })).filter(m => m.autor === 'maia' && m.criado_em > desde)

linha(`1) A ROTINA DAS ${quando.slice(11)} DE ${quando.slice(8, 10)}/${quando.slice(5, 7)} (concursos reais da Caixa agora). Excluídos no cadastro: ${excluir.join(', ') || 'nenhum'}`)
const [r1] = await rotinaPremioDaVez(agora, { negocio_id: neg.id })
const ev0 = (await db.lista('eventos', { negocio_id: neg.id, tipo: 'premio_video' }))[0]
const esc = await P.escolheVideo(neg, agora)
console.log('Candidatos (jogo, prêmio, vezes o normal, % dos últimos 2 anos, nota):')
for (const c of esc.todos) console.log(`  - ${c.nome} ${c.concurso}: R$ ${(c.estimado / 1e6).toFixed(1)} mi, ${c.razao}x (normal ${(c.mediana / 1e6).toFixed(1)} mi), ${Math.round(c.percentil * 100)}%, nota ${c.nota}, sorteio ${c.janela.sorteio}`)
console.log('Abaixo do corte / sem tempo:', JSON.stringify(esc.abaixo))
console.log('Fora:', esc.fora.map(f => `${f.jogo} (${f.motivo})`).join('; '))
if (!ev0) { console.log('\nNenhuma sugestão hoje:', JSON.stringify(r1).slice(0, 400)); process.exit(0) }
console.log(`\nEscolhido: ${ev0.detalhe.jogo} ${ev0.detalhe.concurso}. Prazo do vídeo: ${ev0.detalhe.prazo.prazo} (${ev0.detalhe.prazo.ideal ? '36 h de anúncio' : 'limite real, ~' + ev0.detalhe.prazo.horas_anuncio + ' h de anúncio'}); anúncio até ${ev0.detalhe.janela.fim}`)
linha('MENSAGEM 1: PRO GUTO (WhatsApp da Maia)')
console.log('Maia · prêmio da vez em vídeo\n' + P.mensagemGuto(neg, ev0.detalhe))

linha('2) O GUTO RESPONDE "1" (08:30)')
const hora = (h) => P.usaRelogio(() => Date.parse(quando.slice(0, 10) + 'T' + h + ':00-03:00'))
hora('08:30')
let t0 = new Date().toISOString()
await P.respostaDoGuto({ from: '0' }, '1', { pula_fone: true })
const m2 = await msgsDaLoja(t0)
linha('MENSAGEM 2: PRA LOTÉRICA (conversa da operação, com os botões)')
for (const m of m2) console.log(m.texto)

linha('3) A LOTÉRICA APERTA "Sim, quero anunciar" (09:10)')
hora('09:10')
t0 = new Date().toISOString()
const ev1 = (await db.lista('eventos', { negocio_id: neg.id, tipo: 'premio_video' }))[0]
await recebeDoDono(neg, { id: 'wamid-teste-botao', from: DONO, type: 'interactive', interactive: { type: 'button_reply', button_reply: { id: `premiov:${ev1.id}:sim`, title: 'Sim, quero anunciar' } } }, 'Rodrigo')
linha('MENSAGEM 3: O ROTEIRO (pra lotérica)')
for (const m of await msgsDaLoja(t0)) console.log(m.texto)

linha('4) CHEGA O VÍDEO DA LOTÉRICA (14:00)')
hora('14:00')
// um vídeo de teste (cor + som), feito com o ffmpeg do computador
const tmp = path.join(RAIZ, PASTA, 'video-da-loja.mp4')
fs.mkdirSync(path.dirname(tmp), { recursive: true })
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=0x336699:s=720x1280:d=3', '-f', 'lavfi', '-i', 'sine=f=440:d=3', '-shortest', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', tmp])
t0 = new Date().toISOString()
const rv = await recebeDoDono(neg, { id: 'wamid-teste-video', from: DONO, type: 'video', video: { id: 'x', mime_type: 'video/mp4' } }, 'Rodrigo', { buf: fs.readFileSync(tmp), mime: 'video/mp4' })
console.log('Resultado:', JSON.stringify(rv?.premio_video))
for (const m of await msgsDaLoja(t0)) console.log('Pra loja:', m.texto)
const tarefa = (await db.lista('tarefas', { negocio_id: neg.id }))[0]
const peca = tarefa && await db.um('pecas', { id: tarefa.peca_id })
console.log('Tarefa da oficina:', JSON.stringify({ tipo: tarefa?.tipo, status: tarefa?.status, dados: tarefa?.dados }))
console.log('Peça:', JSON.stringify({ tipo: peca?.tipo, status: peca?.status, titulo: peca?.titulo, gancho: peca?.gancho, cta: peca?.cta, texto: peca?.texto }))

linha('5) A OFICINA DEVOLVE O VÍDEO PRONTO → O ANÚNCIO QUE SERIA CRIADO (seco: sem chamar a Meta)')
const pronto = process.env.VIDEO_PRONTO && fs.existsSync(process.env.VIDEO_PRONTO) ? process.env.VIDEO_PRONTO : tmp
hora('14:20')
t0 = new Date().toISOString()
await oficinaEntregou(tarefa, { buf: fs.readFileSync(pronto), mime: 'video/mp4' })
const evF = await db.um('eventos', { id: ev1.id })
console.log('Status:', evF.detalhe.status)
for (const m of await msgsDaLoja(t0)) console.log('Pra loja:', m.texto)
const c = { ...evF.detalhe.candidato }
const { janelaDoAnuncio, publicaPremio } = await jiti.import(path.join(RAIZ, 'lib/maia/premio-da-vez.ts'))
c.janela = janelaDoAnuncio(neg, c.dataSorteio, agora)
const anuncio = await publicaPremio(neg, c, [], { video: { caminho: evF.detalhe.video_final, legendado: true }, seco: true })
console.log(JSON.stringify(anuncio, null, 2))
console.log('\nHistórico do evento:'); for (const h of evF.detalhe.historico) console.log(`  ${h.em.slice(11, 19)} ${h.o}`)
