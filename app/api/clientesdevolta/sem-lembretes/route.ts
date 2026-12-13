// Clientes de Volta (13/12/2026): "Não quero mais lembretes", o link do rodapé dos lembretes da Maia.
// GET ?t=TOKEN marca perfil.sem_lembretes = true e mostra uma página simples de confirmação. GET ?t=TOKEN&volta=1 desfaz.
// POST ?t=TOKEN faz o mesmo que o GET (é o "descadastrar com um toque" que o Gmail e o Outlook mostram, pelo cabeçalho List-Unsubscribe).
// Não mexe em mais nada do aluno: o acesso, as missões e a ferramenta continuam abertos.
import { NextRequest, NextResponse } from 'next/server'
import { cdvDb as db } from '@/lib/clientesdevolta/db'
import { alunoDoToken } from '@/lib/clientesdevolta/aluno'
import { linkAcesso } from '@/lib/clientesdevolta/config'

export const dynamic = 'force-dynamic'

function pagina(titulo: string, texto: string, botao?: { rotulo: string; link: string }, extra = '') {
  const html = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>${titulo} · Clientes de Volta</title><link rel="stylesheet" href="/clientesdevolta/app.css"></head>
<body><main class="miolo" style="padding-top:40px"><div class="cartao"><span class="selo">Clientes de Volta</span>
<h1 style="margin:12px 0 10px">${titulo}</h1><p class="mudo">${texto}</p>
${botao ? `<a class="bt" href="${botao.link}" style="margin-top:8px">${botao.rotulo}</a>` : ''}${extra}</div></main></body></html>`
  return new NextResponse(html, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } })
}

async function marca(req: NextRequest, sem: boolean) {
  const t = req.nextUrl.searchParams.get('t')
  const a = await alunoDoToken(t)
  if (!a) return null
  const perfil = { ...(a.perfil || {}), sem_lembretes: sem }
  if (!sem) delete (perfil as any).sem_lembretes
  await db.atualiza('alunos', { id: a.id }, { perfil })
  await db.evento('sem_lembretes', { aluno_id: a.id, pedido_id: a.pedido_id }, { sem, via: req.method })
  return a
}

export async function GET(req: NextRequest) {
  const volta = req.nextUrl.searchParams.get('volta') === '1'
  const a = await marca(req, !volta).catch(() => null)
  if (!a) return pagina('Link não encontrado', 'Este link não está mais valendo. Se quiser, responda qualquer e-mail da Maia que a gente resolve por lá.')
  const acesso = linkAcesso(a.token)
  if (volta) return pagina('Lembretes ligados de novo', 'Pronto. A Maia volta a mandar um lembrete de vez em quando, se tu parar no meio do caminho.', { rotulo: 'Abrir meu passo a passo', link: acesso })
  const desfaz = `${req.nextUrl.pathname}?t=${encodeURIComponent(a.token)}&volta=1`
  return pagina('Pronto, sem mais lembretes', 'A Maia não vai mais mandar lembretes por e-mail. Teu passo a passo, as missões e a ferramenta continuam abertos, do mesmo jeito.',
    { rotulo: 'Abrir meu passo a passo', link: acesso },
    `<p class="centro" style="margin:14px 0 0"><a class="pequeno" href="${desfaz}">Foi sem querer? Ligar os lembretes de novo</a></p>`)
}

export async function POST(req: NextRequest) {
  const a = await marca(req, true).catch(() => null)
  return NextResponse.json({ ok: !!a }, { status: a ? 200 : 404 })
}
