'use client'

// O PAINEL BI (02/12/2026): a tela fica em components/PainelBI.tsx; aqui só o menu e o pedido com login (/api/bi, só admin).
import Layout from '@/components/Layout'
import PainelBI from '@/components/PainelBI'
import { fetchAuth } from '@/lib/api'

export default function Pagina() {
  return (
    <Layout>
      <PainelBI carregar={(de, ate) => fetchAuth(`/api/bi?de=${de}&ate=${ate}`).then(r => r.json())} />
    </Layout>
  )
}
