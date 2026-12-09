// Renda em moeda estrangeira: a renda em reais (usada em todas as contas) = valor na moeda × cotação digitada.
import { normalizarFicha, rendaEmReais } from '../src/modules/ficha';
const falhas: string[] = [];
const ok = (c: boolean, t: string) => { if (!c) falhas.push(t); else console.log('✅ ' + t); };
const f = normalizarFicha({ rendaMoeda: 'AUD', rendaOriginal: '9.000,00', rendaCotacao: '3,6612', rendaCotacaoEm: '2026-12-09' });
ok(f.rendaMoeda === 'AUD' && f.rendaOriginal === 9000 && f.rendaCotacao === 3.6612 && f.rendaCotacaoEm === '2026-12-09', 'guarda moeda, valor, cotação (4 casas) e data');
ok(rendaEmReais(f) === 32950.8, `A$ 9.000 × 3,6612 = R$ ${rendaEmReais(f)} (centavos certos)`);
ok(rendaEmReais(normalizarFicha({ rendaMoeda: 'USD', rendaOriginal: 1234.56, rendaCotacao: 5.4321 })) === 6706.25, "US$ 1.234,56 × 5,4321 = R$ 6.706,25");
ok(rendaEmReais(normalizarFicha({ rendaMoeda: 'EUR', rendaOriginal: 5000 })) === null, 'sem cotação: não mexe na renda em reais');
const brl = normalizarFicha({ rendaMoeda: 'BRL', rendaOriginal: 9000, rendaCotacao: 3 });
ok(brl.rendaOriginal === null && rendaEmReais(brl) === null, 'em reais: ignora valor/cotação de moeda');
ok(normalizarFicha({ rendaMoeda: 'XYZ' }).rendaMoeda === 'BRL' && normalizarFicha({}).rendaMoeda === 'BRL', 'moeda inválida ou ficha antiga: reais');
if (falhas.length) { console.error('❌ Renda em moeda:\n - ' + falhas.join('\n - ')); process.exit(1); }
console.log('✅ Renda em moeda estrangeira: tudo certo.');
