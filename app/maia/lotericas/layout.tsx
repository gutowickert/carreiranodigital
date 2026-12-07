import Script from 'next/script'
import { PIXEL_ESCOLA } from '@/lib/maia/quiz/quiz'
import './lotericas.css'

// /maia/lotericas (06/12/2026): a página da Maia pra donos de lotérica do Brasil todo. Pública, clara, no padrão da escola.
// O pixel da escola: PageView + ViewContent ao abrir; Contact em todo clique num botão do WhatsApp (wa.me); "DemoMaia"
// (evento próprio) sai do componente da demonstração quando a pessoa mexe nela.
const pixel = `!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${PIXEL_ESCOLA}');fbq('track','PageView');fbq('track','ViewContent',{content_type:'product',content_name:'Maia',content_category:'Lotérica'});
document.addEventListener('click',function(ev){var a=ev.target.closest&&ev.target.closest('a[href*="wa.me"]');if(a&&window.fbq)fbq('track','Contact',{content_name:'Maia',content_category:'Lotérica',origem:a.getAttribute('data-origem')||''})},true);`

export default function LayoutLotericas({ children }: { children: React.ReactNode }) {
  return (
    <div className="lt">
      <Script id="pixel-maia-lotericas" strategy="afterInteractive" dangerouslySetInnerHTML={{ __html: pixel }} />
      <noscript><img height="1" width="1" style={{ display: 'none' }} alt="" src={`https://www.facebook.com/tr?id=${PIXEL_ESCOLA}&ev=PageView&noscript=1`} /></noscript>
      {children}
    </div>
  )
}
