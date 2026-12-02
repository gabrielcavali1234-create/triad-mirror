// Fatura Itaú (dados fictícios, valores de um caso real que divergia):
//  • a mesma compra parcelada aparece duas vezes na mesma data (1/3 e 2/3) e o subtotal do cartão fica R$ 178,58 acima;
//  • há dois estornos de centavos e nenhuma linha de pagamento: não pode acusar "Pagamentos efetuados".
import { finalizarFatura, ResultadoFatura } from '../src/modules/fatura';

const c = (data: string, estabelecimento: string, valor: number, extra: any = {}) =>
    ({ data, tipo: 'compra', secao: 'compras', valor, portador: 'CLIENTE TESTE', categoria: 'Outros', cartaoFinal: '1111', estabelecimento, ...extra });
const f: ResultadoFatura = {
    banco: 'Itaú', titular: 'CLIENTE TESTE', vencimento: '2026-10-09',
    cartoes: [{ final: '1111', portador: 'CLIENTE TESTE', subtotal: 657.06, adicional: false }],
    transacoes: [
        c('2026-09-13', 'PET SHOP', 178.58, { parcelaAtual: 2, parcelaTotal: 3 }),
        c('2026-09-13', 'PET SHOP', 178.58, { parcelaAtual: 1, parcelaTotal: 3 }),
        c('2026-09-27', 'PET SHOP', 178.58, { parcelaAtual: 1, parcelaTotal: 3 }),
        c('2026-09-20', 'MERCADO', 300), c('2026-08-22', 'PET SHOP', 0.02, { tipo: 'estorno' }), c('2026-08-11', 'LOJA', 0.06, { tipo: 'estorno' })
    ] as any,
    valorTotal: 657.06, pagamentosEfetuados: 9240.57, saldoFaturaAnterior: 9240.57, totalLancamentosAtuais: 657.06,
    qualidadeRuim: false, relatorioFalado: ''
} as any;

const r = finalizarFatura(f);
const falhas: string[] = [];
if (r.conferencia?.bateu !== true) falhas.push('conferência não fechou: ' + r.conferencia?.observacao);
if (r.transacoes.some(t => t.parcelaAtual === 2)) falhas.push('a parcela 2/3 repetida não saiu');
if (r.transacoes.filter(t => t.estabelecimento === 'PET SHOP' && t.tipo === 'compra').length !== 2) falhas.push('a compra de 27/09 não pode sair');
if (r.conferencia?.verificacoes.some(v => v.nome === 'Pagamentos efetuados')) falhas.push('comparou pagamentos sem nenhuma linha de pagamento');
if (falhas.length) { console.error('❌ Parcela repetida:\n - ' + falhas.join('\n - ')); process.exit(1); }
console.log('✅ Parcela repetida: removida, estornos de centavos não viram pagamento; conferência fecha.');

// Bradesco (fictício, valores de um caso real): lançamentos batem, mas o pagamento do resumo não foi lido.
const g = finalizarFatura({
    banco: 'Bradesco', titular: 'CLIENTE TESTE', vencimento: '2026-10-01',
    cartoes: [{ final: '2222', portador: 'CLIENTE TESTE', subtotal: 3025.74, adicional: false }],
    transacoes: [{ ...c('2026-09-01', 'COMPRA', 3025.74), cartaoFinal: '2222' }] as any,
    valorTotal: 767.34, saldoFaturaAnterior: 2258.4, pagamentosEfetuados: 0, totalLancamentosAtuais: 3025.74, qualidadeRuim: false, relatorioFalado: ''
} as any);
if (g.conferencia?.bateu !== true || g.pagamentosEfetuados !== 4516.8 || !(g.conferencia?.ajustes || []).length) { console.error('❌ Pagamento do resumo não lido: ' + g.conferencia?.observacao); process.exit(1); }
console.log('✅ Pagamento do resumo não lido: deduzido pela conta do banco (R$ 4.516,80) e explicado.');
