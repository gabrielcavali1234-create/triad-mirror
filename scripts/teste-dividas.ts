// Dívidas da ficha: aportes abatem o saldo; previsão de quitação com parcela, aporte mensal e juros (dados fictícios).
import { situacaoDivida, preverQuitacao } from '../src/modules/dividas';
import { normalizarFicha } from '../src/modules/ficha';

const falhas: string[] = [];
const ok = (c: boolean, m: string) => { if (!c) falhas.push(m); else console.log('✅ ' + m); };
const hoje = new Date('2026-12-03T12:00:00Z');
const f = normalizarFicha({ dividas: [{ tipo: 'emprestimo', nome: 'Empréstimo / Fulana', saldo: '9.466,05', parcelasRestantes: 2, aporteMensal: 2733.02, juros: '0',
    criadaEm: '2026-11-24', aportes: [{ data: '2026-12-01', valor: 2000, obs: 'Pix' }, { data: 'ontem', valor: 5 }, { data: '2026-12-02', valor: -3 }] }] }, hoje);
const d = f.dividas[0];
ok(d.aportes!.length === 1 && d.criadaEm === '2026-11-24' && d.juros === 0, 'ficha guarda aportes válidos, juros e data de cadastro (descarta aporte inválido)');
const s = situacaoDivida(d, hoje);
ok(s.pago === 2000 && s.saldo === 7466.05 && s.pct === 21, `aporte abate o saldo: falta ${s.saldo} (${s.pct}% pago)`);
ok(Math.abs(s.parcela - 4733.025) < 0.01 && s.previsao?.termina === '2027-01' && s.soParcelas?.termina === '2027-02', `parcela = saldo ÷ parcelas; com aporte termina ${s.previsao?.termina}, só parcelas ${s.soParcelas?.termina}`);
ok(situacaoDivida({ ...d, parcela: null, parcelasRestantes: null, aporteMensal: null }, hoje).previsao === null, 'sem parcela nem aporte: sem previsão');
const j = preverQuitacao(10000, 500, 2, '2026-12');
ok(!!j && !j.nunca && j.meses === 26 && j.juros > 2800 && j.juros < 3000, `com juros de 2% ao mês: ${j?.meses} meses, ${j?.juros} de juros`);
ok(preverQuitacao(10000, 150, 2, '2026-12')?.nunca === true, 'pagamento menor que os juros: a dívida não termina');
if (falhas.length) { console.error('❌ Dívidas:\n - ' + falhas.join('\n - ')); process.exit(1); }
console.log('✅ Dívidas: aportes, previsão e juros conferidos.');
