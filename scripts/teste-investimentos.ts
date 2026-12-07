// Investimentos (tudo manual): totais em reais e em dólar, resultado, "quer comprar" e o que vai para o app (dados fictícios).
import { normalizarInvestimentos, resumirInvestimentos } from '../src/modules/investimentos';
import { normalizarFicha } from '../src/modules/ficha';
import { investimentosDoApp } from '../src/modules/app-cliente';

const falhas: string[] = [];
const ok = (c: boolean, m: string) => { if (!c) falhas.push(m); else console.log('✅ ' + m); };
const bruto = {
    cotacaoDolar: '5,42', cotacaoEm: '2026-12-07', atualizadoEm: '2026-12-07',
    rv: [
        { codigo: 'itub4', nome: 'Itaú', tipo: 'acao', moeda: 'BRL', quantidade: 200, precoMedio: '31,20', precoAtual: '35,80' },
        { codigo: 'PETR4', nome: 'Petrobras', moeda: 'BRL', quantidade: 150, precoMedio: 38.5, precoAtual: 36.1 },
        { codigo: 'WEGE3', quantidade: 80, precoMedio: 42, precoAtual: 51.3 },
        { codigo: 'HGLG11', tipo: 'fii', quantidade: 30, precoMedio: 158, precoAtual: 162.4 },
        { codigo: 'AAPL', tipo: 'acao_exterior', moeda: 'USD', quantidade: 10, precoMedio: 180, precoAtual: 228.5 },
        { codigo: 'VOO', tipo: 'etf_exterior', moeda: 'USD', quantidade: 4, precoMedio: 450, precoAtual: 512 },
        { codigo: '', nome: '' }
    ],
    rvQuer: [
        { codigo: 'TAEE11', quantidade: 100, precoAlvo: 34, precoAtual: 33.5, ate: '2027-01' },
        { codigo: 'BBAS3', quantidade: 100, precoAlvo: 26, precoAtual: 27.4, ate: '2027-03' },
        { codigo: 'MSFT', moeda: 'USD', quantidade: 3, precoAlvo: 400, precoAtual: 415, ate: 'jun' }
    ],
    rf: [
        { nome: 'CDB Banco Inter', tipo: 'cdb', aplicado: 10000, valorHoje: '10.870,00', vence: '2027-12' },
        { nome: 'Tesouro IPCA+ 2035', tipo: 'tesouro', aplicado: 8000, valorHoje: 8540, vence: '2035-05' },
        { nome: 'LCI BB', tipo: 'lci_lca', aplicado: 5000, valorHoje: 5210 },
        { nome: 'Conta em dólar', tipo: 'conta_dolar', moeda: 'USD', aplicado: 1500, valorHoje: 1500 }
    ],
    rfQuer: [{ nome: 'Tesouro Selic', valor: 500, frequencia: 'mensal', inicio: '2027-01', para: 'Reserva' }, { nome: '' }]
};
const I = normalizarInvestimentos(bruto);
ok(I.rv.length === 6 && I.rv[0].codigo === 'ITUB4' && I.rv[0].moeda === 'BRL' && I.rfQuer.length === 1 && I.rvQuer[2].ate === null && I.cotacaoDolar === 5.42, 'normaliza: descarta item sem nome, código em maiúscula, "5,42" vira 5.42, mês inválido vira vazio');
const R = resumirInvestimentos(I);
ok(R.rv[0].total === 7160 && R.rv[0].resultado === 920 && R.rv[0].pct === 14.7, 'ITUB4: 200 × 35,80 = 7.160,00, +920,00 (14,7%)');
ok(R.rv[1].resultado === -360 && R.rv[1].pct === -6.2, 'PETR4: −360,00 (−6,2%)');
ok(R.rv[4].total === 2285 && R.rv[4].emReais === 12384.7, 'AAPL: US$ 2.285,00 = R$ 12.384,70 na cotação de 5,42');
ok(R.totalRV === 45035.86, `renda variável R$ ${R.totalRV} (esperado 45.035,86)`);
ok(R.totalRF === 32750, `renda fixa R$ ${R.totalRF} (esperado 32.750,00)`);
ok(R.total === 77785.86 && R.totalDolar === 5833 && R.totalDolarReais === 31614.86, `total R$ ${R.total}; em dólar US$ ${R.totalDolar} = R$ ${R.totalDolarReais}`);
ok(R.pesoRV === 57.9 && R.pesoRF === 42.1 && R.pesoDolar === 40.6, `pesos ${R.pesoRV}% / ${R.pesoRF}% / dólar ${R.pesoDolar}%`);
ok(R.rvQuer[0].noPreco === true && R.rvQuer[1].faltaCairPct === 5.1 && R.rvQuer[2].faltaCairPct === 3.6 && R.rvQuer[2].custoReais === 6747.9, 'quer comprar: TAEE11 no preço; BBAS3 falta 5,1%; MSFT falta 3,6% e custa R$ 6.747,90');
const somaLinhas = Math.round([...R.rv, ...R.rf].reduce((s, l) => s + (l.emReais || 0), 0) * 100) / 100;
ok(somaLinhas === R.total, 'total = soma das linhas que aparecem na tela (centavo a centavo)');
const semCot = resumirInvestimentos(normalizarInvestimentos({ ...bruto, cotacaoDolar: null }));
ok(semCot.semCotacao && semCot.total === 21551 + 24620 && semCot.totalDolar === 5833, 'sem cotação: avisa e não soma o que está em dólar no total em reais');
const f = normalizarFicha({ investimentos: bruto });
ok(f.investimentos.rv.length === 6 && normalizarFicha({}).investimentos.rv.length === 0, 'ficha guarda os investimentos (ficha antiga vem vazia)');
const app = investimentosDoApp(bruto)!;
ok(app.total === 77785.86 && app.rv[4].moeda === 'USD' && app.rvQuer[0].noPreco === true && app.rfQuer[0].frequencia === 'mensal', 'app recebe a carteira com os mesmos totais');
ok(investimentosDoApp({}) === null && investimentosDoApp(undefined) === null, 'sem investimentos: app não mostra a tela');

if (falhas.length) { console.error('\n❌ ' + falhas.join('\n❌ ')); process.exit(1); }
console.log('\nInvestimentos: tudo certo.');
