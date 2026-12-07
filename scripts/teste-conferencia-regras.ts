// Regras da conferência que vieram de faturas reais (valores reais, nomes trocados):
//  • BB: a anuidade parcelada entra nas "parcelas das próximas faturas" do banco;
//  • Itaú/Luiza: anuidade e tarifa do cartão entram no subtotal do cartão e nas parcelas;
//  • parcelas futuras: centavos de arredondamento do banco (1ª parcela maior) não acusam;
//  • linha "ignorada" pela consultora sai da conferência sem mudar o índice das outras.
import { conferirFatura } from '../src/modules/fatura';

const falhas: string[] = [];
const ok = (c: boolean, t: string) => { if (!c) falhas.push(t); else console.log('✅ ' + t); };
const T = (o: any) => ({ data: '2026-10-10', portador: 'CLIENTE', secao: 'compras', tipo: 'compra', categoria: 'Outros', ...o });

const bb: any = { banco: 'Banco do Brasil', cartoes: [{ final: '1111', portador: 'CLIENTE', subtotal: 529.85 }], valorTotal: 529.85, totalLancamentosAtuais: 529.85,
    saldoFaturaAnterior: 687.21, pagamentosEfetuados: 687.21, totalProximasFaturas: 947.16,
    transacoes: [T({ tipo: 'pagamento', secao: 'pagamentos', valor: 687.21, cartaoFinal: '1111' }), T({ valor: 197, cartaoFinal: '1111' }),
        T({ tipo: 'anuidade', valor: 24, cartaoFinal: '1111', parcelaAtual: 10, parcelaTotal: 12 }), T({ valor: 113.33, cartaoFinal: '1111', parcelaAtual: 6, parcelaTotal: 6 }),
        T({ valor: 149.86, cartaoFinal: '1111', parcelaAtual: 6, parcelaTotal: 12 }), T({ valor: 45.66, cartaoFinal: '1111', parcelaAtual: 3, parcelaTotal: 3 })] };
ok(conferirFatura(bb).bateu === true, 'BB: anuidade parcelada conta nas parcelas das próximas faturas (947,16)');

const itau: any = { banco: 'Itaú', cartoes: [{ final: '2222', portador: 'CLIENTE', subtotal: 982.87 }], valorTotal: 982.87, totalLancamentosAtuais: 982.87,
    saldoFaturaAnterior: 717.1, pagamentosEfetuados: 717.1, proximaFatura: 740.61, totalProximasFaturas: 6112.2, encargosTotal: 0,
    transacoes: [T({ valor: 189.76, cartaoFinal: '2222', parcelaAtual: 4, parcelaTotal: 10 }), T({ valor: 167, cartaoFinal: '2222', parcelaAtual: 3, parcelaTotal: 12 }),
        T({ valor: 48.51, cartaoFinal: '2222' }), T({ valor: 19.9, cartaoFinal: '2222' }), T({ valor: 14.99, cartaoFinal: '2222' }), T({ valor: 62.91, cartaoFinal: '2222' }),
        T({ valor: 367.86, cartaoFinal: '2222', parcelaAtual: 1, parcelaTotal: 10 }), T({ valor: 86.96, cartaoFinal: '2222' }),
        T({ tipo: 'anuidade', secao: 'produtos_servicos', valor: 15.99, cartaoFinal: '2222', parcelaAtual: 2, parcelaTotal: 12 }),
        T({ tipo: 'tarifa', secao: 'produtos_servicos', valor: 8.99, cartaoFinal: '2222' }),
        T({ tipo: 'pagamento', secao: 'pagamentos', valor: 717.1, cartaoFinal: '2222' })] };
const ci = conferirFatura(itau);
ok(ci.bateu === true, 'Itaú/Luiza: anuidade e tarifa no subtotal do cartão e nas parcelas: ' + (ci.bateu ? 'fecha' : ci.observacao));

// arredondamento: 20 compras parceladas, 90 parcelas restantes, banco imprime R$ 1,86 a menos
const muitas = Array.from({ length: 20 }, (_, i) => T({ valor: 100 + i, cartaoFinal: '3333', parcelaAtual: 2, parcelaTotal: i < 10 ? 6 : 7 }));
const restante = muitas.reduce((s, t: any) => s + t.valor * (t.parcelaTotal - t.parcelaAtual), 0);
const ar: any = { banco: 'Itaú', cartoes: [], transacoes: muitas, totalProximasFaturas: Math.round((restante - 1.86) * 100) / 100 };
const ca = conferirFatura(ar);
ok(ca.bateu === true && !!ca.verificacoes[0].nota, 'parcelas: R$ 1,86 em 90 parcelas é arredondamento do banco (fica anotado)');
ar.totalProximasFaturas = Math.round((restante - 40) * 100) / 100;
ok(conferirFatura(ar).bateu === false, 'parcelas: R$ 40 de diferença continua divergente');

// linha ignorada pela consultora
const dup: any = { banco: 'C6', cartoes: [{ final: '4444', portador: 'CLIENTE', subtotal: 100 }], valorTotal: 100, totalLancamentosAtuais: 100,
    transacoes: [T({ valor: 100, cartaoFinal: '4444' }), T({ valor: 177.19, cartaoFinal: '4444', ignorada: true })] };
ok(conferirFatura(dup).bateu === true, 'linha ignorada pela consultora sai da conferência');

if (falhas.length) { console.error('❌ Regras da conferência:\n - ' + falhas.join('\n - ')); process.exit(1); }
console.log('✅ Regras da conferência conferidas.');
