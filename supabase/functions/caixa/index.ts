// Maia (01/12): a API das Loterias Caixa bloqueia (HTTP 403) os servidores da Vercel nos EUA. Esta função roda na borda do
// Supabase em São Paulo (chamada com o cabeçalho x-region: sa-east-1) e devolve o JSON cru de cada jogo, do jeito que a Caixa
// mandou. Quem lê e monta os stories é lib/maia/stories.ts (concursosCaixa). Só leitura: não grava nada.
// Chamada só com a chave de serviço da Maia (verify_jwt ligado no deploy).
const CAIXA = 'https://servicebus2.caixa.gov.br/portaldeloterias/api/'
const JOGOS = ['megasena', 'quina', 'lotofacil', 'maismilionaria', 'timemania', 'duplasena', 'diadesorte', 'lotomania']
const NAVEGADOR = {
  Accept: 'application/json, text/plain, */*',
  'Accept-Language': 'pt-BR,pt;q=0.9',
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Referer: 'https://loterias.caixa.gov.br/',
  Origin: 'https://loterias.caixa.gov.br',
}

Deno.serve(async (req) => {
  const url = new URL(req.url)
  const pedidos = (url.searchParams.get('jogos') || '').split(',').filter(j => JOGOS.includes(j))
  const lista = pedidos.length ? pedidos : JOGOS
  const jogos: Record<string, unknown> = {}
  const falhas: string[] = []
  await Promise.all(lista.map(async (api) => {
    for (let t = 1; t <= 2; t++) {
      try {
        const r = await fetch(CAIXA + api, { headers: NAVEGADOR, signal: AbortSignal.timeout(t === 1 ? 8000 : 12000) })
        if (!r.ok) throw new Error('HTTP ' + r.status)
        jogos[api] = await r.json()
        return
      } catch (e) { if (t === 2) falhas.push(`${api}: ${String((e as Error)?.message || e).slice(0, 60)}`) }
    }
  }))
  return new Response(JSON.stringify({ regiao: Deno.env.get('SB_REGION') || null, jogos, falha: falhas.join('; ') }), {
    headers: { 'Content-Type': 'application/json' },
  })
})
