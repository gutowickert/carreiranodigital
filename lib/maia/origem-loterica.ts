// 08/12 (Guto: "nunca construir funil sem trackeamento"): de qual anúncio veio o dono de lotérica.
// O anúncio leva pro site /maia/lotericas com utm_content (v1, v2, v3, v1-curto); o site põe na mensagem pronta
// "#LOTERICA-V1 · abc123" (versão do anúncio + final do visitante). Aqui a Maia lê esse código, busca o clique no
// site_eventos (utm completo e fbclid) e grava no lead do CRM da escola: utm_source/medium/campaign/content, fbclid, campanha.

const RE = /#\s*LOT[EÉ]RICA(?:-([A-Z0-9-]+))?(?:\s*[·.\-]?\s*([a-z0-9]{6}))?/i

export function codigoDaMensagem(textos: string[]): { versao: string | null; visitante: string | null } | null {
  for (const t of textos) {
    const m = String(t || '').match(RE)
    if (m && (m[1] || m[2])) return { versao: m[1] ? m[1].toLowerCase() : null, visitante: m[2] ? m[2].toLowerCase() : null }
  }
  return null
}

// devolve os campos a gravar no lead (ou null se não deu pra saber nada)
export async function origemDoLead(lead: any, textos: string[]): Promise<Record<string, any> | null> {
  if (!lead || lead.utm_content) return null
  const c = codigoDaMensagem(textos)
  if (!c) return null
  let ev: any = null
  if (c.visitante && !(globalThis as any).__maiaAgendaFake) {
    try {
      const { supabaseAdmin: sb } = await import('@/lib/supabase-admin')
      const { data } = await sb.from('site_eventos').select('utm_source,utm_medium,utm_campaign,utm_content,fbclid,criado_em')
        .like('visitor_id', `%${c.visitante}`).eq('evento', 'clique_wa').order('criado_em', { ascending: false }).limit(1)
      ev = data?.[0] || null
    } catch { ev = null }
  }
  const versao = ev?.utm_content || c.versao
  if (!versao && !ev) return null
  return {
    utm_source: ev?.utm_source || 'meta', utm_medium: ev?.utm_medium || 'paid',
    utm_campaign: ev?.utm_campaign || 'maia-lotericas', utm_content: versao,
    ...(ev?.fbclid ? { fbclid: ev.fbclid } : {}),
    campanha: `Maia lotéricas · anúncio ${versao}`,
  }
}
