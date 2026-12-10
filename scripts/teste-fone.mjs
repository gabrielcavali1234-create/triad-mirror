// Telefones estrangeiros: o link do WhatsApp precisa levar o código do país certo.
import { readFileSync } from 'node:fs';
const h = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const pega = nome => { const i = h.indexOf(nome); let j = h.indexOf('\n}\n', i); return h.slice(i, j + 2); };
const src = h.slice(h.indexOf('const PAISES_FONE'), h.indexOf('\n', h.indexOf('const PAISES_FONE'))) + '\n' + pega('function partesFone') + '\n' + pega('function foneWhats');
const { partesFone, foneWhats } = new Function(src + '; return { partesFone, foneWhats };')();
let falhas = 0; const ok = (c, m) => { if (!c) { falhas++; console.log('FALHOU:', m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}: ${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`);
eq(foneWhats('(11) 98453-4567'), '5511984534567', 'brasileiro antigo');
eq(foneWhats('5511984534567'), '5511984534567', 'brasileiro já com 55');
eq(foneWhats('+61 424 774 682'), '61424774682', 'Austrália');
eq(foneWhats('+1 415 555 0101'), '14155550101', 'EUA');
eq(foneWhats('+351 912 345 678'), '351912345678', 'Portugal');
eq(foneWhats(''), '', 'vazio'); eq(foneWhats(null), '', 'nulo');
eq(partesFone('(11) 98453-4567'), ['55', '(11) 98453-4567'], 'partes BR');
eq(partesFone('+61 424 774 682'), ['61', '424 774 682'], 'partes AU');
eq(partesFone('+351 912 345 678'), ['351', '912 345 678'], 'partes PT (3 dígitos)');
eq(partesFone('+1 415 555 0101'), ['1', '415 555 0101'], 'partes EUA');
if (falhas) { console.log(falhas + ' falha(s)'); process.exit(1); } console.log('teste-fone: ok');
