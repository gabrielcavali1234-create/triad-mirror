// Regras "lembrar sempre": a descrição vira uma chave e o próximo extrato já chega classificado.
import fs from 'fs';
import path from 'path';
import { chaveRegra, regraCasa, consolidar } from '../src/modules/consolidacao';

const falhas: string[] = [];
const igual = (a: any, b: any, msg: string) => { if (a !== b) falhas.push(`${msg}: esperava ${b}, veio ${a}`); };
igual(chaveRegra('Pagamento de conta Enel SP (Eletropaulo)'), 'ENEL SP', 'chave Enel');
igual(chaveRegra('Pagamento de conta COMGÁS'), 'COMGAS', 'chave Comgás');
igual(regraCasa('ENEL SP', 'PAGTO CONTA ENEL SP 11/2026'), true, 'Enel do mês seguinte');
igual(regraCasa('ENEL SP', 'ENEL RJ'), false, 'outra distribuidora');

const ex = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/extratos-exemplo.json'), 'utf8'));
const alvo = ex.itau.transacoes.find((t: any) => /ENEL|LUZ|ENERGIA|SABESP|VIVO|CLARO/i.test(t.descricao)) || ex.itau.transacoes.find((t: any) => t.tipo === 'DEBITO');
const chave = chaveRegra(alvo.descricao);
const r = consolidar({ extratos: [ex.itau], faturas: [], regras: [{ chave, classe: 'fixo', escopo: 'todos' }] });
const marcados = r.lancamentos.filter(l => l.classeRegra === chave);
if (!marcados.length) falhas.push(`nenhum lançamento classificado pela regra "${chave}"`);
if (marcados.some(l => l.classe !== 'fixo')) falhas.push('regra não aplicou a classe');
const comAjuste = consolidar({ extratos: [ex.itau], faturas: [], regras: [{ chave, classe: 'fixo', escopo: 'todos' }], ajustes: { [marcados[0]?.id]: { classe: 'variavel' } } });
if (comAjuste.lancamentos.find(l => l.id === marcados[0]?.id)?.classe !== 'variavel') falhas.push('ajuste da consultora deveria valer mais que a regra');

if (falhas.length) { console.error('❌ Regras:\n - ' + falhas.join('\n - ')); process.exit(1); }
console.log(`✅ Regras: "${chave}" classificou ${marcados.length} lançamento(s); ajuste manual vale mais que a regra.`);
