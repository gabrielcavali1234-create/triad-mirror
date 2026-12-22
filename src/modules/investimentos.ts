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
    objetivo?: string | null;                           // para qual objetivo da ficha (tipo: reserva, casa, aposentadoria…)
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
    objetivo?: string | null;                           // para qual objetivo da ficha (tipo: reserva, casa, aposentadoria…)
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
            precoAtual: numero(a?.precoAtual, 4), dataCompra: dataOk(a?.dataCompra), objetivo: /^[a-z_]{2,20}$/.test(String(a?.objetivo || '')) ? String(a.objetivo) : null }];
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
            liquidez: texto(a?.liquidez, 60), ...rentabilidadeDe(a), objetivo: /^[a-z_]{2,20}$/.test(String(a?.objetivo || '')) ? String(a.objetivo) : null }];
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
export interface EstimativaRF {
    taxaAnual: number | null; prazoDias: number | null; bruto: number | null; ir: number | null; liquido: number | null; isento: boolean; soBruto: boolean;
    // dez/2026 — com os índices do Banco Central (CDI, Selic, IPCA de verdade, dia a dia / mês a mês):
    valorHoje?: number | null;          // quanto vale hoje pela conta (o "valor hoje" digitado, se houver, tem prioridade no total)
    ate?: string | null;                // último dia com índice publicado usado na conta
    indiceHoje?: number | null;         // CDI/Selic ao ano de hoje (ou IPCA de 12 meses), usado para projetar o vencimento
    fonte?: 'banco_central' | 'premissa' | null;
    periodos?: { de: string; ate: string; indice: number; du: number }[];   // pós: cada faixa de CDI/Selic desde a aplicação
    ipcaAcumulado?: number | null;      // híbrido: IPCA acumulado desde a aplicação (%)
}

// ─── Índices do Banco Central (CDI, Selic, IPCA) ──────────────────────────
/** CDI/Selic dia a dia: datas ISO (só dias úteis, como o BC publica) e a taxa do dia em % (ex.: 0.054826). */
export interface SerieDiaria { datas: string[]; taxas: number[] }
/** IPCA mês a mês: 'YYYY-MM' e a variação do mês em % (ex.: 0.39). */
export interface SerieMensal { meses: string[]; taxas: number[] }
export interface Indices { cdi: SerieDiaria | null; selic: SerieDiaria | null; ipca: SerieMensal | null; em: string | null }
export const indicesVazios = (): Indices => ({ cdi: null, selic: null, ipca: null, em: null });
const anualDoDia = (d: number) => (Math.pow(1 + d / 100, 252) - 1) * 100;
const r2 = (n: number) => Math.round(n * 100 + 1e-7) / 100;
/** Dias úteis (seg–sex) de a (incluso) até b (exclusive). Sem feriados: usado só para projetar o que falta. */
export function diasUteis(a: string, b: string): number {
    let n = 0; const t0 = Date.parse(a + 'T00:00:00Z'), t1 = Date.parse(b + 'T00:00:00Z');
    for (let t = t0; t < t1; t += 864e5) { const w = new Date(t).getUTCDay(); if (w !== 0 && w !== 6) n++; }
    return n;
}
const diaSeguinte = (iso: string) => new Date(Date.parse(iso + 'T00:00:00Z') + 864e5).toISOString().slice(0, 10);
const diasNoMes = (m: string) => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0)).getUTCDate();
const proxMes = (m: string) => { const y = +m.slice(0, 4), mm = +m.slice(5, 7); return mm === 12 ? `${y + 1}-01` : `${y}-${String(mm + 1).padStart(2, '0')}`; };

/**
 * Renda fixa com os índices reais. Pós-fixado: o "% do CDI" (ou da Selic) é o que fica fixo; o valor de hoje
 * acumula o CDI de cada dia útil publicado pelo Banco Central, desde a aplicação (inclusive) até ontem.
 * O vencimento é projetado com o CDI de hoje (ou o das premissas, se a consultora digitou um).
 * Híbrido: IPCA de cada mês (proporcional nos meses quebrados) + a taxa fixa. Pré: a taxa combinada.
 */
export function calcularRF(a: AplicacaoRF, idx: Indices | null | undefined, p: Premissas, hoje: string): EstimativaRF {
    const isento = ISENTOS_IR.includes(a.tipo), soBruto = SEM_IR_TABELA.includes(a.tipo);
    const prazoDias = a.aplicadoEm && a.vencimento ? diasEntre(a.aplicadoEm, a.vencimento) : null;
    const base: EstimativaRF = { ...estimarVencimento(a, p), valorHoje: null, ate: null, indiceHoje: null, fonte: null };
    const fim = a.vencimento && a.vencimento < hoje ? a.vencimento : hoje;      // já venceu: conta até o vencimento
    const fechar = (valorHoje: number, taxaAno: number | null, brutoVenc: number | null, extra: Partial<EstimativaRF>): EstimativaRF => {
        const bruto = brutoVenc == null ? null : arred(brutoVenc);
        const ir = bruto == null || isento || soBruto || prazoDias == null ? null : aliquotaIR(prazoDias);
        const liquido = bruto == null || soBruto ? null : arred(bruto - (ir && a.aplicado != null ? Math.max(0, bruto - a.aplicado) * ir / 100 : 0));
        return { taxaAnual: taxaAno == null ? null : r2(taxaAno), prazoDias, bruto, ir, liquido, isento, soBruto, valorHoje: arred(valorHoje), ...extra };
    };
    if (a.aplicado == null || !a.aplicadoEm) return base;

    if (a.rentabilidade === 'pos' && a.percentual != null) {
        const serie = a.indexador === 'SELIC' ? idx?.selic : idx?.cdi;
        if (!serie || !serie.datas.length) return base;                          // sem índices: fica a conta antiga (premissas)
        let f = 1, ate: string | null = null;
        const periodos: { de: string; ate: string; indice: number; du: number }[] = [];
        for (let i = 0; i < serie.datas.length; i++) {
            const d = serie.datas[i];
            if (d < a.aplicadoEm || d >= fim) continue;
            const t = serie.taxas[i];
            f *= 1 + (t / 100) * (a.percentual / 100);
            ate = d;
            const ult = periodos.at(-1), anual = r2(anualDoDia(t));
            if (ult && ult.indice === anual) { ult.ate = d; ult.du++; } else periodos.push({ de: d, ate: d, indice: anual, du: 1 });
        }
        const valorHoje = a.aplicado * f;
        const ultTaxa = serie.taxas.at(-1)!;
        const indiceHoje = p.cdi != null && a.indexador !== 'SELIC' ? p.cdi : anualDoDia(ultTaxa);
        const fonte = p.cdi != null && a.indexador !== 'SELIC' ? 'premissa' as const : 'banco_central' as const;
        const dia = Math.pow(1 + indiceHoje / 100, 1 / 252) - 1;
        const taxaAno = (Math.pow(1 + dia * a.percentual / 100, 252) - 1) * 100;
        let bruto: number | null = null;
        if (a.vencimento) {
            const desde = ate ? diaSeguinte(ate) : a.aplicadoEm;
            const falta = a.vencimento > desde ? diasUteis(desde, a.vencimento) : 0;   // dias úteis que faltam, sem feriados
            bruto = valorHoje * Math.pow(1 + dia * a.percentual / 100, falta);
        }
        return fechar(valorHoje, taxaAno, bruto, { ate, indiceHoje: r2(indiceHoje), fonte, periodos });
    }

    if (a.rentabilidade === 'hibrido' && a.taxa != null) {
        const s = idx?.ipca;
        if (!s || !s.meses.length) return base;
        // IPCA mês a mês, proporcional aos dias de cada mês que a aplicação ficou; mês sem IPCA publicado usa o último.
        let fI = 1, m = a.aplicadoEm.slice(0, 7); const ultimo = s.taxas.at(-1)!;
        while (m <= fim.slice(0, 7)) {
            const ini = m === a.aplicadoEm.slice(0, 7) ? a.aplicadoEm : `${m}-01`;
            const fimMes = m === fim.slice(0, 7) ? fim : `${proxMes(m)}-01`;
            const frac = diasEntre(ini, fimMes) / diasNoMes(m);
            const k = s.meses.indexOf(m);
            if (frac > 0) fI *= Math.pow(1 + (k >= 0 ? s.taxas[k] : ultimo) / 100, frac);
            m = proxMes(m);
        }
        const dias = diasEntre(a.aplicadoEm, fim);
        const valorHoje = a.aplicado * fI * Math.pow(1 + a.taxa / 100, dias / 365);
        const ult12 = s.taxas.slice(-12).reduce((x, t) => x * (1 + t / 100), 1);
        const indiceHoje = p.ipca != null ? p.ipca : (ult12 - 1) * 100;
        const taxaAno = ((1 + indiceHoje / 100) * (1 + a.taxa / 100) - 1) * 100;
        const bruto = a.vencimento ? valorHoje * Math.pow(1 + taxaAno / 100, Math.max(0, diasEntre(fim, a.vencimento)) / 365) : null;
        return fechar(valorHoje, taxaAno, bruto, { ate: s.meses.at(-1)!, indiceHoje: r2(indiceHoje), fonte: p.ipca != null ? 'premissa' : 'banco_central', ipcaAcumulado: r2((fI - 1) * 100) });
    }

    if (a.rentabilidade === 'pre' && a.taxa != null) {
        const valorHoje = a.aplicado * Math.pow(1 + a.taxa / 100, Math.max(0, diasEntre(a.aplicadoEm, fim)) / 365);
        return { ...base, valorHoje: arred(valorHoje) };
    }
    return base;
}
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
export function resumirInvestimentos(inv: Investimentos | null | undefined, idx?: Indices | null, hoje?: string): ResumoInvestimentos {
    const I = inv || investimentosVazio();
    const hj = hoje || new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
    const premissas = I.premissas || { cdi: null, ipca: null, em: null };
    const rfEstimativas = I.rf.map(a => calcularRF(a, idx, premissas, hj));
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
    const rf: LinhaCalc[] = I.rf.map((a, i) => {
        // "valor hoje" digitado tem prioridade; sem ele, o valor calculado com os índices; sem índice, o aplicado
        const atual = a.valorHoje ?? rfEstimativas[i].valorHoje ?? null;
        const total = atual ?? a.aplicado ?? null;
        const resultado = atual != null && a.aplicado != null ? arred(atual - a.aplicado) : null;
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
