// Caso real (dados fictícios): a leitura escreveu "Btg Pactual" em outubro e "Btg Pactual (eqi)" em novembro.
// Sem reconhecer que é o mesmo banco, as parcelas de outubro eram projetadas de novo em novembro e dezembro
// (Lode Abreu 3/4 e 4/4 duas vezes, Decathlon 3/4 de R$ 60,00 e de R$ 59,99…).
import { consolidar } from '../src/modules/consolidacao';
import { chaveDoBanco, nomeDoBanco } from '../src/modules/bancos';

const falhas: string[] = [];
const ok = (c: boolean, t: string) => { if (!c) falhas.push(t); else console.log('✅ ' + t); };
ok(chaveDoBanco('Btg Pactual') === chaveDoBanco('Btg Pactual (eqi)') && chaveDoBanco('BTG Pactual S.A.') === 'btg' && chaveDoBanco('Banco BTG') === 'btg', 'BTG escrito de jeitos diferentes é o mesmo banco');
ok(chaveDoBanco('Banco do Brasil') === chaveDoBanco('BB') && chaveDoBanco('Itaú Unibanco') === chaveDoBanco('Itau') && chaveDoBanco('Nu Pagamentos') === chaveDoBanco('Nubank'), 'BB, Itaú e Nubank com apelidos');
ok(chaveDoBanco('Banco Inter') !== chaveDoBanco('Banco do Brasil') && chaveDoBanco('C6 Bank') !== chaveDoBanco('Bradesco'), 'bancos diferentes continuam diferentes');
ok(nomeDoBanco('Btg Pactual (eqi)') === 'Btg Pactual', 'nome mostrado sem o que está entre parênteses');
const t = (est: string, valor: number, pa: number, pt: number, data: string, final = '0211') => ({ data, tipo: 'compra', secao: 'compras', valor, portador: 'RIMON', cartaoFinal: final, estabelecimento: est, categoria: 'Compras', parcelaAtual: pa, parcelaTotal: pt });
const out = { banco: 'Btg Pactual', produto: 'EQI', vencimento: '2026-10-15', valorTotal: 734.97, cartoes: [{ final: '0211', subtotal: 734.97 }, { final: '4250', subtotal: 0 }],
    transacoes: [t('Lode Abreu', 325, 2, 4, '2026-09-02'), t('Mundial', 244.99, 2, 6, '2026-09-05'), t('Riachuelo', 23.33, 2, 3, '2026-09-05'), t('Elux S S Expresso Lux', 16.35, 1, 3, '2026-09-18'), t('Elux', 16.30, 1, 3, '2026-09-20'), t('Decathlon', 60, 1, 4, '2026-10-06')], qualidadeRuim: false };
const nov = { banco: 'Btg Pactual (eqi)', produto: 'EQI', vencimento: '2026-11-15', valorTotal: 685.96, cartoes: [{ final: '0211', subtotal: 685.96 }, { final: '4250', subtotal: 0 }],
    transacoes: [t('Lode Abreu', 325, 3, 4, '2026-09-02'), t('Mundial', 244.99, 3, 6, '2026-09-05'), t('Riachuelo', 23.33, 3, 3, '2026-09-05'), t('Elux S S Expresso Lux', 16.35, 2, 3, '2026-09-18'), t('Elux', 16.30, 2, 3, '2026-09-20'), t('Decathlon', 59.99, 2, 4, '2026-10-06')], qualidadeRuim: false };
const ap = consolidar({ extratos: [], faturas: [out, nov] as any, idsDocumentos: { extratos: [], faturas: ['out', 'nov'] } });
const p = ap.resumo.parcelamentos;
const dez = p.porMes.find(m => m.mes === '2026-12')?.valor;
ok(p.itens.length === 6 && p.itens.every(i => i.parcelaAtual >= 2 && !(i.descricao === 'Lode Abreu' && i.parcelaAtual === 2)), `projeta só da fatura de novembro: ${p.itens.length} compras`);
ok(dez === 662.63, `dezembro = R$ ${dez} (Lode 325 + Mundial 244,99 + Elux 16,35 + Elux 16,30 + Decathlon 59,99 = 662,63; o próprio BTG diz "Dez - Próx. R$ 662,63")`);
ok(p.itens.every(i => i.banco === 'Btg Pactual'), 'nome do banco nas parcelas: "Btg Pactual"');
if (falhas.length) { console.error('❌ Nome do banco:\n - ' + falhas.join('\n - ')); process.exit(1); }
console.log('✅ Nome do banco: o mesmo cartão com o banco escrito diferente não duplica parcelas.');
