// Extrato de banco do exterior (dados fictícios, no formato do CommBank da Austrália):
// os valores vêm em A$ e precisam virar reais pela cotação do cadastro do cliente.
import { consolidar } from '../src/modules/consolidacao';
import { moedaDoExtrato } from '../src/modules/extrato';

const falhas: string[] = [];
const ok = (c: boolean, t: string) => { if (!c) falhas.push(t); else console.log('✅ ' + t); };
const tx = (data: string, descricao: string, valor: number, tipo: 'CREDITO' | 'DEBITO', categoria = 'Alimentação') => ({ data, descricao, valor, tipo, categoria });
const ext = {
    banco: 'CommBank', moeda: 'AUD', titular: 'JOAO PEDRO SILVA', relatorioFalado: '', qualidadeRuim: false,
    transacoes: [
        tx('2026-12-13', 'Woolworths (Maroubra Shopping Village)', 153.63, 'DEBITO'),
        tx('2026-12-13', 'Transfer from xx8858 CommBank app', 1000, 'CREDITO', 'Transferência'),
        tx('2026-12-09', 'Transfer to E Sigoli PayID Phone from CommBank app Joao Silva', 400, 'DEBITO', 'Transferência'),
        tx('2026-12-09', 'Transfer to Wise Australia Pty Ltd PayID Email from CommBank app Joao Pedro Silva', 10, 'DEBITO', 'Transferência'),
        tx('2026-11-28', 'Transfer to Joao Pedro Silva PayID Phone from CommBank app', 300, 'DEBITO', 'Transferência'),
        tx('2026-11-15', 'Google Australia', 10.99, 'DEBITO', 'Assinaturas')
    ]
};
const br = { banco: 'Itaú', titular: 'JOAO PEDRO SILVA', relatorioFalado: '', qualidadeRuim: false, transacoes: [tx('2026-12-01', 'PIX MERCADO', 50, 'DEBITO')] };

const cot = { AUD: { valor: 3.75, em: '2026-12-10' } };
const r = consolidar({ extratos: [ext as any, br as any], faturas: [], idsDocumentos: { extratos: ['d1', 'd2'] }, cotacoes: cot });
const l = (d: string) => r.lancamentos.find(x => x.descricao.startsWith(d))!;
ok(l('Woolworths').valor === 576.11 && l('Woolworths').valorOriginal === 153.63 && l('Woolworths').moeda === 'AUD' && l('Woolworths').cotacao === 3.75, 'A$ 153,63 × 3,75 = R$ 576,11 (arredondado ao centavo), original guardado');
ok(l('Google').valor === 41.21, 'A$ 10,99 × 3,75 = R$ 41,21');
ok(l('PIX MERCADO').valor === 50 && !l('PIX MERCADO').moeda, 'extrato brasileiro não muda');
ok(r.resumo.moedasSemCotacao.length === 0, 'com cotação não há aviso');
ok(l('Transfer from xx8858')?.alerta?.tipo === 'possivel_entre_contas', '"Transfer from xx8858" (conta mascarada) sugere entre contas');
ok(!l('Transfer to E Sigoli')?.alerta, 'PIX para outra pessoa NÃO vira entre contas só porque o banco põe o nome de quem enviou no fim');
ok(!l('Transfer to Wise')?.alerta, 'transferência para a Wise não é marcada sozinha (a consultora decide)');
ok(l('Transfer to Joao Pedro Silva')?.alerta?.tipo === 'possivel_entre_contas', 'transferência para o próprio titular sugere entre contas');

const sem = consolidar({ extratos: [ext as any], faturas: [], cotacoes: {} });
ok(sem.resumo.moedasSemCotacao.join() === 'AUD', 'sem cotação: avisa a moeda');
ok(sem.lancamentos.every(x => x.valor === 0 && x.semCotacao && x.valorOriginal! > 0), 'sem cotação: valor em reais fica zerado (nunca soma A$ como se fosse R$)');
ok(sem.resumo.totalSaidas === 0, 'sem cotação: nada entra nos totais');

ok(moedaDoExtrato('aud') === 'AUD' && moedaDoExtrato('xyz') === 'BRL' && moedaDoExtrato(undefined) === 'BRL', 'moeda inválida ou ausente = BRL');

if (falhas.length) { console.log('\n❌ ' + falhas.join('\n❌ ')); process.exit(1); }
console.log('\nteste-extrato-moeda: ok');
