// O mesmo cartão em 3 meses seguidos, com o nome do produto escrito de jeitos diferentes e menos finais
// no mês seguinte (dados fictícios). As parcelas só podem ser projetadas a partir da fatura MAIS RECENTE;
// senão a mesma parcela entra duas ou três vezes no mesmo mês (caso real: R$ 3.171,72 a mais em dezembro).
import { consolidar } from '../src/modules/consolidacao';
import { gerarPlanilhaConsultoria, caminhoModelo } from '../src/modules/planilha';
import ExcelJS from 'exceljs';

const parc = (atual: number) => ({ data: '2026-08-10', tipo: 'compra', secao: 'compras', valor: 100, portador: 'CLIENTE', cartaoFinal: '1111', estabelecimento: 'LOJA X', categoria: 'Compras', parcelaAtual: atual, parcelaTotal: 6 });
const fat = (venc: string, produto: string, finais: string[], atual: number) => ({
    banco: 'Itaú', produto, titular: 'CLIENTE', vencimento: venc, valorTotal: 100,
    cartoes: finais.map(f => ({ final: f, portador: 'CLIENTE', subtotal: f === '1111' ? 100 : 0 })), transacoes: [parc(atual)], qualidadeRuim: false
});
const faturas = [fat('2026-10-09', 'Personnalité Mastercard Black', ['1111', '2222', '3333'], 3), fat('2026-11-09', 'Personnalité Black', ['1111'], 4), fat('2026-12-09', 'Personnalité Black', ['1111', '4444'], 5)] as any;
(async () => {
const ap = consolidar({ extratos: [], faturas, idsDocumentos: { extratos: [], faturas: ['a', 'b', 'c'] } });
const p = ap.resumo.parcelamentos;
const falhas: string[] = [];
if (p.itens.length !== 1) falhas.push(`esperava 1 parcela projetada (da fatura de dez), veio ${p.itens.length}`);
if (p.porMes.find(m => m.mes === '2027-01')?.valor !== 100) falhas.push('jan/27 deveria ter R$ 100 (a 6ª parcela), veio ' + p.porMes.find(m => m.mes === '2027-01')?.valor);
if (caminhoModelo()) {
    ap.lancamentos.forEach(l => { if (l.parcelaCartao) l.classe = 'fixo' as any; });
    const r = await gerarPlanilhaConsultoria(ap.lancamentos, p, { projetarParcelas: true });
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(r.buffer);
    const ws = wb.getWorksheet('Dezembro')!;
    let n = 0; for (let i = 4; i <= 40; i++) if (String(ws.getCell('P' + i).value || '').includes('LOJA X')) n++;
    if (n !== 1) falhas.push(`Dezembro da planilha tem ${n} linhas da mesma parcela (esperava 1)`);
}
if (falhas.length) { console.error('❌ Projeção do cartão:\n - ' + falhas.join('\n - ')); process.exit(1); }
console.log('✅ Projeção do cartão: o mesmo cartão em meses seguidos projeta só da fatura mais recente.');
})();
