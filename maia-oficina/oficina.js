// A OFICINA da Maia: pergunta a fila do sistema a cada 5 s, pega a tarefa (arte ou vídeo), baixa a foto/vídeo do dono,
// faz o arquivo e devolve. Também tem os modos de teste, que não falam com a fila.
//   node oficina.js                    → fica rodando (laço)
//   node oficina.js --uma-vez          → pega uma tarefa só (se tiver) e sai
//   node oficina.js --teste-arte  <foto>  "<gancho>" "<cta>" "<nome>"   → grava em saida/
//   node oficina.js --teste-video <video> "<gancho>" "<cta>" "<nome>"   → grava em saida/
//   13/11: node oficina.js --teste-locucao --audio <locução.mp3> [--palavras <palavras.json>] <take1> <take2> ... "<gancho>" "<cta>" "<nome>"
//          node oficina.js --teste-carrossel --slides <slides.json> "<cta>" "<nome>"     (slides.json: [{foto, texto, apoio, estilo}])
// Opcional nos testes: --marca '{"cores":{"primaria":"#0b3d91","secundaria":"#f5a623"}}'  --logo <arquivo>  --id <id da peça>
const { P, fs, path, ff, sonda, COR_HDR, dataUri, mimeDoArquivo } = require('./comum')
const { gerarArte } = require('./arte')
const { editarVideo, editarLocucao } = require('./video')
const { gerarCarrossel } = require('./carrossel')

const URL_BASE = () => (process.env.MAIA_URL || '').replace(/\/+$/, '')
const CHAVE = () => process.env.MAIA_OFICINA_CHAVE || ''
const hora = () => new Date().toLocaleTimeString('pt-BR')
const log = (...a) => console.log(`[${hora()}]`, ...a)

// link relativo (modo local: "/api/maia/arquivo?p=...") ganha o endereço do sistema na frente
const absoluto = u => !u ? null : /^https?:\/\//i.test(u) ? u : URL_BASE() + (u.startsWith('/') ? '' : '/') + u

// 08/11: "fetch failed" depois de um trabalho longo (o vídeo leva uns segundos) é a conexão antiga que o servidor já fechou
// (o Node reaproveita a conexão). Tenta de novo, até 3 vezes, antes de dar erro
async function tenta(url, opts) {
  for (let i = 1; ; i++) {
    try { return await fetch(url, opts) } catch (e) { if (i >= 3) throw e; log(`  (a conexão caiu: ${e.message}; tentando de novo)`); await new Promise(r => setTimeout(r, 800 * i)) }
  }
}

async function baixa(url, destinoSemExt, mimeSugerido) {
  const r = await fetch(absoluto(url), { headers: { 'x-chave': CHAVE() } })
  if (!r.ok) throw new Error(`não consegui baixar a mídia (${r.status})`)
  const mime = (r.headers.get('content-type') || mimeSugerido || '').split(';')[0].trim()
  const ext = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/heic': '.heic', 'image/heif': '.heic', 'video/mp4': '.mp4', 'video/quicktime': '.mov', 'video/webm': '.webm', 'image/svg+xml': '.svg', 'audio/mpeg': '.mp3' }[mime]
    || (mimeSugerido && { 'image/jpeg': '.jpg', 'image/png': '.png', 'video/mp4': '.mp4', 'video/quicktime': '.mov', 'audio/mpeg': '.mp3' }[mimeSugerido]) || '.bin'
  const arq = destinoSemExt + ext
  fs.writeFileSync(arq, Buffer.from(await r.arrayBuffer()))
  return { arq, mime }
}

async function logoComoDataUri(url, pasta) {
  if (!url) return null
  try {
    const { arq, mime } = await baixa(url, path.join(pasta, 'logo'), 'image/png')
    const m = mimeDoArquivo(arq) || mime
    return m.startsWith('image/') ? dataUri(fs.readFileSync(arq), m) : null
  } catch (e) { log('  (logo não baixou, segue sem: ' + e.message + ')'); return null }
}

// ── uma tarefa da fila
async function fazTarefa(job, navegador) {
  const { tarefa, peca, negocio, midia } = job
  const pasta = P('trabalho', String(tarefa.id).replace(/[^\w-]+/g, '_'))
  fs.mkdirSync(pasta, { recursive: true })
  try {
    // 13/11 (analise.js): a imagem da análise de 2 em 2 dias pro dono (tarefa 'relatorio')
    if (tarefa.tipo === 'relatorio') { await require('./analise').fazTarefaAnalise(job, { pasta, baixa, devolve, tenta, absoluto, log, logoComoDataUri }); log('  entregue ✔'); return }
    if (!peca) throw new Error('a tarefa veio sem a peça')
    const neg = negocio || {}
    const marca = neg.marca || {}
    const logo = await logoComoDataUri(marca.logo_url, pasta)
    // 08/11 (teste completo): o texto do anúncio vai pro vídeo (texto na tela quando não tem fala); layout e preço vêm da fila
    const base = { gancho: peca.gancho || '', cta: peca.cta || '', texto: peca.texto || '', nome: neg.nome || '', marca, logo, chave: peca.id, navegador, layout: tarefa.layout || null, preco: tarefa.preco || null }
    if (tarefa.ajuste) log('  pedido de ajuste: ' + String(tarefa.ajuste).slice(0, 200) + ' (a versão nova troca o layout)')
    let saida, mime, duracao = 0
    // 13/11: carrossel = um JPG por slide, cada um com o seu link de envio; devolve {tarefa_id, caminhos} na ordem
    if (tarefa.variante === 'carrossel') {
      const slides = []
      for (let i = 0; i < (job.slides || []).length; i++) {
        const s = job.slides[i]
        const foto = s.midia && s.midia.url ? (await baixa(s.midia.url, path.join(pasta, 'foto-' + i), s.midia.mime)).arq : null
        slides.push({ foto, texto: s.texto, apoio: s.apoio, estilo: s.estilo })
      }
      const r = await gerarCarrossel({ slides, nome: base.nome, marca, logo, cta: typeof tarefa.cta === 'string' ? tarefa.cta : (peca.cta || 'Chama no WhatsApp'), whatsapp: tarefa.sem_whatsapp ? null : (neg.whatsapp || null), chave: peca.id, pasta: path.join(pasta, 'slides'), navegador, log })
      log(`  carrossel pronto: ${r.arquivos.length} slides (${r.jeitos.join(', ')})${r.apertados.length ? ', ATENÇÃO texto apertado nos slides ' + r.apertados.join(',') : ''}`)
      const ups = (job.upload && job.upload.slides) || []
      if (ups.length < r.arquivos.length) throw new Error('a fila não mandou um link de envio por slide')
      for (let i = 0; i < r.arquivos.length; i++) {
        const u = await tenta(absoluto(ups[i].url), { method: 'PUT', headers: { 'content-type': 'image/jpeg', 'x-upsert': 'true' }, body: fs.readFileSync(r.arquivos[i]) })
        if (!u.ok) throw new Error(`o armazenamento não aceitou o slide ${i + 1} (${u.status}): ${(await u.text()).slice(0, 200)}`)
      }
      await devolve({ tarefa_id: tarefa.id, caminhos: ups.slice(0, r.arquivos.length).map(x => x.caminho) })
      log('  entregue ✔')
      return
    }
    // 13/11: vídeo com locução = vários takes do dono + o áudio da locução (feito no sistema, com o tempo de cada palavra)
    if (tarefa.variante === 'locucao') {
      const takes = []
      for (let i = 0; i < (job.midias || []).length; i++) { const m = job.midias[i]; if (m && m.url && (!m.tipo || m.tipo === 'video')) takes.push((await baixa(m.url, path.join(pasta, 'take-' + i), m.mime)).arq) }
      if (!takes.length) throw new Error('a tarefa de locução veio sem os vídeos do dono')
      if (!job.locucao || !job.locucao.url) throw new Error('a tarefa de locução veio sem o áudio da locução')
      const audio = (await baixa(job.locucao.url, path.join(pasta, 'locucao'), 'audio/mpeg')).arq
      saida = path.join(pasta, 'video.mp4'); mime = 'video/mp4'
      const r = await editarLocucao({ ...base, takes, audio, palavras: job.locucao.palavras || [], chaveDeepgram: process.env.DEEPGRAM_API_KEY, saida, pasta, log })
      log(`  vídeo com locução pronto: ${r.duracao.toFixed(1)} s, ${r.cortes.length} cortes de ${takes.length} take(s), ${(fs.statSync(saida).size / 1e6).toFixed(1)} MB`)
      duracao = r.duracao
    }
    const arqMidia = !saida && midia && midia.url ? (await baixa(midia.url, path.join(pasta, 'midia'), midia.mime)).arq : null
    if (saida) { /* 13/11: já feito acima (locução) */ } else if (tarefa.tipo === 'arte') {
      if (!arqMidia) log('  sem foto do dono: a arte sai só com as cores da marca')
      saida = path.join(pasta, 'arte.jpg'); mime = 'image/jpeg'
      const r = await gerarArte({ ...base, foto: arqMidia, versao: peca.versao, saida })
      log(`  arte pronta (layout ${r.layout}${r.estourou.length ? ', ATENÇÃO texto apertado: ' + r.estourou.join(',') : ''})`)
    } else if (tarefa.tipo === 'video') {
      if (!arqMidia || (midia.tipo && midia.tipo !== 'video')) throw new Error('a tarefa de vídeo veio sem vídeo do dono')
      saida = path.join(pasta, 'video.mp4'); mime = 'video/mp4'
      // 11/12: tarefa.selo = '18+' no vídeo do prêmio da vez (variante 'premio'); o resto é o vídeo de sempre
      const r = await editarVideo({ ...base, video: arqMidia, chaveDeepgram: process.env.DEEPGRAM_API_KEY, saida, pasta, selo: tarefa.selo || null, log })
      log(`  vídeo pronto: ${r.duracao.toFixed(1)} s, ${(fs.statSync(saida).size / 1e6).toFixed(1)} MB${r.selo ? ', selo ' + tarefa.selo : ''}`)
      duracao = r.duracao
    } else throw new Error('tipo de tarefa que a oficina não faz: ' + tarefa.tipo)
    // 08/11 (T4, passo 5): a fila manda um link de envio direto pro armazenamento (o link assinado do Supabase; no modo local,
    // o da própria API). A oficina faz o PUT do arquivo inteiro, sem compressão extra, e avisa só {tarefa_id, caminho}.
    // Sistema antigo, sem link: vai junto em base64 (aí sim comprime pra caber no limite da Vercel, OFICINA_MAX_MB)
    const up = job.upload && job.upload[tarefa.tipo === 'video' ? 'video' : 'arte']
    if (up && up.url) {
      const r = await tenta(absoluto(up.url), { method: 'PUT', headers: { 'content-type': mime, 'x-upsert': 'true' }, body: fs.readFileSync(saida) })
      if (!r.ok) throw new Error(`o armazenamento não aceitou o arquivo (${r.status}): ${(await r.text()).slice(0, 200)}`)
      log(`  enviado direto pro armazenamento (${(fs.statSync(saida).size / 1e6).toFixed(1)} MB)`)
      await devolve({ tarefa_id: tarefa.id, caminho: up.caminho })
    } else {
      if (tarefa.tipo === 'video') saida = cabeNoEnvio(saida, duracao)
      await devolve({ tarefa_id: tarefa.id, arquivo_b64: fs.readFileSync(saida).toString('base64'), mime })
    }
    log('  entregue ✔')
  } catch (e) {
    log('  deu erro: ' + e.message)
    await devolve({ tarefa_id: tarefa.id, erro: e.message }).catch(x => log('  e nem consegui avisar o sistema: ' + x.message))
  } finally {
    if (!process.env.MANTER_TRABALHO) fs.rmSync(pasta, { recursive: true, force: true })
  }
}

// OFICINA_MAX_MB (opcional): o tamanho máximo que o sistema aceita receber de uma vez (a Vercel corta em ~4,5 MB).
// Se o vídeo passar, comprime de novo com a taxa certa pra caber (o arquivo em base64 fica ~33% maior).
function cabeNoEnvio(arq, dur) {
  const max = parseFloat(process.env.OFICINA_MAX_MB || '0')
  if (!max || fs.statSync(arq).size * 1.34 <= max * 1e6) return arq
  const kbps = Math.max(600, Math.floor((max * 1e6 / 1.34 * 0.92 * 8) / dur / 1000) - 96)
  const menor = arq.replace(/\.mp4$/, '-menor.mp4')
  ff(['-i', arq, '-c:v', 'libx264', '-preset', 'medium', '-b:v', kbps + 'k', '-maxrate', kbps + 'k', '-bufsize', kbps * 2 + 'k', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', menor])
  log(`  comprimi pra caber no envio: ${(fs.statSync(menor).size / 1e6).toFixed(1)} MB (${kbps} kbps)`)
  return menor
}

// 08/11 (teste completo, 8f): 3 quadros do vídeo do dono (começo, meio e fim) pro sistema descrever
async function descreveVideo(d) {
  const pasta = P('trabalho', 'descrever-' + String(d.midia_id).replace(/[^\w-]+/g, '_'))
  fs.mkdirSync(pasta, { recursive: true })
  try {
    log('descrevendo o vídeo ' + d.midia_id)
    const { arq } = await baixa(d.url, path.join(pasta, 'video'), d.mime || 'video/mp4')
    const s = sonda(arq)
    const quadros = [0.15, 0.5, 0.85].map((f, i) => {
      const saida = path.join(pasta, `q${i}.jpg`)
      ff(['-ss', Math.max(0, s.dur * f).toFixed(2), '-i', arq, '-frames:v', '1', '-vf', (s.hdr ? COR_HDR() : '') + 'scale=640:-2,format=yuvj420p', '-q:v', '4', saida])
      return fs.readFileSync(saida).toString('base64')
    })
    await devolve({ midia_id: d.midia_id, quadros_b64: quadros, duracao: s.dur })
    log('  vídeo descrito ✔')
  } catch (e) {
    log('  não deu pra descrever o vídeo: ' + e.message)
    await devolve({ midia_id: d.midia_id, quadros_b64: [], duracao: null }).catch(() => null)
  } finally { if (!process.env.MANTER_TRABALHO) fs.rmSync(pasta, { recursive: true, force: true }) }
}

async function devolve(corpo) {
  const r = await tenta(URL_BASE() + '/api/maia/oficina', { method: 'POST', headers: { 'content-type': 'application/json', 'x-chave': CHAVE() }, body: JSON.stringify(corpo) })
  if (!r.ok) throw new Error(`o sistema não aceitou a entrega (${r.status}): ${(await r.text()).slice(0, 200)}`)
}

async function pergunta() {
  const r = await fetch(URL_BASE() + '/api/maia/oficina', { headers: { 'x-chave': CHAVE() } })
  if (r.status === 401 || r.status === 403) throw new Error('chave recusada: confere MAIA_OFICINA_CHAVE')
  if (!r.ok) throw new Error(`a fila respondeu ${r.status}`)
  return r.json()
}

async function laco(umaVez) {
  if (!URL_BASE() || !CHAVE()) { console.log('Faltam as variáveis MAIA_URL e MAIA_OFICINA_CHAVE (põe no .env desta pasta).'); process.exit(1) }
  if (!process.env.DEEPGRAM_API_KEY) log('aviso: sem DEEPGRAM_API_KEY, os vídeos saem sem legenda')
  log(`oficina ligada, olhando ${URL_BASE()}${umaVez ? ' (uma vez só)' : ' a cada 5 s'}`)
  let parar = false
  process.on('SIGTERM', () => { parar = true; log('pedido pra desligar: termino a tarefa atual e saio') })
  process.on('SIGINT', () => { parar = true; log('desligando…'); if (!ocupado) process.exit(0) })
  let ocupado = false, erros = 0
  while (!parar) {
    try {
      const job = await pergunta(); erros = 0
      if (job && job.descrever) { ocupado = true; await descreveVideo(job.descrever); ocupado = false; continue }
      if (job && job.tarefa) {
        ocupado = true
        log(`tarefa ${job.tarefa.id}: ${job.tarefa.tipo} — "${(job.peca && job.peca.gancho || '').slice(0, 60)}" (${job.negocio && job.negocio.nome || '?'})`)
        await fazTarefa(job)
        ocupado = false
        if (umaVez) break
        continue // pode ter mais na fila: pergunta de novo já
      }
      if (umaVez) { log('fila vazia'); break }
    } catch (e) { ocupado = false; erros++; log('não falei com a fila: ' + e.message); if (umaVez) process.exit(1) }
    await new Promise(r => setTimeout(r, Math.min(60000, 5000 * Math.max(1, erros))))
  }
}

// ── modos de teste (sem fila)
function opcao(args, nome) { const i = args.indexOf(nome); if (i < 0) return null; const v = args[i + 1]; args.splice(i, 2); return v }
async function teste(tipo, args) {
  const marca = JSON.parse(opcao(args, '--marca') || '{}')
  const logoArq = opcao(args, '--logo'), id = opcao(args, '--id'), nomeSaida = opcao(args, '--saida'), selo = opcao(args, '--selo')
  const [midia, gancho, cta, nome] = args
  if (!midia || !fs.existsSync(midia) || !gancho) { console.log(`Uso: node oficina.js --teste-${tipo} <arquivo> "<gancho>" "<cta>" "<nome>"`); process.exit(1) }
  fs.mkdirSync(P('saida'), { recursive: true })
  const logo = logoArq ? dataUri(fs.readFileSync(logoArq), mimeDoArquivo(logoArq) || 'image/png') : null
  const base = (nomeSaida || `${tipo}-${path.basename(midia).replace(/\.[^.]+$/, '')}-${Date.now().toString(36)}`).replace(/[^\w-]+/g, '-')
  const t0 = Date.now()
  if (tipo === 'arte') {
    const saida = P('saida', base + '.jpg')
    const r = await gerarArte({ foto: midia, gancho, cta, nome, marca, logo, chave: id || gancho, versao: 1, saida })
    console.log(`Pronto: ${saida}\n  layout ${r.layout}, título ${r.tamanhos.tit}px, brilho ${r.brilho.toFixed(2)}${r.estourou.length ? ', TEXTO APERTADO: ' + r.estourou.join(',') : ''} (${((Date.now() - t0) / 1000).toFixed(1)} s)`)
  } else {
    const saida = P('saida', base + '.mp4'), pasta = P('saida', 'trabalho-' + base)
    const r = await editarVideo({ video: midia, gancho, cta, nome, marca, logo, chave: id || gancho, chaveDeepgram: process.env.DEEPGRAM_API_KEY, saida, pasta, selo, log: console.log })
    console.log(`Pronto: ${saida}\n  ${r.duracao.toFixed(1)} s, ${(fs.statSync(saida).size / 1e6).toFixed(1)} MB, ${r.palavras} palavras, ${r.blocos} legendas, ${r.deitado ? 'deitado (fundo desfocado)' : 'em pé'} (${((Date.now() - t0) / 1000).toFixed(1)} s)`)
  }
}

// 13/11: os testes da locução e do carrossel. --onde <pasta> grava fora do saida/ (opcional)
async function testeNovo(tipo, args) {
  const marca = JSON.parse(opcao(args, '--marca') || '{}')
  const logoArq = opcao(args, '--logo'), id = opcao(args, '--id'), nomeSaida = opcao(args, '--saida'), onde = opcao(args, '--onde') || P('saida')
  const logo = logoArq ? dataUri(fs.readFileSync(logoArq), mimeDoArquivo(logoArq) || 'image/png') : null
  const base = (nomeSaida || `${tipo}-${Date.now().toString(36)}`).replace(/[^\w-]+/g, '-')
  fs.mkdirSync(onde, { recursive: true })
  const t0 = Date.now()
  if (tipo === 'locucao') {
    const audio = opcao(args, '--audio'), palArq = opcao(args, '--palavras')
    const [nome, cta, gancho] = [args.pop(), args.pop(), args.pop()]
    const takes = args
    if (!audio || !fs.existsSync(audio) || !takes.length || takes.some(t => !fs.existsSync(t)) || !gancho) { console.log('Uso: node oficina.js --teste-locucao --audio <locução.mp3> [--palavras <palavras.json>] <take1> <take2> ... "<gancho>" "<cta>" "<nome>"'); process.exit(1) }
    const palavras = palArq ? JSON.parse(fs.readFileSync(palArq, 'utf8')) : []
    const saida = path.join(onde, base + '.mp4'), pasta = path.join(onde, 'trabalho-' + base)
    const r = await editarLocucao({ takes, audio, palavras, gancho, cta, nome, marca, logo, chave: id || gancho, chaveDeepgram: process.env.DEEPGRAM_API_KEY, saida, pasta, log: console.log })
    console.log(`Pronto: ${saida}\n  ${r.duracao.toFixed(1)} s (locução ${r.locucao} s), ${r.cortes.length} cortes, ${(fs.statSync(saida).size / 1e6).toFixed(1)} MB, ${r.palavras} palavras, ${r.blocos} legendas (${((Date.now() - t0) / 1000).toFixed(1)} s)`)
  } else {
    const slidesArq = opcao(args, '--slides')
    const [cta, nome] = args
    if (!slidesArq || !fs.existsSync(slidesArq) || !nome) { console.log('Uso: node oficina.js --teste-carrossel --slides <slides.json> "<cta>" "<nome>"'); process.exit(1) }
    const slides = JSON.parse(fs.readFileSync(slidesArq, 'utf8'))
    const pasta = path.join(onde, base)
    const r = await gerarCarrossel({ slides, nome, marca, logo, cta, chave: id || slidesArq, pasta, log: console.log })
    console.log(`Pronto: ${pasta}\n  ${r.arquivos.length} slides (${r.jeitos.join(', ')})${r.apertados.length ? ', TEXTO APERTADO nos slides ' + r.apertados.join(',') : ''} (${((Date.now() - t0) / 1000).toFixed(1)} s)`)
  }
}

// 13/11: node oficina.js --teste-analise <dados.json> [--logo <arq>] [--foto <arq>] [--marca '{...}'] [--saida <arq.jpg>]
async function testeAnalise(args) {
  const marca = JSON.parse(opcao(args, '--marca') || '{}'), logoArq = opcao(args, '--logo'), foto = opcao(args, '--foto'), saida = opcao(args, '--saida') || P('saida', 'analise-' + Date.now().toString(36) + '.jpg')
  if (!args[0] || !fs.existsSync(args[0])) { console.log('Uso: node oficina.js --teste-analise <dados.json> [--logo <arq>] [--foto <arq>] [--marca ...] [--saida <arq>]'); process.exit(1) }
  fs.mkdirSync(path.dirname(saida), { recursive: true })
  const r = await require('./analise').gerarAnalise({ dados: JSON.parse(fs.readFileSync(args[0], 'utf8')), marca, logo: logoArq ? dataUri(fs.readFileSync(logoArq), mimeDoArquivo(logoArq) || 'image/png') : null, foto, saida })
  console.log('Pronto: ' + saida + (r.apertado.length ? ' (texto apertado: ' + r.apertado.join(',') + ')' : ''))
}

const args = process.argv.slice(2)
;(async () => {
  if (args[0] === '--teste-arte') await teste('arte', args.slice(1))
  else if (args[0] === '--teste-video') await teste('video', args.slice(1))
  else if (args[0] === '--teste-locucao') await testeNovo('locucao', args.slice(1))
  else if (args[0] === '--teste-carrossel') await testeNovo('carrossel', args.slice(1))
  else if (args[0] === '--teste-analise') await testeAnalise(args.slice(1))   // 13/11 (analise.js)
  else await laco(args.includes('--uma-vez'))
})().catch(e => { console.log('Não deu: ' + e.message); process.exit(1) })

module.exports = { fazTarefa }
