// Mais estrelas no Google: ajudas comuns das rotas da área do aluno.
import { NextResponse } from 'next/server'
import { estDb as db } from './db'
import { limpaToken } from './config'

export const semCache = { 'Cache-Control': 'no-store' }
export const resposta = (corpo: any, status = 200) => NextResponse.json(corpo, { status, headers: semCache })
export const limpa = (s: unknown, n = 200) => String(s ?? '').replace(/[<>]/g, '').replace(/\s+$/g, '').trim().slice(0, n)

// o token longo da área do aluno é a única chave: sem ele, nada
export async function alunoDoToken(t: unknown) {
  const token = limpaToken(t)
  if (token.length < 20) return null
  return db.um('alunos', { token })
}
