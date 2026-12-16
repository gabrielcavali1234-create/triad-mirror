// ══════════════════════════════════════════════════════════════════════════
// JORNADA DO CLIENTE — onde estava quando entrou, o que a consultoria mudou e
// para onde isso leva. Tudo digitado pela consultora (muitos clientes quase não
// movimentam a conta, então nada aqui depende de extrato). Fica em ficha.jornada.
//
//  • Ponto de partida: mês de entrada + renda, gastos, dívidas, reserva, investido.
//  • Mudanças: antes × agora por mês, desde quando (ou um valor único, ex. venda).
//  • "Já economizou": meses completos desde a mudança até o mês passado.
//  • Dois caminhos (patrimônio = investido + reserva − dívidas), saindo do ponto
//    de partida: "se continuasse" usa a sobra de quando entrou; "com a consultoria"
//    usa essa sobra + a economia das mudanças (+ valores únicos no mês em que
//    aconteceram). O que é positivo rende a taxa dos simuladores; dívida sem juros.
// ══════════════════════════════════════════════════════════════════════════

import { situacaoDivida } from './dividas';
import { resumirInvestimentos, normalizarInvestimentos } from './investimentos';
import { indicesEmCache } from './indices';

export const TIPOS_MUDANCA = ['reducao', 'juros', 'renda', 'compra', 'unico'] as const;   // compra = gasto único mais barato (ex.: celular de 5.000 por 3.000)
export type TipoMudanca = typeof TIPOS_MUDANCA[number];

export interface Mudanca {
    id: string; titulo: string; explicacao: string; tipo: TipoMudanca;
    antes: number | null; agora: number | null;   // por mês (reducao/juros: pagava → paga; renda: recebia → recebe) · compra: uma vez (ia pagar → pagou)
    valor: number | null;                          // só no tipo "unico"
    desde: string | null;                          // YYYY-MM
    moeda?: string;                                // moeda dos valores (padrão: reais); convertida pela cotação do cliente
}
export interface Jornada {
    inicio: string | null;                         // YYYY-MM, definido pela consultora
    partida: { renda: number | null; gastos: number | null; dividas: number | null; reserva: number | null; investido: number | null; moeda?: string };
    hoje: { dividas: number | null; reserva: number | null; investido: number | null };   // vazio = usa o que está cadastrado no sistema
    mudancas: Mudanca[];
}

export const arred = (n: number) => Math.round((n + Math.sign(n) * Number.EPSILON) * 100) / 100;
const texto = (v: any, max: number) => String(v ?? '').trim().slice(0, max);
const mesOk = (x: any) => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(x || '')) ? String(x) : null;
function valor(v: any): number | null {
    if (v === null || v === undefined || v === '') return null;
    const n = typeof v === 'number' ? v : Number(String(v).replace(/[^\d,.-]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
    return Number.isFinite(n) && n >= 0 ? Math.round(Math.min(n, 1e12) * 100) / 100 : null;
}

const MOEDAS_J = ['BRL', 'USD', 'AUD', 'EUR', 'GBP', 'CAD'];
const moedaJ = (m: any) => MOEDAS_J.includes(m) ? m : 'BRL';
export type CotacoesJ = Record<string, { valor: number } | undefined>;

export function jornadaVazia(): Jornada {
    return { inicio: null, partida: { renda: null, gastos: null, dividas: null, reserva: null, investido: null }, hoje: { dividas: null, reserva: null, investido: null }, mudancas: [] };
}

export function normalizarJornada(v: any): Jornada {
    if (!v || typeof v !== 'object') return jornadaVazia();
    const p = v.partida || {}, h = v.hoje || {};
    const mudancas: Mudanca[] = (Array.isArray(v.mudancas) ? v.mudancas : []).flatMap((m: any, i: number) => {
        const titulo = texto(m?.titulo, 80);
        if (!titulo) return [];
        const tipo: TipoMudanca = (TIPOS_MUDANCA as readonly string[]).includes(m?.tipo) ? m.tipo : 'reducao';
        return [{
            id: texto(m?.id, 40).replace(/[^\w-]/g, '') || `md-${Date.now().toString(36)}${i}`, titulo, explicacao: texto(m?.explicacao, 200), tipo,
            antes: tipo === 'unico' ? null : valor(m?.antes), agora: tipo === 'unico' ? null : valor(m?.agora),
            valor: tipo === 'unico' ? valor(m?.valor) : null, desde: mesOk(m?.desde), moeda: moedaJ(m?.moeda)
        }];
    }).slice(0, 60);
    return {
        inicio: mesOk(v.inicio),
        partida: { renda: valor(p.renda), gastos: valor(p.gastos), dividas: valor(p.dividas), reserva: valor(p.reserva), investido: valor(p.investido), moeda: moedaJ(p.moeda) },
        hoje: { dividas: valor(h.dividas), reserva: valor(h.reserva), investido: valor(h.investido) },
        mudancas
    };
}

const idxMes = (m: string) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7)) - 1;
const mesDeIdx = (i: number) => `${Math.floor(i / 12)}-${String(i % 12 + 1).padStart(2, '0')}`;
/** Meses completos de `desde` até `ate`, contando os dois. */
export function mesesEntre(desde: string | null, ate: string): number {
    if (!desde) return 0;
    return Math.max(0, idxMes(ate) - idxMes(desde) + 1);
}
/** Economia de uma vez só (compra mais barata ou venda/valor único). */
export function economiaUnica(m: Mudanca): number {
    if (m.tipo === 'unico') return m.valor || 0;
    if (m.tipo === 'compra' && m.antes != null && m.agora != null) return arred(m.antes - m.agora);
    return 0;
}
/** Economia por mês de uma mudança (renda a mais conta como ganho). */
export function economiaMes(m: Mudanca): number {
    if (m.tipo === 'unico' || m.tipo === 'compra' || m.antes == null || m.agora == null) return 0;
    return arred(m.tipo === 'renda' ? m.agora - m.antes : m.antes - m.agora);
}

export interface Retrato { sobra: number | null; dividas: number | null; reserva: number | null; investido: number | null; patrimonio: number | null }
export interface ResumoJornada {
    configurada: boolean;
    semCotacao: string[];                                      // moedas usadas na jornada sem cotação
    inicio: string | null; ateMes: string; mesesDesdeInicio: number;
    mudancas: (Mudanca & { economiaMes: number; economiaAno: number; economiaUnica: number; meses: number; jaEconomizou: number })[];
    economiaMes: number; economiaAno: number; jaEconomizou: number; valoresUnicos: number;
    totalAntes: number; totalAgora: number;
    partida: Retrato; hoje: Retrato & { origem: { dividas: string; reserva: string; investido: string } };
    caminhos: { taxaAno: number; sobraAntes: number; sobraCom: number; semConsultoria: number[]; comConsultoria: number[] } | null;   // patrimônio mês a mês, 121 pontos (10 anos)
    diferenca: { anos: number; valor: number }[];
    marcos: { mes: string; texto: string }[];
}

export interface SistemaJornada { dividas: number | null; reserva: number | null; investido: number | null }

/**
 * Resumo da jornada.
 * @param hoje data de hoje (o "já economizou" vai até o mês anterior a este)
 * @param sistema valores já cadastrados (dívidas da ficha, reserva, investimentos)
 */
export function resumirJornada(bruta: any, sistema: SistemaJornada, taxaAno = 10, hoje = new Date(), cotacoes: CotacoesJ = {}): ResumoJornada {
    const J0 = normalizarJornada(bruta);
    // valores em outra moeda viram reais pela cotação do cliente (sem cotação: ficam de fora e avisam)
    const semCotacao = new Set<string>();
    const cv = (v: number | null, m?: string) => {
        if (v == null || !m || m === 'BRL') return v;
        const t = cotacoes?.[m]?.valor; if (!t) { semCotacao.add(m); return null; }
        return arred(v * t);
    };
    const pm = J0.partida.moeda;
    const J: Jornada = {
        ...J0,
        partida: { renda: cv(J0.partida.renda, pm), gastos: cv(J0.partida.gastos, pm), dividas: cv(J0.partida.dividas, pm), reserva: cv(J0.partida.reserva, pm), investido: cv(J0.partida.investido, pm), moeda: pm },
        mudancas: J0.mudancas.map(m => ({ ...m, antes: cv(m.antes, m.moeda), agora: cv(m.agora, m.moeda), valor: cv(m.valor, m.moeda), original: { antes: m.antes, agora: m.agora, valor: m.valor } } as any))
    };
    const atual = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}`;
    const ateMes = mesDeIdx(idxMes(atual) - 1);
    const mudancas = J.mudancas.map(m => {
        const eco = economiaMes(m), meses = mesesEntre(m.desde, ateMes);
        const ja = m.tipo === 'unico' || m.tipo === 'compra' ? (meses > 0 ? economiaUnica(m) : 0) : arred(eco * meses);
        return { ...m, economiaMes: eco, economiaAno: arred(eco * 12), economiaUnica: economiaUnica(m), meses, jaEconomizou: ja };
    });
    const soma = (xs: number[]) => arred(xs.reduce((s, x) => s + x, 0));
    const ecoMes = soma(mudancas.map(m => m.economiaMes));
    const p = J.partida;
    const sobraAntes = p.renda != null && p.gastos != null ? arred(p.renda - p.gastos) : null;
    const pat = (inv: number | null, res: number | null, div: number | null) => inv == null && res == null && div == null ? null : arred((inv || 0) + (res || 0) - (div || 0));
    const partida: Retrato = { sobra: sobraAntes, dividas: p.dividas, reserva: p.reserva, investido: p.investido, patrimonio: pat(p.investido, p.reserva, p.dividas) };
    const escolher = (manual: number | null, sis: number | null, ini: number | null): [number | null, string] =>
        manual != null ? [manual, 'digitado'] : sis != null ? [sis, 'sistema'] : [ini, ini != null ? 'partida' : 'vazio'];
    const [hDiv, oDiv] = escolher(J.hoje.dividas, sistema.dividas, p.dividas);
    const [hRes, oRes] = escolher(J.hoje.reserva, sistema.reserva, p.reserva);
    const [hInv, oInv] = escolher(J.hoje.investido, sistema.investido, p.investido);
    const hojeR = { sobra: sobraAntes != null ? arred(sobraAntes + ecoMes) : null, dividas: hDiv, reserva: hRes, investido: hInv, patrimonio: pat(hInv, hRes, hDiv), origem: { dividas: oDiv, reserva: oRes, investido: oInv } };

    // ── dois caminhos ──
    let caminhos: ResumoJornada['caminhos'] = null;
    const diferenca: ResumoJornada['diferenca'] = [];
    const marcos: ResumoJornada['marcos'] = [];
    if (J.inicio && sobraAntes != null && partida.patrimonio != null) {
        const r = Math.pow(1 + taxaAno / 100, 1 / 12) - 1;
        const unicos = new Map<number, number>();
        for (const m of mudancas) if ((m.tipo === 'unico' || m.tipo === 'compra') && economiaUnica(m) && m.desde) {
            const k = Math.max(0, idxMes(m.desde) - idxMes(J.inicio));
            unicos.set(k, (unicos.get(k) || 0) + economiaUnica(m));
        }
        const sobraCom = arred(sobraAntes + ecoMes);
        const proj = (ap: number, comUnicos: boolean) => {
            const o: number[] = []; let v = partida.patrimonio!;
            for (let i = 0; i <= 120; i++) {
                if (comUnicos && unicos.has(i)) v += unicos.get(i)!;
                o.push(arred(v));
                v = (v > 0 ? v * (1 + r) : v) + ap;
            }
            return o;
        };
        const sem = proj(sobraAntes, false), com = proj(sobraCom, true);
        caminhos = { taxaAno, sobraAntes, sobraCom, semConsultoria: sem, comConsultoria: com };
        for (const a of [1, 3, 5, 10]) diferenca.push({ anos: a, valor: arred(com[a * 12] - sem[a * 12]) });
        // marcos futuros no caminho "com a consultoria"
        const desdeIdx = Math.max(0, idxMes(atual) - idxMes(J.inicio));
        const fmt = (n: number) => { if (n < 1e6) return `R$ ${Math.round(n / 1000)} mil`; const mi = Math.round(n / 1e5) / 10; return `R$ ${String(mi).replace('.', ',')} ${mi >= 2 ? 'milhões' : 'milhão'}`; };
        const cruza = (alvo: number) => { for (let i = 1; i <= 120; i++) if (com[i - 1] < alvo && com[i] >= alvo) return i; return -1; };
        if (partida.patrimonio < 0) { const i = cruza(0); if (i > desdeIdx) marcos.push({ mes: mesDeIdx(idxMes(J.inicio) + i), texto: 'patrimônio fica positivo' }); }
        for (const alvo of [100000, 500000, 1000000]) {
            const i = cruza(alvo);
            if (i > desdeIdx && alvo > (partida.patrimonio || 0)) marcos.push({ mes: mesDeIdx(idxMes(J.inicio) + i), texto: `passa de ${fmt(alvo)}` });
        }
        if (com[120] > 0) marcos.push({ mes: mesDeIdx(idxMes(J.inicio) + 120), texto: `patrimônio de ${fmt(com[120])}` });
        marcos.sort((a, b) => a.mes.localeCompare(b.mes));
    }
    const comValores = mudancas.filter(m => m.tipo === 'reducao' || m.tipo === 'juros');   // "antes × agora" só soma gastos
    return {
        configurada: !!J.inicio || J.mudancas.length > 0, semCotacao: [...semCotacao],
        inicio: J.inicio, ateMes, mesesDesdeInicio: J.inicio ? Math.max(0, idxMes(atual) - idxMes(J.inicio)) : 0,
        mudancas, economiaMes: ecoMes, economiaAno: arred(ecoMes * 12),
        jaEconomizou: soma(mudancas.map(m => m.jaEconomizou)), valoresUnicos: soma(mudancas.filter(m => m.tipo === 'unico' || m.tipo === 'compra').map(m => economiaUnica(m))),
        totalAntes: soma(comValores.map(m => m.antes || 0)), totalAgora: soma(comValores.map(m => m.agora || 0)),
        partida, hoje: hojeR, caminhos, diferenca, marcos
    };
}

/** O que já está cadastrado no sistema: dívidas da ficha (com aportes), reserva da ficha e investimentos. */
export function sistemaDaFicha(ficha: any, hoje = new Date()): SistemaJornada {
    const divs = (ficha?.dividas || []).filter((d: any) => (d.saldo || 0) > 0);
    const inv = resumirInvestimentos(normalizarInvestimentos(ficha?.investimentos), indicesEmCache());
    return {
        dividas: divs.length ? arred(divs.reduce((s: number, d: any) => s + situacaoDivida(d, hoje).saldo, 0)) : null,
        reserva: typeof ficha?.reservaAtual === 'number' ? ficha.reservaAtual : null,
        investido: inv.vazio || !(inv.rv.length + inv.rf.length) ? null : inv.total
    };
}
