// 20/12: consulta estratégica do Zart: conversas reais desde a data (só leitura; sem telefone nem CPF)
import fs from 'node:fs'; import path from 'node:path'; import { createJiti } from 'jiti'
const RAIZ='C:/carreiranodigital'; process.chdir(RAIZ)
for (const l of fs.readFileSync('.env.local','utf8').split(/\r?\n/)){const m=/^([A-Z_0-9]+)=(.*)$/.exec(l); if(m&&!process.env[m[1]]) process.env[m[1]]=m[2].replace(/^"|"$/g,'')}
const jiti=createJiti(import.meta.url,{alias:{'@':RAIZ},interopDefault:true})
const { maiaDb: db } = await jiti.import(path.join(RAIZ,'lib/maia/db.ts'))
const NEG='fb0da70b-b512-45bc-9429-7016384f48e6', DESDE=process.argv[2]||'2026-12-14T03:00:00Z'
const leads=await db.lista('leads',{negocio_id:NEG},{limite:2000}); const porTel=Object.fromEntries(leads.map(l=>[l.telefone,l]))
const convs=(await db.lista('conversas',{negocio_id:NEG},{limite:2000})).filter(c=>c.canal==='cliente')
const msgs=(await db.lista('msgs',{negocio_id:NEG},{ordem:'criado_em',limite:20000})).filter(m=>m.criado_em>=DESDE)
const h=s=>new Date(Date.parse(s)-3*3600e3).toISOString().slice(5,16).replace('T',' ')
const limpa=t=>String(t||'').replace(/\d{3}\.?\d{3}\.?\d{3}-?\d{2}/g,'[cpf]').replace(/\+?\d[\d\s()-]{9,}\d/g,'[num]').replace(/\s+/g,' ')
const tempos=[]; const out=[]
for(const c of convs){const ms=msgs.filter(m=>m.conversa_id===c.id); if(!ms.some(m=>m.autor==='cliente')) continue
 const l=porTel[c.telefone]||{}; if(/amanda|rodrigo|zart|guto|teste/i.test(l.nome||'')) continue
 // tempos de resposta
 for(let i=0;i<ms.length;i++){if(ms[i].autor==='cliente'&&(i===0||ms[i-1].autor!=='cliente')){const r=ms.slice(i+1).find(m=>m.autor!=='cliente'); if(r) tempos.push({s:(Date.parse(r.criado_em)-Date.parse(ms[i].criado_em))/1000,quem:r.autor})}}
 out.push(`\n=== ${(l.nome||'').split(' ')[0]} | ${l.origem} | ${l.etapa} | R$${l.valor||0} | ${ms.length} msgs | ult: ${ms.at(-1).autor} ${h(ms.at(-1).criado_em)}`)
 for(const m of ms) out.push(`${h(m.criado_em)} ${m.autor.slice(0,3)}: ${limpa(m.texto).slice(0, m.autor==='cliente'?220:140)}`)}
const ts=tempos.map(t=>t.s).sort((a,b)=>a-b); const md=ts[Math.floor(ts.length/2)]
console.log('respostas',ts.length,'mediana s',md?.toFixed(0),'p90 s',ts[Math.floor(ts.length*.9)]?.toFixed(0),'por quem',JSON.stringify(tempos.reduce((a,t)=>(a[t.quem]=(a[t.quem]||0)+1,a),{})))
fs.writeFileSync(process.argv[3],out.join('\n')); console.log('conversas',out.filter(x=>x.startsWith('\n===')).length)
