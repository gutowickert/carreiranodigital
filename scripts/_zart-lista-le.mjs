// 15/12: lê a planilha de clientes da Amanda (mostra só a estrutura, números mascarados)
import XLSX from 'xlsx'
const wb = XLSX.readFile(process.argv[2])
for (const n of wb.SheetNames) { const rows = XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: null }); console.log('ABA', n, rows.length, 'linhas'); rows.slice(0, 10).forEach(r => console.log(JSON.stringify(r.map(c => /\d{6,}/.test(String(c ?? '').replace(/\D/g, '')) ? String(c).slice(0, 4) + '…' : c)))) }
