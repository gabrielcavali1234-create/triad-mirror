// Renda fixa por rentabilidade: pré / pós / híbrido, prazo, estimativa no vencimento e IR (dados da prévia).
import { normalizarInvestimentos, resumirInvestimentos, estimarVencimento, aliquotaIR, textoRentabilidade } from '../src/modules/investimentos';
const falhas: string[] = [];
const ok = (c: boolean, t: string) => { if (!c) falhas.push(t); else console.log('✅ ' + t); };
const I = normalizarInvestimentos({
    premissas: { cdi: '14,90', ipca: 4.5, em: '2026-12-09' },
    rf: [
        { nome: 'Tesouro Prefixado 2029', tipo: 'tesouro', rentabilidade: 'pre', taxa: '13,20', aplicado: 8000, valorHoje: 8880, aplicadoEm: '2026-01-10', vencimento: '2029-01-01' },
        { nome: 'CDB Pré Banco XP', tipo: 'cdb', rentabilidade: 'pre', taxa: 14, aplicado: 5000, valorHoje: 5400, aplicadoEm: '2026-06-01', vencimento: '2028-06-01' },
        { nome: 'CDB Banco Inter', tipo: 'cdb', rentabilidade: 'pos', indexador: 'CDI', percentual: 110, aplicado: 10000, valorHoje: 10870, aplicadoEm: '2026-03-01', vencimento: '2027-12-01', liquidez: 'Diária' },
        { nome: 'LCI Banco do Brasil', tipo: 'lci_lca', rentabilidade: 'pos', percentual: 95, aplicado: 5000, valorHoje: 5070, aplicadoEm: '2026-09-01', vencimento: '2027-09-01' },
        { nome: 'Tesouro IPCA+ 2035', tipo: 'tesouro', rentabilidade: 'hibrido', taxa: 7, aplicado: 8000, valorHoje: 8540, aplicadoEm: '2026-02-15', vencimento: '2035-05-15' },
        { nome: 'CDB antigo', tipo: 'cdb', rende: '100% do CDI', aplicado: 1000, vence: '2027-03' }
    ]
});
const p = I.premissas;
ok(p.cdi === 14.9 && p.ipca === 4.5, 'premissas: CDI 14,90% e IPCA 4,50% digitados');
ok(I.rf[5].rentabilidade === null && I.rf[5].vencimento === '2027-03-01' && textoRentabilidade(I.rf[5]) === '100% do CDI', 'aplicação antiga continua: sem tipo, vencimento do mês, texto livre');
ok(textoRentabilidade(I.rf[0]) === '13,20% ao ano' && textoRentabilidade(I.rf[2]) === '110% do CDI' && textoRentabilidade(I.rf[4]) === 'IPCA + 7,00%', 'textos: "13,20% ao ano", "110% do CDI", "IPCA + 7,00%"');
ok(aliquotaIR(180) === 22.5 && aliquotaIR(181) === 20 && aliquotaIR(720) === 17.5 && aliquotaIR(721) === 15, 'IR regressivo: 22,5 / 20 / 17,5 / 15');
const e = I.rf.map(a => estimarVencimento(a, p));
ok(e[0].bruto === 11573.08 && e[0].ir === 15 && e[0].liquido === 11037.12, `pré 13,20%: bruto ${e[0].bruto}, líquido ${e[0].liquido}`);
ok(e[1].bruto === 6500.33 && e[1].liquido === 6275.28, `pré 14% 2 anos: bruto ${e[1].bruto}, líquido ${e[1].liquido}`);
ok(e[2].taxaAnual === 16.51 && e[2].ir === 17.5 && e[2].liquido === 12534.35, `110% do CDI: ${e[2].taxaAnual}% ao ano, líquido ${e[2].liquido}`);
ok(e[3].isento && e[3].ir === null && e[3].liquido === e[3].bruto && e[3].bruto === 5705.25, 'LCI isenta: líquido = bruto (R$ 5.705,25)');
ok(e[4].taxaAnual === 11.82 && e[4].liquido === 20302.99, `IPCA + 7%: ${e[4].taxaAnual}% ao ano, líquido ${e[4].liquido}`);
ok(e[5].bruto === null, 'sem tipo: não estima');
const semCdi = estimarVencimento(I.rf[2], { cdi: null, ipca: 4.5, em: null });
ok(semCdi.bruto === null && estimarVencimento(I.rf[0], { cdi: null, ipca: null, em: null }).bruto === 11573.08, 'sem CDI nas premissas o pós não estima; o pré não depende delas');
const R = resumirInvestimentos(I);
const t = Object.fromEntries(R.rfPorTipo.map(x => [x.tipo, [x.total, x.pct]]));
ok(t.pre[0] === 14280 && t.pos[0] === 15940 && t.hibrido[0] === 8540 && t.sem[0] === 1000, 'divisão por tipo: pré 14.280, pós 15.940, híbrido 8.540, sem tipo 1.000');
ok(R.rfNoVencimento === 55854.99, `no vencimento (soma líquida): ${R.rfNoVencimento}`);
if (falhas.length) { console.error('❌ Renda fixa:\n - ' + falhas.join('\n - ')); process.exit(1); }
console.log('✅ Renda fixa por rentabilidade: tudo certo.');
