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
export const MOEDAS = ['BRL', 'USD', 'AUD', 'EUR', 'GBP', 'CAD'] as const;
export type Moeda = typeof MOEDAS[number];

export interface AtivoRV {
    id: string; codigo: string; nome: string; tipo: typeof TIPOS_RV[number]; moeda: Moeda; corretora: string;
    quantidade: number | null; precoMedio: number | null; precoAtual: number | null; dataCompra: string | null;
}
export interface DesejoRV {
    id: string; codigo: string; nome: string; tipo: typeof TIPOS_RV[number]; moeda: Moeda;
    quantidade: number | null; precoAlvo: number | null; precoAtual: number | null; ate: string | null;   // YYYY-MM
}
export const RENTABILIDADES = ['pre', 'pos', 'hibrido'] as const;
export type Rentabilidade = typeof RENTABILIDADES[number];
export interface AplicacaoRF {
    id: string; nome: string; tipo: typeof TIPOS_RF[number]; moeda: Moeda; instituicao: string;
    rende: string;                                      // texto livre (aplicações antigas, sem tipo de rentabilidade)
    rentabilidade: Rentabilidade | null;                // pré-fixado / pós-fixado / híbrido
    taxa: number | null;                                // pré: % ao ano · híbrido: + % ao ano acima do índice
    indexador: 'CDI' | 'SELIC' | 'IPCA' | null;         // pós: CDI/Selic · híbrido: IPCA
    percentual: number | null;                          // pós: % do indexador (ex.: 110)
    aplicadoEm: string | null;                          // YYYY-MM-DD
    vencimento: string | null;                          // YYYY-MM-DD ("pode retirar em")
    vence: string | null;                               // YYYY-MM (derivado do vencimento; aplicações antigas)
    aplicado: number | null; valorHoje: number | null; liquidez: string;
}
export interface Premissas { cdi: number | null; ipca: number | null; em: string | null }   // % ao ano, digitadas
export interface PlanoRF {
    id: string; nome: string; moeda: Moeda; valor: number | null; frequencia: 'mensal' | 'unica'; inicio: string | null; para: string;
}
export interface Investimentos {
    cotacaoDolar: number | null; cotacaoEm: string | null; atualizadoEm: string | null;
    rv: AtivoRV[]; rvQuer: DesejoRV[]; rf: AplicacaoRF[]; rfQuer: PlanoRF[];
    premissas: Premissas;
    cotacoes?: Partial<Record<Moeda, number>>;   // R$ por unidade, vindas das cotações do cliente (ficha.cotacoes)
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
    return { cotacaoDolar: null, cotacaoEm: null, atualizadoEm: null, rv: [], rvQuer: [], rf: [], rfQuer: [], premissas: { cdi: null, ipca: null, em: null } };
}

/** Campos de rentabilidade de uma aplicação de renda fixa (validados conforme o tipo). */
function rentabilidadeDe(a: any) {
    const r: Rentabilidade | null = (RENTABILIDADES as readonly string[]).includes(a?.rentabilidade) ? a.rentabilidade : null;
    const vencimento = dataOk(a?.vencimento) || (mesOk(a?.vence) ? `${a.vence}-01` : null);
    return {
        rentabilidade: r,
        taxa: r === 'pre' || r === 'hibrido' ? numero(a?.taxa, 4) : null,
        indexador: (r === 'pos' ? (a?.indexador === 'SELIC' ? 'SELIC' : 'CDI') : r === 'hibrido' ? 'IPCA' : null) as AplicacaoRF['indexador'],
        percentual: r === 'pos' ? numero(a?.percentual, 2) : null,
        aplicadoEm: dataOk(a?.aplicadoEm),
        vencimento,
        vence: vencimento ? vencimento.slice(0, 7) : null
    };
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
            liquidez: texto(a?.liquidez, 60), ...rentabilidadeDe(a) }];
    }).slice(0, 200);
    const rfQuer: PlanoRF[] = lista(v.rfQuer).flatMap((a: any, i: number) => {
        const nome = texto(a?.nome, 80);
        if (!nome) return [];
        return [{ id: idOk(a?.id, 'fq', i), nome, moeda: umDe(MOEDAS, a?.moeda, 'BRL'), valor: numero(a?.valor),
            frequencia: (a?.frequencia === 'mensal' ? 'mensal' : 'unica') as PlanoRF['frequencia'], inicio: mesOk(a?.inicio), para: texto(a?.para, 120) }];
    }).slice(0, 100);
    const cot = numero(v.cotacaoDolar, 4);
    const pr = v.premissas || {};
    const premissas: Premissas = { cdi: numero(pr.cdi, 4), ipca: numero(pr.ipca, 4), em: dataOk(pr.em) };
    const cotacoes: Partial<Record<Moeda, number>> = {};
    for (const m of MOEDAS) if (m !== 'BRL') { const c = numero(v.cotacoes?.[m], 4); if (c && c > 0) cotacoes[m] = c; }
    if (!cotacoes.USD && cot && cot > 0) cotacoes.USD = cot;
    return { cotacaoDolar: cot && cot > 0 ? cot : null, cotacaoEm: dataOk(v.cotacaoEm), atualizadoEm: dataOk(v.atualizadoEm), rv, rvQuer, rf, rfQuer, premissas, cotacoes };
}

// ─── Renda fixa: rentabilidade, prazo e quanto vale no vencimento ─────────
const ISENTOS_IR = ['lci_lca', 'cri_cra', 'poupanca'];
const SEM_IR_TABELA = ['previdencia', 'fundo', 'conta_dolar'];   // IR próprio (come-cotas, tabela da previdência…): mostra só o bruto
/** Alíquota de IR pela tabela regressiva, pelo prazo total da aplicação. */
export function aliquotaIR(dias: number): number { return dias <= 180 ? 22.5 : dias <= 360 ? 20 : dias <= 720 ? 17.5 : 15; }
const diasEntre = (a: string, b: string) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);
/** Rentabilidade efetiva ao ano (%), sem arredondar, com as premissas digitadas. Pós usa dias úteis (252). */
export function taxaAnual(a: AplicacaoRF, p: Premissas): number | null {
    if (a.rentabilidade === 'pre') return a.taxa;
    if (a.rentabilidade === 'pos') {
        if (p.cdi == null || a.percentual == null) return null;
        const d = Math.pow(1 + p.cdi / 100, 1 / 252) - 1;
        return (Math.pow(1 + d * a.percentual / 100, 252) - 1) * 100;
    }
    if (a.rentabilidade === 'hibrido') {
        if (p.ipca == null || a.taxa == null) return null;
        return ((1 + p.ipca / 100) * (1 + a.taxa / 100) - 1) * 100;
    }
    return null;
}
export interface EstimativaRF { taxaAnual: number | null; prazoDias: number | null; bruto: number | null; ir: number | null; liquido: number | null; isento: boolean; soBruto: boolean }
/** Quanto vale no vencimento se ficar até o fim: aplicado × (1 + taxa)^(dias/365), menos IR sobre o ganho. */
export function estimarVencimento(a: AplicacaoRF, p: Premissas): EstimativaRF {
    const tx = taxaAnual(a, p), t = tx, isento = ISENTOS_IR.includes(a.tipo), soBruto = SEM_IR_TABELA.includes(a.tipo);
    const prazoDias = a.aplicadoEm && a.vencimento ? diasEntre(a.aplicadoEm, a.vencimento) : null;
    const taxaMostrar = tx == null ? null : Math.round(tx * 100 + 1e-7) / 100;
    if (t == null || a.aplicado == null || prazoDias == null || prazoDias <= 0) return { taxaAnual: taxaMostrar, prazoDias, bruto: null, ir: null, liquido: null, isento, soBruto };
    const bruto = arred(a.aplicado * Math.pow(1 + t / 100, prazoDias / 365));
    const ir = isento || soBruto ? null : aliquotaIR(prazoDias);
    const liquido = soBruto ? null : arred(bruto - (ir ? (bruto - a.aplicado) * ir / 100 : 0));
    return { taxaAnual: taxaMostrar, prazoDias, bruto, ir, liquido, isento, soBruto };
}
/** Texto da rentabilidade: "13,20% ao ano", "110% do CDI", "IPCA + 7%". */
export function textoRentabilidade(a: AplicacaoRF): string {
    const f = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
    if (a.rentabilidade === 'pre' && a.taxa != null) return `${f(a.taxa)}% ao ano`;
    if (a.rentabilidade === 'pos' && a.percentual != null) return `${a.percentual.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}% do ${a.indexador === 'SELIC' ? 'Selic' : 'CDI'}`;
    if (a.rentabilidade === 'hibrido' && a.taxa != null) return `IPCA + ${f(a.taxa)}%`;
    return a.rende || '';
}

export interface LinhaCalc { id: string; moeda: Moeda; total: number | null; investido: number | null; resultado: number | null; pct: number | null; emReais: number | null }
export interface ResumoInvestimentos {
    rv: LinhaCalc[]; rf: LinhaCalc[];
    rfEstimativas: EstimativaRF[];
    rfPorTipo: { tipo: Rentabilidade | 'sem'; total: number; pct: number | null; n: number }[];   // em reais
    rfNoVencimento: number | null;                             // soma das estimativas líquidas (em reais), se houver
    rvQuer: { id: string; custo: number | null; custoReais: number | null; noPreco: boolean | null; faltaCairPct: number | null }[];
    totalRV: number; totalRF: number; total: number;          // em reais (itens em dólar sem cotação ficam de fora: ver semCotacao)
    totalDolar: number; totalDolarReais: number;               // tudo que está em dólar americano
    porMoeda: { moeda: Moeda; total: number; emReais: number; cotacao: number | null; semCotacao: boolean }[];   // cada moeda estrangeira
    totalForaReais: number; pesoFora: number | null;           // tudo que não está em reais
    resultadoRV: number | null;                                // em reais
    semCotacao: boolean;                                       // há item em moeda estrangeira sem cotação
    pesoRV: number | null; pesoRF: number | null; pesoDolar: number | null;   // % do total
    vazio: boolean;
}

const pctDe = (a: number, b: number) => b > 0 ? Math.round((a / b) * 1000) / 10 : null;

/** Totais da carteira. Valores em centavos; o que é em dólar vira reais pela cotação digitada. */
export function resumirInvestimentos(inv: Investimentos | null | undefined): ResumoInvestimentos {
    const I = inv || investimentosVazio();
    const taxa = (m: Moeda): number | null => m === 'BRL' ? 1 : (I.cotacoes?.[m] ?? (m === 'USD' ? I.cotacaoDolar : null)) || null;
    const emReais = (v: number | null, m: Moeda) => { if (v == null) return null; if (m === 'BRL') return v; const t = taxa(m); return t ? arred(v * t) : null; };
    let semCotacao = false;
    const rv: LinhaCalc[] = I.rv.map(a => {
        const total = a.quantidade != null && a.precoAtual != null ? arred(a.quantidade * a.precoAtual) : null;
        const investido = a.quantidade != null && a.precoMedio != null ? arred(a.quantidade * a.precoMedio) : null;
        const resultado = total != null && investido != null ? arred(total - investido) : null;
        if (a.moeda !== 'BRL' && !taxa(a.moeda) && total != null) semCotacao = true;
        return { id: a.id, moeda: a.moeda, total, investido, resultado, pct: resultado != null && investido ? Math.round((resultado / investido) * 1000) / 10 : null, emReais: emReais(total, a.moeda) };
    });
    const rf: LinhaCalc[] = I.rf.map(a => {
        const total = a.valorHoje ?? a.aplicado ?? null;
        const resultado = a.valorHoje != null && a.aplicado != null ? arred(a.valorHoje - a.aplicado) : null;
        if (a.moeda !== 'BRL' && !taxa(a.moeda) && total != null) semCotacao = true;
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
    const fora = [...rv, ...rf].filter(l => l.moeda !== 'BRL');
    const porMoeda = MOEDAS.filter(m => m !== 'BRL' && fora.some(l => l.moeda === m)).map(m => {
        const ls = fora.filter(l => l.moeda === m);
        return { moeda: m, total: soma(ls.map(l => l.total)), emReais: soma(ls.map(l => l.emReais)), cotacao: taxa(m), semCotacao: !taxa(m) };
    });
    const totalForaReais = soma(porMoeda.map(x => x.emReais));
    const totalDolar = soma(dol.map(l => l.total)), totalDolarReais = soma(dol.map(l => l.emReais));
    const resRV = rv.filter(l => l.resultado != null && !!taxa(l.moeda));
    const premissas = I.premissas || { cdi: null, ipca: null, em: null };
    const rfEstimativas = I.rf.map(a => estimarVencimento(a, premissas));
    const rfPorTipo = (['pre', 'pos', 'hibrido', 'sem'] as const).map(tp => {
        const idx = I.rf.map((a, i) => i).filter(i => (I.rf[i].rentabilidade || 'sem') === tp);
        const total = soma(idx.map(i => rf[i].emReais));
        return { tipo: tp, total, pct: pctDe(total, totalRF), n: idx.length };
    }).filter(x => x.n > 0);
    const venc = I.rf.map((a, i) => ({ a, e: rfEstimativas[i] })).filter(x => (x.e.liquido ?? x.e.bruto) != null);
    const rfNoVencimento = venc.length ? soma(venc.map(x => emReais((x.e.liquido ?? x.e.bruto)!, x.a.moeda))) : null;
    return {
        rv, rf, rvQuer, rfEstimativas, rfPorTipo, rfNoVencimento, totalRV, totalRF, total, totalDolar, totalDolarReais, porMoeda, totalForaReais, pesoFora: pctDe(totalForaReais, total),
        resultadoRV: resRV.length ? soma(resRV.map(l => emReais(l.resultado, l.moeda))) : null,
        semCotacao, pesoRV: pctDe(totalRV, total), pesoRF: pctDe(totalRF, total), pesoDolar: pctDe(totalDolarReais, total),
        vazio: !I.rv.length && !I.rf.length && !I.rvQuer.length && !I.rfQuer.length
    };
}
