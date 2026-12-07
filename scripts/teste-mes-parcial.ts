// Mês incompleto (ex.: extrato com só 01/12): aparece como "parcial" e não vira o mês da nota. Dados fictícios.
import { mesesDoCliente, mesFechado } from '../src/modules/app-cliente';

const L = (o: any) => ({ id: Math.random().toString(36).slice(2), situacao: 'incluido', categoria: 'Outros', descricao: 'x', valor: 0, ...o });
const lanc: any[] = [
    // novembro inteiro
    L({ origem: 'extrato', mesReferencia: '2026-11', data: '2026-11-01', direcao: 'entrada', classe: 'entrada', valor: 40000 }),
    L({ origem: 'extrato', mesReferencia: '2026-11', data: '2026-11-30', direcao: 'saida', classe: 'fixo', valor: 15000 }),
    L({ origem: 'fatura', mesReferencia: '2026-11', data: '2026-10-12', direcao: 'saida', categoria: 'Compras', valor: 5000 }),
    // dezembro: só 01/12 no extrato + a fatura que vence em dezembro
    L({ origem: 'extrato', mesReferencia: '2026-12', data: '2026-12-01', direcao: 'saida', classe: 'variavel', valor: 120 }),
    L({ origem: 'fatura', mesReferencia: '2026-12', data: '2026-11-10', direcao: 'saida', categoria: 'Compras', valor: 22730 }),
    // outubro: extrato de 18 dias com entrada
    L({ origem: 'extrato', mesReferencia: '2026-10', data: '2026-10-05', direcao: 'entrada', classe: 'entrada', valor: 30000 }),
    L({ origem: 'extrato', mesReferencia: '2026-10', data: '2026-10-22', direcao: 'saida', classe: 'fixo', valor: 9000 }),
];
const ms = mesesDoCliente(lanc, 0, null);
const falhas: string[] = [];
const ok = (c: boolean, t: string) => { if (!c) falhas.push(t); else console.log('✅ ' + t); };
const nov = ms.find(m => m.mes === '2026-11')!, dez = ms.find(m => m.mes === '2026-12')!, out = ms.find(m => m.mes === '2026-10')!;
ok(!nov.parcial && nov.diasExtrato === 30 && nov.sobra === 20000, `novembro fechado: 30 dias de extrato, sobrou ${nov.sobra}`);
ok(!!dez.parcial && dez.diasExtrato === 1 && dez.extratoAte === '2026-12-01' && dez.entrou === 0, 'dezembro parcial: extrato só até 01/12 e nenhuma entrada');
ok(!!out.parcial && out.diasExtrato === 18, 'outubro com 18 dias de extrato conta como parcial (mínimo 20)');
ok(mesFechado(ms)?.mes === '2026-11', 'o mês da nota e do padrão da tela é novembro, não dezembro');
ok(mesFechado([dez])?.mes === '2026-12', 'sem nenhum mês fechado, usa o último que houver');
const semEx = mesesDoCliente([L({ origem: 'fatura', mesReferencia: '2026-12', data: '2026-11-10', direcao: 'saida', valor: 100 })], 5000, null);
ok(!semEx[0].parcial && !!semEx[0].rendaEstimada, 'cliente só com fatura (sem extrato) continua usando a renda da ficha, sem "parcial"');
if (falhas.length) { console.error('❌ Mês parcial:\n - ' + falhas.join('\n - ')); process.exit(1); }
console.log('✅ Mês parcial: dezembro com só 01/12 não vira o mês da nota.');
