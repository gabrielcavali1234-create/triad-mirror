// ══════════════════════════════════════════════════════════════════════════
// INVESTIMENTOS DO CLIENTE — tudo digitado pela consultora (nada vem de cotação
// automática). Fica na ficha do cliente (ficha.investimentos).
//
//  • Renda variável: carteira atual (o que já tem) e "quer comprar".
//  • Renda fixa: aplicações atuais e "quer aplicar".
//  • Cada item é em reais ou em dólar. O que está em dólar é somado em reais
//    pela cotação que a consultora digita (com a data de quando atualizou).
//
// Conta: cada item é arredondado em centavos e os totais são a soma dos itens
// (assim o total da tela é sempre a soma das linhas que a pessoa vê).
// ══════════════════════════════════════════════════════════════════════════

export const TIPOS_RV = ['acao', 'fii', 'etf', 'bdr', 'acao_exterior', 'etf_exterior', 'reit', 'cripto', 'outro'] as const;
export const TIPOS_RF = ['cdb', 'tesouro', 'lci_lca', 'cri_cra', 'debenture', 'poupanca', 'previdencia', 'fundo', 'conta_dolar', 'outro'] as const;
export const MOEDAS = ['BRL', 'USD'] as const;
export type Moeda = typeof MOEDAS[number];

export interface AtivoRV {
    id: string; codigo: string; nome: string; tipo: typeof TIPOS_RV[number]; moeda: Moeda; corretora: string;
    quantidade: number | null; precoMedio: number | null; precoAtual: number | null; dataCompra: string | null;
}
export interface DesejoRV {
    id: string; codigo: string; nome: string; tipo: typeof TIPOS_RV[number]; moeda: Moeda;
    quantidade: number | null; precoAlvo: number | null; precoAtual: number | null; ate: string | null;   // YYYY-MM
}
export interface AplicacaoRF {
    id: string; nome: string; tipo: typeof TIPOS_RF[number]; moeda: Moeda; instituicao: string; rende: string;
    aplicado: number | null; valorHoje: number | null; vence: string | null; liquidez: string;              // vence YYYY-MM
}
export interface PlanoRF {
    id: string; nome: string; moeda: Moeda; valor: number | null; frequencia: 'mensal' | 'unica'; inicio: string | null; para: string;
}
export interface Investimentos {
    cotacaoDolar: number | null; cotacaoEm: string | null; atualizadoEm: string | null;
    rv: AtivoRV[]; rvQuer: DesejoRV[]; rf: AplicacaoRF[]; rfQuer: PlanoRF[];
}

export const arred = (n: number) => Math.round((n + Math.sign(n) * Number.EPSILON) * 100) / 100;
const texto = (v: any, max: number) => String(v ?? '').trim().slice(0, max);
const umDe = <T extends readonly string[]>(lista: T, v: any, padrao: T[number]): T[number] => (lista as readonly string[]).includes(v) ? v : padrao;
/** Número >= 0 (aceita "1.234,56"), com até `casas` decimais. */
export function numero(v: any, casas = 2): number | null {
    if (v === null || v === undefined || v === '') return null;
    const n = typeof v === 'number' ? v : Number(String(v).replace(/[^\d,.-]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
    if (!Number.isFinite(n) || n < 0) return null;
    const f = 10 ** casas;
    return Math.round(Math.min(n, 1e12) * f) / f;
}
const dataOk = (x: any) => /^\d{4}-\d{2}-\d{2}$/.test(String(x || '')) ? String(x) : null;
const mesOk = (x: any) => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(x || '')) ? String(x) : null;
const idOk = (x: any, pref: string, i: number) => texto(x, 40).replace(/[^\w-]/g, '') || `${pref}-${Date.now().toString(36)}${i}`;

export function investimentosVazio(): Investimentos {
    return { cotacaoDolar: null, cotacaoEm: null, atualizadoEm: null, rv: [], rvQuer: [], rf: [], rfQuer: [] };
}

/** Valida o que veio da tela. Item sem nome/código é descartado; campo inválido vira vazio. */
export function normalizarInvestimentos(v: any): Investimentos {
    if (!v || typeof v !== 'object') return investimentosVazio();
    const lista = (x: any) => Array.isArray(x) ? x : [];
    const rv: AtivoRV[] = lista(v.rv).flatMap((a: any, i: number) => {
        const codigo = texto(a?.codigo, 20).toUpperCase(), nome = texto(a?.nome, 80);
        if (!codigo && !nome) return [];
        return [{ id: idOk(a?.id, 'rv', i), codigo, nome, tipo: umDe(TIPOS_RV, a?.tipo, 'acao'), moeda: umDe(MOEDAS, a?.moeda, 'BRL'),
            corretora: texto(a?.corretora, 60), quantidade: numero(a?.quantidade, 8), precoMedio: numero(a?.precoMedio, 4),
            precoAtual: numero(a?.precoAtual, 4), dataCompra: dataOk(a?.dataCompra) }];
    }).slice(0, 200);
    const rvQuer: DesejoRV[] = lista(v.rvQuer).flatMap((a: any, i: number) => {
        const codigo = texto(a?.codigo, 20).toUpperCase(), nome = texto(a?.nome, 80);
        if (!codigo && !nome) return [];
        return [{ id: idOk(a?.id, 'rq', i), codigo, nome, tipo: umDe(TIPOS_RV, a?.tipo, 'acao'), moeda: umDe(MOEDAS, a?.moeda, 'BRL'),
            quantidade: numero(a?.quantidade, 8), precoAlvo: numero(a?.precoAlvo, 4), precoAtual: numero(a?.precoAtual, 4), ate: mesOk(a?.ate) }];
    }).slice(0, 100);
    const rf: AplicacaoRF[] = lista(v.rf).flatMap((a: any, i: number) => {
        const nome = texto(a?.nome, 80);
        if (!nome) return [];
        return [{ id: idOk(a?.id, 'rf', i), nome, tipo: umDe(TIPOS_RF, a?.tipo, 'outro'), moeda: umDe(MOEDAS, a?.moeda, 'BRL'),
            instituicao: texto(a?.instituicao, 60), rende: texto(a?.rende, 60), aplicado: numero(a?.aplicado), valorHoje: numero(a?.valorHoje),
            vence: mesOk(a?.vence), liquidez: texto(a?.liquidez, 60) }];
    }).slice(0, 200);
    const rfQuer: PlanoRF[] = lista(v.rfQuer).flatMap((a: any, i: number) => {
        const nome = texto(a?.nome, 80);
        if (!nome) return [];
        return [{ id: idOk(a?.id, 'fq', i), nome, moeda: umDe(MOEDAS, a?.moeda, 'BRL'), valor: numero(a?.valor),
            frequencia: (a?.frequencia === 'mensal' ? 'mensal' : 'unica') as PlanoRF['frequencia'], inicio: mesOk(a?.inicio), para: texto(a?.para, 120) }];
    }).slice(0, 100);
    const cot = numero(v.cotacaoDolar, 4);
    return { cotacaoDolar: cot && cot > 0 ? cot : null, cotacaoEm: dataOk(v.cotacaoEm), atualizadoEm: dataOk(v.atualizadoEm), rv, rvQuer, rf, rfQuer };
}

export interface LinhaCalc { id: string; moeda: Moeda; total: number | null; investido: number | null; resultado: number | null; pct: number | null; emReais: number | null }
export interface ResumoInvestimentos {
    rv: LinhaCalc[]; rf: LinhaCalc[];
    rvQuer: { id: string; custo: number | null; custoReais: number | null; noPreco: boolean | null; faltaCairPct: number | null }[];
    totalRV: number; totalRF: number; total: number;          // em reais (itens em dólar sem cotação ficam de fora: ver semCotacao)
    totalDolar: number; totalDolarReais: number;               // tudo que está em dólar
    resultadoRV: number | null;                                // em reais
    semCotacao: boolean;                                       // há item em dólar e não há cotação
    pesoRV: number | null; pesoRF: number | null; pesoDolar: number | null;   // % do total
    vazio: boolean;
}

const pctDe = (a: number, b: number) => b > 0 ? Math.round((a / b) * 1000) / 10 : null;

/** Totais da carteira. Valores em centavos; o que é em dólar vira reais pela cotação digitada. */
export function resumirInvestimentos(inv: Investimentos | null | undefined): ResumoInvestimentos {
    const I = inv || investimentosVazio();
    const cot = I.cotacaoDolar;
    const emReais = (v: number | null, m: Moeda) => v == null ? null : m === 'BRL' ? v : cot ? arred(v * cot) : null;
    let semCotacao = false;
    const rv: LinhaCalc[] = I.rv.map(a => {
        const total = a.quantidade != null && a.precoAtual != null ? arred(a.quantidade * a.precoAtual) : null;
        const investido = a.quantidade != null && a.precoMedio != null ? arred(a.quantidade * a.precoMedio) : null;
        const resultado = total != null && investido != null ? arred(total - investido) : null;
        if (a.moeda === 'USD' && !cot && total != null) semCotacao = true;
        return { id: a.id, moeda: a.moeda, total, investido, resultado, pct: resultado != null && investido ? Math.round((resultado / investido) * 1000) / 10 : null, emReais: emReais(total, a.moeda) };
    });
    const rf: LinhaCalc[] = I.rf.map(a => {
        const total = a.valorHoje ?? a.aplicado ?? null;
        const resultado = a.valorHoje != null && a.aplicado != null ? arred(a.valorHoje - a.aplicado) : null;
        if (a.moeda === 'USD' && !cot && total != null) semCotacao = true;
        return { id: a.id, moeda: a.moeda, total, investido: a.aplicado, resultado, pct: resultado != null && a.aplicado ? Math.round((resultado / a.aplicado) * 1000) / 10 : null, emReais: emReais(total, a.moeda) };
    });
    const rvQuer = I.rvQuer.map(d => {
        const preco = d.precoAtual ?? d.precoAlvo;
        const custo = d.quantidade != null && preco != null ? arred(d.quantidade * preco) : null;
        const noPreco = d.precoAtual != null && d.precoAlvo != null ? d.precoAtual <= d.precoAlvo : null;
        return { id: d.id, custo, custoReais: emReais(custo, d.moeda), noPreco,
            faltaCairPct: noPreco === false ? Math.round(((d.precoAtual! - d.precoAlvo!) / d.precoAtual!) * 1000) / 10 : null };
    });
    const soma = (xs: (number | null)[]) => arred(xs.reduce<number>((s, x) => s + (x || 0), 0));
    const totalRV = soma(rv.map(l => l.emReais)), totalRF = soma(rf.map(l => l.emReais)), total = arred(totalRV + totalRF);
    const dol = [...rv, ...rf].filter(l => l.moeda === 'USD');
    const totalDolar = soma(dol.map(l => l.total)), totalDolarReais = soma(dol.map(l => l.emReais));
    const resRV = rv.filter(l => l.resultado != null && (l.moeda === 'BRL' || cot));
    return {
        rv, rf, rvQuer, totalRV, totalRF, total, totalDolar, totalDolarReais,
        resultadoRV: resRV.length ? soma(resRV.map(l => emReais(l.resultado, l.moeda))) : null,
        semCotacao, pesoRV: pctDe(totalRV, total), pesoRF: pctDe(totalRF, total), pesoDolar: pctDe(totalDolarReais, total),
        vazio: !I.rv.length && !I.rf.length && !I.rvQuer.length && !I.rfQuer.length
    };
}
