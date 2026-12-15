// Manda um texto pro WhatsApp do Guto. Desde 15/12 ("todas minhas notificações pela Maia") pelo número central da Maia
// (rota /api/maia/aviso-guto: janela aberta = texto inteiro, fechada = modelo maia_novidades). Se falhar, tenta o número da escola
// (só dentro da janela de 24 h). Uso: npx tsx scripts/_aviso-guto.mts "texto"
import fs from 'node:fs'
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) { const m = l.match(/^([A-Z0-9_]+)=(.*)$/); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, '') }
const texto = process.argv.slice(2).join(' ').trim()
if (!texto) { console.log('sem texto'); process.exit(1) }
const K = process.env.SUPABASE_SERVICE_ROLE_KEY!
const m = await fetch('https://www.carreiranodigital.com/api/maia/aviso-guto', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + K }, body: JSON.stringify({ titulo: 'Aviso', texto }) })
const jm: any = await m.json().catch(() => ({}))
if (jm.ok) { console.log('enviado pelo número da Maia' + (jm.janela ? '' : ' (modelo, janela fechada)')); process.exit(0) }
console.log('número da Maia falhou: ' + (jm.erro || m.status) + '; tentando o número da escola')
const { createClient } = await import('@supabase/supabase-js')
const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, K)
const { data } = await sb.from('usuarios_perfil').select('whatsapp').eq('email', 'guto.wickert@gmail.com').limit(1)
let w = String(data?.[0]?.whatsapp || '').replace(/\D/g, ''); if (w.length <= 11) w = '55' + w
const r = await fetch('https://www.carreiranodigital.com/api/wa-oficial/responder', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + K }, body: JSON.stringify({ telefone: w, texto }) })
const j: any = await r.json().catch(() => ({}))
console.log(j.ok ? 'enviado pelo número da escola' : 'falhou: ' + (j.error || r.status) + (j.foraJanela ? ' (fora da janela de 24h)' : ''))
