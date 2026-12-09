// Cotações do cliente num lugar só: renda, outras rendas, reserva, objetivos e investimentos em outra moeda viram reais.
import { normalizarFicha, rendaEmReais } from '../src/modules/ficha';
import { resumirInvestimentos } from '../src/modules/investimentos';
const falhas: string[] = [];
const ok = (c: boolean, t: string) => { if (!c) falhas.push(t); else console.log('✅ ' + t); };
// ficha antiga: cotação da renda (A$) e do dólar dos investimentos migram para as cotações
const antiga = normalizarFicha({ rendaMoeda: 'AUD', rendaOriginal: 9000, rendaCotacao: 3.76, rendaCotacaoEm: '2026-12-09', investimentos: { cotacaoDolar: 5.42, cotacaoEm: '2026-12-08', rv: [{ codigo: 'VOO', moeda: 'USD', quantidade: 4, precoAtual: 512 }] } });
ok(antiga.cotacoes.AUD?.valor === 3.76 && antiga.cotacoes.USD?.valor === 5.42 && antiga.cotacoes.USD?.em === '2026-12-08', 'ficha antiga: cotações da renda e do dólar passam para o quadro único');
ok(rendaEmReais(antiga) === 33840, 'renda A$ 9.000 continua R$ 33.840');
// tudo com as cotações novas
const f = normalizarFicha({
    cotacoes: { USD: { valor: '5,42', em: '2026-12-09' }, AUD: { valor: 3.76, em: '2026-12-09' }, EUR: { valor: 6.31, em: '2026-12-09' }, GBP: { valor: '' } },
    rendaMoeda: 'AUD', rendaOriginal: 9000, rendaCotacao: 9.99,
    outrasRendasMoeda: 'USD', outrasRendasOriginal: 1200, outrasRendas: 1,
    reservaAtualMoeda: 'USD', reservaAtualOriginal: 20000,
    objetivos: [{ tipo: 'aposentadoria', valor: 1, moeda: 'USD', original: 400000, prazo: '2036-12' }, { tipo: 'viagem', moeda: 'EUR', original: 5000 }, { tipo: 'carro', moeda: 'GBP', original: 30000 }],
    investimentos: { rv: [{ codigo: 'VOO', moeda: 'USD', quantidade: 4, precoAtual: 512 }], rf: [{ nome: 'Term deposit', moeda: 'AUD', aplicado: 15000 }, { nome: 'Wise', moeda: 'EUR', aplicado: 3000 }, { nome: 'Libra', moeda: 'GBP', aplicado: 100 }, { nome: 'CDB', aplicado: 1000 }] }
});
ok(f.rendaCotacao === 3.76 && rendaEmReais(f) === 33840, 'a renda usa a cotação do quadro (ignora a antiga digitada no campo)');
ok(f.outrasRendas === 6504 && f.reservaAtual === 108400, 'outras rendas US$ 1.200 = R$ 6.504; reserva US$ 20.000 = R$ 108.400');
ok(f.objetivos[0].valor === 2168000 && f.objetivos[1].valor === 31550 && f.objetivos[2].valor === null && f.objetivos[2].original === 30000, 'aposentadoria US$ 400 mil = R$ 2.168.000; viagem € 5.000 = R$ 31.550; meta em libra sem cotação fica sem valor em reais');
ok(!f.cotacoes.GBP, 'cotação vazia não é guardada');
const R = resumirInvestimentos(f.investimentos);
const pm = Object.fromEntries(R.porMoeda.map(x => [x.moeda, x.emReais]));
ok(pm.USD === 11100.16 && pm.AUD === 56400 && pm.EUR === 18930 && pm.GBP === 0, 'investimentos em US$, A$ e € convertidos; libra sem cotação');
ok(R.semCotacao && R.total === 11100.16 + 56400 + 18930 + 1000 && R.totalForaReais === 86430.16, `total R$ ${R.total} (libra fica de fora e avisa)`);
// mudar a cotação recalcula tudo
const g = normalizarFicha({ ...f, cotacoes: { ...f.cotacoes, USD: { valor: 5.5, em: '2026-12-10' } } });
ok(g.reservaAtual === 110000 && g.objetivos[0].valor === 2200000 && resumirInvestimentos(g.investimentos).porMoeda.find(x => x.moeda === 'USD')!.emReais === 11264, 'mudou o dólar para 5,50: reserva, aposentadoria e investimentos recalculados');
// em reais continua igual
const brl = normalizarFicha({ outrasRendas: 1500, reservaAtual: 2030000, objetivos: [{ tipo: 'aposentadoria', valor: 400000 }] });
ok(brl.outrasRendas === 1500 && brl.reservaAtual === 2030000 && brl.objetivos[0].valor === 400000 && brl.objetivos[0].moeda === 'BRL', 'valores em reais continuam como estão');
if (falhas.length) { console.error('❌ Cotações:\n - ' + falhas.join('\n - ')); process.exit(1); }
console.log('✅ Cotações do cliente: tudo certo.');
