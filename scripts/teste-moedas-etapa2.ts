// Moedas, etapa 2: dívida e jornada em outra moeda, convertidas pela cotação do cliente.
import { normalizarFicha } from '../src/modules/ficha';
import { situacaoDivida } from '../src/modules/dividas';
import { resumirJornada, sistemaDaFicha } from '../src/modules/jornada';
const falhas: string[] = [];
const ok = (c: boolean, t: string) => { if (!c) falhas.push(t); else console.log('✅ ' + t); };
const hoje = new Date(2026, 11, 10);
const f = normalizarFicha({
    cotacoes: { AUD: { valor: 3.76, em: '2026-12-10' }, USD: { valor: 5.42, em: '2026-12-10' } },
    dividas: [
        { tipo: 'veiculo', nome: 'Carro (Austrália)', moeda: 'AUD', saldoOriginal: 18000, parcelaOriginal: 600, aporteMensalOriginal: 100, saldo: 1, aportes: [{ data: '2026-11-05', original: 1000, obs: 'bônus' }] },
        { tipo: 'emprestimo', nome: 'Itaú', saldo: 10000, parcela: 1000, aportes: [{ data: '2026-11-05', valor: 500 }] },
        { tipo: 'outro', nome: 'Libra', moeda: 'GBP', saldoOriginal: 500, aportes: [{ data: '2026-11-05', original: 100 }] }
    ]
});
const [car, itau, lib] = f.dividas;
ok(car.saldo === 67680 && car.parcela === 2256 && car.aporteMensal === 376 && car.aportes![0].valor === 3760 && car.aportes![0].original === 1000, 'carro A$ 18.000 = R$ 67.680; parcela A$ 600 = R$ 2.256; aporte A$ 1.000 = R$ 3.760');
ok(itau.moeda === 'BRL' && itau.saldo === 10000 && itau.aportes![0].valor === 500 && itau.saldoOriginal === null, 'dívida em reais continua igual');
ok(lib.saldo === null && lib.aportes!.length === 1 && lib.aportes![0].valor === 0, 'libra sem cotação: o aporte não se perde, só fica sem valor em reais');
const s = situacaoDivida(car, hoje);
ok(s.saldo === 63920 && s.pago === 3760, `falta R$ ${s.saldo} (67.680 − 3.760)`);
ok(sistemaDaFicha(f, hoje).dividas === 63920 + 9500, 'jornada "hoje" soma as dívidas em reais (a de libra sem cotação fica de fora)');
const R = resumirJornada({ inicio: '2026-03', partida: { moeda: 'AUD', renda: 9000, gastos: 8000, reserva: 20000 },
    mudancas: [{ titulo: 'Seguro do carro', tipo: 'reducao', moeda: 'AUD', antes: 300, agora: 200, desde: '2026-06' }, { titulo: 'Celular', tipo: 'compra', moeda: 'USD', antes: 1000, agora: 700, desde: '2026-10' }, { titulo: 'Notebook', tipo: 'compra', moeda: 'EUR', antes: 1000, agora: 900, desde: '2026-10' }] },
    { dividas: null, reserva: null, investido: null }, 10, hoje, f.cotacoes as any);
ok(R.partida.sobra === 3760 && R.partida.reserva === 75200, 'partida em A$: sobra A$ 1.000 = R$ 3.760; reserva A$ 20.000 = R$ 75.200');
ok(R.mudancas[0].economiaMes === 376 && R.mudancas[0].jaEconomizou === 376 * 6 && (R.mudancas[0] as any).original.antes === 300, 'seguro A$ 300 → 200: R$ 376/mês, 6 meses; o valor original fica guardado');
ok(R.mudancas[1].economiaUnica === 1626 && R.mudancas[2].economiaUnica === 0 && R.semCotacao.includes('EUR'), 'celular US$ 300 = R$ 1.626; euro sem cotação fica de fora e avisa');
if (falhas.length) { console.error('❌ Moedas (etapa 2):\n - ' + falhas.join('\n - ')); process.exit(1); }
console.log('✅ Moedas, etapa 2: dívidas e jornada em outra moeda.');
