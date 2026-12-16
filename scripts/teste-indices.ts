// Renda fixa com os índices do Banco Central (dados de exemplo, montados aqui):
// o "% do CDI" é o que fica fixo; o CDI de cada dia útil entra na conta.
import { calcularRF, diasUteis, normalizarInvestimentos, resumirInvestimentos, Indices } from '../src/modules/investimentos';
import { serieDiariaDoSgs, serieMensalDoSgs } from '../src/modules/indices';

const falhas: string[] = [];
const ok = (c: boolean, t: string) => { if (!c) falhas.push(t); else console.log('✅ ' + t); };

// CDI de exemplo: 14,90% a.a. até 17/06, 14,65% até 16/09, 14,40% depois (taxa do dia como o BC publica, 6 casas)
const diaDe = (a: number) => Math.round((Math.pow(1 + a / 100, 1 / 252) - 1) * 100 * 1e6) / 1e6;
const datas: string[] = [], taxas: number[] = [];
for (let t = Date.parse('2026-01-02T00:00:00Z'); t < Date.parse('2026-12-16T00:00:00Z'); t += 864e5) {
    const d = new Date(t), w = d.getUTCDay(); if (w === 0 || w === 6) continue;
    const iso = d.toISOString().slice(0, 10);
    datas.push(iso); taxas.push(diaDe(iso < '2026-06-18' ? 14.90 : iso < '2026-09-17' ? 14.65 : 14.40));
}
const idx: Indices = { cdi: { datas, taxas }, selic: { datas, taxas }, ipca: { meses: ['2025-12', '2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11'], taxas: [0.4, 0.3, 0.5, 0.4, 0.4, 0.3, 0.2, 0.3, 0.2, 0.4, 0.4, 0.3] }, em: '2026-12-16T10:00:00Z' };
const P = { cdi: null, ipca: null, em: null };

const I = normalizarInvestimentos({ rf: [
    { id: 'a', nome: 'CDB 110%', tipo: 'cdb', rentabilidade: 'pos', indexador: 'CDI', percentual: 110, aplicado: 10000, aplicadoEm: '2026-01-15', vencimento: '2028-01-17' },
    { id: 'b', nome: 'LCI 95%', tipo: 'lci_lca', rentabilidade: 'pos', indexador: 'CDI', percentual: 95, aplicado: 5000, aplicadoEm: '2026-03-02', vencimento: '2027-03-02' },
    { id: 'c', nome: 'IPCA+7', tipo: 'tesouro', rentabilidade: 'hibrido', taxa: 7, aplicado: 20000, aplicadoEm: '2026-01-15', vencimento: '2030-01-15' },
    { id: 'd', nome: 'CDB com valor do extrato', tipo: 'cdb', rentabilidade: 'pos', percentual: 100, aplicado: 1000, aplicadoEm: '2026-01-15', vencimento: '2027-01-15', valorHoje: 1123.45 }
] });
const hoje = '2026-12-16';
const a = calcularRF(I.rf[0], idx, P, hoje);
// conta à mão: produto de (1 + taxa_dia × 110%) em cada dia útil de 15/01 (inclusive) a 16/12 (exclusive)
let f = 1; datas.forEach((d, i) => { if (d >= '2026-01-15' && d < hoje) f *= 1 + taxas[i] / 100 * 1.1; });
const esperado = Math.round(10000 * f * 100) / 100;
ok(a.valorHoje === esperado, `110% do CDI: valor hoje = R$ ${a.valorHoje} (conta à mão ${esperado})`);
ok(a.valorHoje! > 11530 && a.valorHoje! < 11545, 'valor hoje na faixa da prévia (~R$ 11.538)');
ok(a.periodos!.length === 3 && a.periodos![0].indice === 14.9 && a.periodos![2].indice === 14.4, 'mostra as 3 faixas de CDI desde a aplicação');
ok(a.periodos!.reduce((s, p) => s + p.du, 0) === datas.filter(d => d >= '2026-01-15' && d < hoje).length, 'dias úteis das faixas = dias com CDI publicado');
ok(a.indiceHoje === 14.4 && a.fonte === 'banco_central', 'projeção usa o CDI de hoje (14,40%) do Banco Central');
const du = diasUteis('2026-12-16', '2028-01-17');
const bruto = Math.round(a.valorHoje! * Math.pow(1 + (Math.pow(1.144, 1 / 252) - 1) * 1.1, du) * 100) / 100;
ok(Math.abs(a.bruto! - bruto) <= 0.05, `vencimento projetado R$ ${a.bruto} (≈ ${bruto})`);
ok(a.ir === 15 && a.liquido === Math.round((a.bruto! - (a.bruto! - 10000) * 0.15) * 100) / 100, 'IR 15% sobre o ganho (mais de 2 anos)');
ok(a.taxaAnual === 15.95, '110% do CDI de 14,40% = 15,95% ao ano');

const comPrem = calcularRF(I.rf[0], idx, { cdi: 13, ipca: null, em: '2026-12-01' }, hoje);
ok(comPrem.valorHoje === a.valorHoje && comPrem.fonte === 'premissa' && comPrem.indiceHoje === 13, 'CDI digitado nas premissas muda só a projeção, nunca o que já rendeu');

const b = calcularRF(I.rf[1], idx, P, hoje);
ok(b.isento && b.ir == null && b.liquido === b.bruto, 'LCI isenta: líquido = bruto');

const c = calcularRF(I.rf[2], idx, P, hoje);
ok(c.valorHoje! > 20000 * 1.06 && c.valorHoje! < 20000 * 1.12 && c.ipcaAcumulado! > 3 && c.ipcaAcumulado! < 4, `IPCA + 7%: valor hoje R$ ${c.valorHoje} · IPCA acumulado ${c.ipcaAcumulado}%`);
ok(c.indiceHoje! > 4 && c.indiceHoje! < 4.5, 'projeção do híbrido usa o IPCA dos últimos 12 meses');

const R = resumirInvestimentos(I, idx, hoje);
ok(R.rf[0].total === a.valorHoje && R.rf[0].resultado === Math.round((a.valorHoje! - 10000) * 100) / 100, 'total da carteira usa o valor calculado');
ok(R.rf[3].total === 1123.45, '"valor hoje" digitado (do extrato do banco) tem prioridade');

const semIdx = resumirInvestimentos(I, null, hoje);
ok(semIdx.rf[0].total === 10000 && semIdx.rfEstimativas[0].bruto == null, 'sem índices (Banco Central fora): volta para o aplicado e pede o CDI');

const vencido = calcularRF({ ...I.rf[0], vencimento: '2026-06-30' }, idx, P, hoje);
ok(vencido.ate! < '2026-06-30' && vencido.bruto === vencido.valorHoje, 'aplicação já vencida: conta só até o vencimento');

const s = serieDiariaDoSgs([{ data: '03/01/2017', valor: '0.050788' }, { data: '02/01/2017', valor: '0.050788' }, { data: 'x', valor: '1' }]);
ok(s.datas.join() === '2017-01-02,2017-01-03' && s.taxas[0] === 0.050788, 'lê a resposta do Banco Central (data dd/mm/aaaa, ordena, ignora lixo)');
const m = serieMensalDoSgs([{ data: '01/11/2026', valor: '0.18' }]);
ok(m.meses[0] === '2026-11' && m.taxas[0] === 0.18, 'lê o IPCA mensal');

if (falhas.length) { console.log('\n❌ ' + falhas.join('\n❌ ')); process.exit(1); }
console.log('\nteste-indices: ok');

// A tela (public/index.html) faz a mesma conta: compara com o servidor, centavo por centavo.
import { readFileSync } from 'node:fs';
{
    const h = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
    const ini = h.indexOf('const aliquotaIRInv'), fim = h.indexOf('/** Índices do Banco Central na tela');
    const arredLinha = h.slice(h.indexOf('const arredInv'), h.indexOf('\n', h.indexOf('const arredInv')));
    const { calcRFInv } = new Function(arredLinha + '\n' + h.slice(ini, fim) + '; return { calcRFInv };')();
    const falhasTela: string[] = [];
    for (const a of I.rf) for (const pr of [P, { cdi: 13, ipca: 5, em: null }]) {
        const s = calcularRF(a, idx, pr, hoje), t = calcRFInv(a, idx, pr, hoje);
        for (const k of ['valorHoje', 'bruto', 'liquido', 'taxaAnual', 'indiceHoje', 'ir'] as const)
            if ((s as any)[k] !== t[k]) falhasTela.push(`${a.nome} ${k}: servidor ${(s as any)[k]} ≠ tela ${t[k]}`);
    }
    if (falhasTela.length) { console.log('❌ ' + falhasTela.join('\n❌ ')); process.exit(1); }
    console.log('✅ a tela e o servidor dão o mesmo valor em todas as aplicações');
}
