// Liga o PRÊMIO DA VEZ EM VÍDEO (lib/maia/premio-video.ts) no cadastro das lotéricas: meta.premio_da_vez.modo = 'video'.
// Sem argumento: só MOSTRA o que mudaria (não grava nada). Com "grava": grava no banco da Maia.
// Por padrão só a Lotérica do Zart. "resolve" inclui a Lotérica Resolve (só se ela tiver conta de anúncio e página).
// Uso: node scripts/_premio-video-liga.mjs [grava] [resolve]
// Lê o .env.local deste repositório (ou o de C:\carreiranodigital) dentro do script; não imprime chave nenhuma.
import fs from 'node:fs'
import path from 'node:path'
const RAIZ = path.resolve(import.meta.dirname, '..')
const arqEnv = [path.join(RAIZ, '.env.local'), 'C:/carreiranodigital/.env.local'].find(f => fs.existsSync(f))
if (!arqEnv) { console.log('sem .env.local'); process.exit(1) }
const env = Object.fromEntries(fs.readFileSync(arqEnv, 'utf8').split(/\r?\n/).filter(l => /^[A-Z_0-9]+=/.test(l)).map(l => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, '')] }))
const proprio = env.MAIA_SUPABASE_URL && env.MAIA_SUPABASE_SERVICE_KEY
const U = proprio ? env.MAIA_SUPABASE_URL : env.NEXT_PUBLIC_SUPABASE_URL, K = proprio ? env.MAIA_SUPABASE_SERVICE_KEY : env.SUPABASE_SERVICE_ROLE_KEY
const H = { apikey: K, Authorization: 'Bearer ' + K, 'Content-Type': 'application/json' }
const args = process.argv.slice(2), grava = args.includes('grava')

const ZART = 'fb0da70b-b512-45bc-9429-7016384f48e6'
const JOGOS_VIDEO = ['megasena', 'maismilionaria', 'timemania', 'duplasena']
const lojas = [ZART]
if (args.includes('resolve')) {
  const r = await (await fetch(`${U}/rest/v1/maia_negocios?nome=eq.${encodeURIComponent('Lotérica Resolve')}&select=id`, { headers: H })).json()
  if (r[0]?.id) lojas.push(r[0].id); else console.log('Lotérica Resolve não achada')
}

for (const id of lojas) {
  const [n] = await (await fetch(`${U}/rest/v1/maia_negocios?id=eq.${id}&select=id,nome,status,meta`, { headers: H })).json()
  if (!n) { console.log('negócio não achado:', id); continue }
  const atual = n.meta?.premio_da_vez || {}
  if (!n.meta?.ad_account_id || !n.meta?.page_id) { console.log(`${n.nome}: sem conta de anúncio ou página no cadastro. Não ligo.`); continue }
  const excluir = Array.isArray(atual.excluir) ? atual.excluir : []
  const novo = {
    ...atual,
    ligado: true,
    modo: 'video',
    // os jogos do modo vídeo, menos os que o cadastro exclui (ex.: a +Milionária no Zart, pedido do Guto em 11/12)
    jogos: JOGOS_VIDEO.filter(j => !excluir.includes(j)),
    excluir,
    corte: { razao: 2, percentil: 0.85 },
    verba_dia: 15,
    min_horas: 44,
    dias: 4,
    min_anuncio: 12,
  }
  console.log(`\n${n.nome} (${n.id}, ${n.status})`)
  console.log('  hoje :', JSON.stringify({ ...atual, fotos: atual.fotos ? `(${atual.fotos.length} fotos)` : undefined }))
  console.log('  fica :', JSON.stringify({ ...novo, fotos: novo.fotos ? `(${novo.fotos.length} fotos)` : undefined }))
  if (novo.seco !== false) console.log('  ATENÇÃO: seco não é false: a publicação na Meta fica só simulada (as mensagens pro Guto e pra loja saem de verdade)')
  if (!grava) continue
  const r = await fetch(`${U}/rest/v1/maia_negocios?id=eq.${id}`, { method: 'PATCH', headers: { ...H, Prefer: 'return=minimal' }, body: JSON.stringify({ meta: { ...n.meta, premio_da_vez: novo } }) })
  console.log(r.ok ? '  gravado' : `  NÃO gravou: ${r.status} ${(await r.text()).slice(0, 200)}`)
}
if (!grava) console.log('\n(nada foi gravado: rode com "grava" pra valer)')
