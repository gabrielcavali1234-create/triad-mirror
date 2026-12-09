// Jornada do cliente (manual): economia, "já economizou", os dois caminhos e marcos. Dados fictícios (mesmos da prévia).
import { resumirJornada, normalizarJornada, mesesEntre, sistemaDaFicha } from '../src/modules/jornada';
import { normalizarFicha } from '../src/modules/ficha';

const falhas: string[] = [];
const ok = (c: boolean, t: string) => { if (!c) falhas.push(t); else console.log('✅ ' + t); };
const J = {
    inicio: '2026-03',
    partida: { renda: '45.000,00', gastos: 47000, dividas: 85000, reserva: 0, investido: 20000 },
    hoje: { dividas: 62440, reserva: 12000 },
    mudancas: [
        { titulo: 'Convênio médico', tipo: 'reducao', antes: 6000, agora: 3000, desde: '2026-04' },
        { titulo: 'Juros do cartão', tipo: 'juros', antes: 1400, agora: 0, desde: '2026-04' },
        { titulo: 'Assinaturas', tipo: 'reducao', antes: 640, agora: 180, desde: '2026-04' },
        { titulo: 'Escola', tipo: 'reducao', antes: 5200, agora: 4600, desde: '2026-08' },
        { titulo: 'Seguro do carro', tipo: 'reducao', antes: 900, agora: 520, desde: '2026-05' },
        { titulo: '', antes: 1, agora: 0 }
    ]
};
const hoje = new Date(2026, 11, 9);   // 09/12/2026
const R = resumirJornada(J, { dividas: null, reserva: null, investido: null }, 10, hoje);
ok(normalizarJornada(J).mudancas.length === 5 && normalizarJornada(J).partida.renda === 45000, 'normaliza: descarta mudança sem nome, "45.000,00" vira 45000');
ok(mesesEntre('2026-04', '2026-11') === 8 && mesesEntre('2027-01', '2026-11') === 0, 'meses de abr a nov = 8; mudança futura = 0');
ok(R.ateMes === '2026-11' && R.mesesDesdeInicio === 9, 'conta até o mês passado (nov/26); 9 meses desde a entrada');
ok(R.economiaMes === 5840 && R.economiaAno === 70080, `economia R$ ${R.economiaMes}/mês e R$ ${R.economiaAno}/ano`);
ok(R.jaEconomizou === 43940 && R.mudancas[0].jaEconomizou === 24000 && R.mudancas[4].jaEconomizou === 2660, `já economizou R$ ${R.jaEconomizou} (convênio 24.000; seguro 2.660)`);
ok(R.totalAntes === 14140 && R.totalAgora === 8300, 'antes R$ 14.140 → agora R$ 8.300');
ok(R.partida.sobra === -2000 && R.partida.patrimonio === -65000, 'partida: falta R$ 2.000/mês, patrimônio −R$ 65.000');
ok(R.hoje.sobra === 3840 && R.hoje.patrimonio === -30440 && R.hoje.origem.dividas === 'digitado' && R.hoje.origem.investido === 'partida', 'hoje: sobra R$ 3.840, patrimônio −R$ 30.440 (investido sem cadastro usa o da partida)');
const d = Object.fromEntries(R.diferenca.map(x => [x.anos, Math.round(x.valor)]));
ok(d[1] === 70080 && d[3] === 215766 && d[5] === 381434 && d[10] === 915354, `diferença 1/3/5/10 anos: ${d[1]} / ${d[3]} / ${d[5]} / ${d[10]}`);
ok(Math.round(R.caminhos!.comConsultoria[120]) === 610354 && R.caminhos!.semConsultoria[120] === -305000, 'em 10 anos: R$ 610 mil com a consultoria × −R$ 305 mil se continuasse');
ok(R.marcos[0]?.mes === '2027-08' && R.marcos[0].texto === 'patrimônio fica positivo' && R.marcos.some(m => m.mes === '2029-08' && m.texto === 'passa de R$ 100 mil'), 'marcos: positivo em ago/27, R$ 100 mil em ago/29');
// valor único (venda) entra no caminho com a consultoria
const R2 = resumirJornada({ ...J, mudancas: [...J.mudancas, { titulo: 'Venda do 2º carro', tipo: 'unico', valor: 80000, desde: '2026-06' }] }, { dividas: null, reserva: null, investido: null }, 10, hoje);
ok(R2.jaEconomizou === 123940 && R2.economiaMes === 5840 && R2.caminhos!.comConsultoria[3] - R.caminhos!.comConsultoria[3] === 80000, 'venda de R$ 80 mil: soma no "já economizou" e entra no patrimônio no mês da venda');
// economia numa compra (uma vez): celular de 5.000 por 3.000
const R4 = resumirJornada({ ...J, mudancas: [...J.mudancas, { titulo: 'Celular', tipo: 'compra', antes: 5000, agora: 3000, desde: '2026-10' }, { titulo: 'Notebook', tipo: 'compra', antes: 9000, agora: 7000, desde: '2027-02' }] }, { dividas: null, reserva: null, investido: null }, 10, hoje);
const cel = R4.mudancas.find(m => m.titulo === 'Celular')!;
ok(cel.economiaMes === 0 && cel.economiaUnica === 2000 && cel.jaEconomizou === 2000 && R4.economiaMes === 5840, 'celular de 5.000 por 3.000: R$ 2.000 uma vez (não entra na economia por mês)');
ok(R4.jaEconomizou === 45940 && R4.mudancas.find(m => m.titulo === 'Notebook')!.jaEconomizou === 0, 'já economizado soma os R$ 2.000 do celular; compra futura ainda não conta');
ok(R4.caminhos!.comConsultoria[7] - R.caminhos!.comConsultoria[7] === 2000 && R4.totalAntes === R.totalAntes, 'entra no patrimônio no mês da compra; "antes × agora" mensal não muda');
// renda a mais
const R3 = resumirJornada({ inicio: '2026-03', partida: { renda: 10000, gastos: 9000 }, mudancas: [{ titulo: 'Aluguel do apto', tipo: 'renda', antes: 0, agora: 2500, desde: '2026-06' }] }, { dividas: null, reserva: null, investido: null }, 10, hoje);
ok(R3.economiaMes === 2500 && R3.hoje.sobra === 3500 && R3.totalAntes === 0, 'renda a mais: +R$ 2.500/mês na sobra (não entra no "antes × agora" de gastos)');
// sistema: dívidas com aportes, reserva e investimentos
const fic = normalizarFicha({ reservaAtual: 12000, dividas: [{ tipo: 'emprestimo', saldo: 50000, aportes: [{ data: '2026-10-01', valor: 5000 }] }], investimentos: { rf: [{ nome: 'CDB', aplicado: 20000 }] }, jornada: J });
const S = sistemaDaFicha(fic, hoje);
ok(S.dividas === 45000 && S.reserva === 12000 && S.investido === 20000, 'sistema: dívida 50.000 − aporte 5.000; reserva e investimentos da ficha');
ok(fic.jornada.mudancas.length === 5 && normalizarFicha({}).jornada.inicio === null, 'ficha guarda a jornada (ficha antiga vem vazia)');
ok(!resumirJornada({}, S, 10, hoje).configurada && resumirJornada({}, S, 10, hoje).caminhos === null, 'sem jornada: não aparece');
if (falhas.length) { console.error('❌ Jornada:\n - ' + falhas.join('\n - ')); process.exit(1); }
console.log('✅ Jornada: tudo certo.');
