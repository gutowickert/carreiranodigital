import { createJiti } from 'jiti'
const jiti = createJiti(import.meta.url)
const m = await jiti.import('../lib/maia/pix.ts')
const deles = '00020126360014br.gov.bcb.pix0114166780180001875204000053039865802BR5922LOTERICA DO ZART LTDA.6007ESTRELA62180514LotericadoZart630483E4'
// confere o CRC do código deles com a nossa conta
const crcDeles = deles.slice(0, -4)
const p = { ...m.PAGINAS_PIX.zart, razao: 'LOTERICA DO ZART LTDA.' }
console.log('igual ao deles:', m.codigoPix(p) === deles)
console.log('com 81:', m.codigoPix(m.PAGINAS_PIX.zart, 81))
console.log(m.valorDoTexto('A chave Pix é 16678018000187, no valor de R$ 81,00. Me manda o comprovante'), m.valorDoTexto('Valor: R$ 1.250,50'))
console.log(m.textoLinkPix(m.PAGINAS_PIX.zart, 81))
