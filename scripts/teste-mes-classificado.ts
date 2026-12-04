// Mês do cliente pela classificação da consultora (igual à planilha). Dados fictícios.
import { mesesDoCliente } from '../src/modules/app-cliente';

const L = (o: any) => ({ id: Math.random().toString(36).slice(2), situacao: 'incluido', mesReferencia: '2026-11', categoria: 'Outros', descricao: 'x', valor: 0, ...o });
const lanc: any[] = [
    L({ origem: 'extrato', direcao: 'entrada', classe: 'entrada', valor: 10000 }),          // salário
    L({ origem: 'extrato', direcao: 'entrada', classe: 'entrada', valor: 4847.69 }),
    L({ origem: 'extrato', direcao: 'entrada', classe: 'fora', valor: 4235.75 }),           // não vai para a planilha
    L({ origem: 'extrato', direcao: 'entrada', classe: null, valor: 999 }),                 // sem classificação
    L({ origem: 'extrato', direcao: 'saida', classe: 'fixo', categoria: 'Moradia', valor: 3917.66 }),
    L({ origem: 'extrato', direcao: 'saida', classe: 'variavel', categoria: 'Mercado', valor: 6689.41 }),
    L({ origem: 'extrato', direcao: 'entrada', classe: 'variavel', categoria: 'Mercado', valor: 100 }), // devolução abate
    L({ origem: 'extrato', direcao: 'saida', classe: 'fora', categoria: 'Pagamento de fatura', valor: 8582.33 }),
    L({ origem: 'extrato', direcao: 'saida', classe: 'investimento', valor: 500 }),
    L({ origem: 'fatura', direcao: 'saida', parcelaCartao: true, categoria: 'Compras', valor: 1073.46 }),
    L({ origem: 'fatura', direcao: 'saida', categoria: 'Restaurante', valor: 439.26 }),
    L({ origem: 'extrato', direcao: 'saida', classe: 'variavel', valor: 50, situacao: 'excluido' }), // tirado do resumo
];
const parc = { itens: [{ descricao: 'TV', valorParcela: 200, parcelaAtual: 2, parcelaTotal: 5, inicio: '2026-09', fim: '2027-01' }] }; // lida na fatura de out → projeta nov–jan
const [m] = mesesDoCliente(lanc, 5024, parc);
const falhas: string[] = [];
const ok = (c: boolean, t: string) => { if (!c) falhas.push(t); else console.log('✅ ' + t); };
ok(m.entrou === 14847.69, `entrou = só o classificado como Entrada (${m.entrou})`);
ok(m.fixo === 3917.66 + 1073.46 + 200, `custo fixo = conta fixo + cartão parcelado + projeção (${m.fixo})`);
ok(m.variavel === 6589.41 + 439.26, `custo variável = conta variável (devolução abate) + cartão à vista (${m.variavel})`);
ok(m.gastou === Math.round((m.fixo! + m.variavel!) * 100) / 100 && m.investiu === 500, `gastou = fixo + variável; investimento à parte (${m.gastou})`);
ok(m.sobra === Math.round((m.entrou - m.gastou - 500) * 100) / 100, `sobrou = entrou − gastou − investimento (${m.sobra})`);
ok(m.foraEntrou === 4235.75 && m.foraSaiu === 8582.33 && m.semClasse === 1, 'fora da planilha e sem classificação contados à parte');
if (falhas.length) { console.error('❌ Mês classificado:\n - ' + falhas.join('\n - ')); process.exit(1); }
console.log('✅ Mês classificado: a conta do perfil é a mesma da planilha.');
