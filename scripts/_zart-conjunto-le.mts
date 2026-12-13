// 13/12: lê a campanha do Zart (orçamento por campanha ou por conjunto), conjuntos e anúncios. Só leitura
import { leMeta } from '../lib/maia/meta'
const C = '120251505286900484'
console.log(JSON.stringify(await leMeta(C, { fields: 'name,daily_budget,lifetime_budget,bid_strategy,status' })))
const as = await leMeta(C + '/adsets', { fields: 'id,name,status,daily_budget,optimization_goal,billing_event,bid_strategy,promoted_object,targeting{geo_locations,age_min,age_max,publisher_platforms,targeting_automation}', limit: '50' })
for (const a of as.data) console.log(JSON.stringify(a).slice(0, 900))
const ads = await leMeta(C + '/ads', { fields: 'id,name,status,effective_status,adset_id', limit: '50' })
for (const a of ads.data) console.log(a.id, a.status, a.effective_status, a.adset_id, a.name)
