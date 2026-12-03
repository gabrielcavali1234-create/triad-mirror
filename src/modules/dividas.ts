// ══════════════════════════════════════════════════════════════════════════
// DÍVIDAS DA FICHA — quanto já foi pago (aportes), quanto falta e quando termina.
//
//  • O "saldo" da ficha é o valor da dívida quando foi cadastrada. Cada aporte
//    registrado abate esse valor: quanto falta = saldo − aportes.
//  • Pagamento por mês = parcela (+ aporte extra por mês, se houver). Sem
//    parcela informada, usa saldo ÷ parcelas restantes, quando a ficha tem.
//  • Previsão mês a mês a partir do mês que vem: juros (% ao mês, opcional)
//    sobre o que falta, depois o pagamento. Se o pagamento não cobre os juros,
//    a dívida não termina ("nunca").
//  • A tela do sistema (public/index.html, situacaoDividaJs) faz a mesma conta
//    no navegador para a previsão responder na hora.
// ══════════════════════════════════════════════════════════════════════════
import type { Divida } from './ficha';

const arred = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const somarMeses = (m: string, n: number) => { const [a, b] = m.split('-').map(Number); const t = a * 12 + (b - 1) + n; return `${Math.floor(t / 12)}-${String(t % 12 + 1).padStart(2, '0')}`; };

export interface Previsao { termina: string | null; meses: number | null; juros: number; nunca: boolean }
export interface SituacaoDivida {
    original: number; pago: number; saldo: number; pct: number;
    parcela: number; aporteMensal: number; juros: number;
    previsao: Previsao | null;          // com parcela + aporte mensal
    soParcelas: Previsao | null;        // só com a parcela (para comparar)
}

/** Mês a mês: juros sobre o que falta, depois o pagamento. Máx. 50 anos. */
export function preverQuitacao(saldo: number, pagamento: number, jurosMes: number, mesAtual: string): Previsao | null {
    if (saldo <= 0.005) return { termina: mesAtual, meses: 0, juros: 0, nunca: false };
    if (!(pagamento > 0)) return null;
    const i = (jurosMes || 0) / 100;
    let s = saldo, juros = 0;
    for (let m = 1; m <= 600; m++) {
        const j = s * i; juros += j; s += j;
        if (pagamento <= j + 0.005) return { termina: null, meses: null, juros: arred(juros), nunca: true };
        s -= pagamento;
        if (arred(s) <= 0.01) return { termina: somarMeses(mesAtual, m), meses: m, juros: arred(juros), nunca: false };   // centavo de arredondamento não vira mais um mês
    }
    return { termina: null, meses: null, juros: arred(juros), nunca: true };
}

export function situacaoDivida(d: Divida, hoje = new Date()): SituacaoDivida {
    const original = d.saldo || 0;
    const pago = arred((d.aportes || []).reduce((a, x) => a + x.valor, 0));
    const saldo = arred(Math.max(0, original - pago));
    const parcela = d.parcela || (d.parcelasRestantes && original ? arred(original / d.parcelasRestantes) : 0);
    const aporteMensal = d.aporteMensal || 0, juros = d.juros || 0;
    const mes = hoje.toISOString().slice(0, 7);
    return {
        original, pago, saldo, pct: original > 0 ? Math.min(100, Math.round(pago / original * 100)) : 0,
        parcela, aporteMensal, juros,
        previsao: preverQuitacao(saldo, parcela + aporteMensal, juros, mes),
        soParcelas: aporteMensal > 0 ? preverQuitacao(saldo, parcela, juros, mes) : null
    };
}
