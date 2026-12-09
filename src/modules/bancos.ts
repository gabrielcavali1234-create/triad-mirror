// ══════════════════════════════════════════════════════════════════════════
// NOME DO BANCO — a leitura da fatura escreve o mesmo banco de jeitos diferentes
// de um mês para o outro ("Btg Pactual" em outubro, "Btg Pactual (eqi)" em
// novembro). Para agrupar o mesmo cartão (e não projetar as parcelas duas vezes)
// o sistema compara pela CHAVE do banco, não pelo texto.
// ══════════════════════════════════════════════════════════════════════════

/** Nome para mostrar: sem o que vem entre parênteses (ex.: "Btg Pactual (eqi)" → "Btg Pactual"). */
export function nomeDoBanco(nome?: string | null): string {
    return String(nome || '').replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
}

const APELIDOS: Record<string, string> = { bb: 'do brasil', 'brasil': 'do brasil', nu: 'nubank', cef: 'caixa', 'itau unibanco': 'itau' };

/** Chave para comparar bancos: "Btg Pactual", "BTG Pactual (EQI)" e "Banco BTG" → "btg". */
export function chaveDoBanco(nome?: string | null): string {
    let s = nomeDoBanco(nome).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
        .replace(/\b(s\.?\s?a\.?|s\/a|ltda|instituicao de pagamento|ip)\b/g, ' ').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
    s = s.replace(/^(banco|bco)\s+/, '');
    if (APELIDOS[s]) return APELIDOS[s];
    const p = s.split(' ');
    const chave = /^(do|da|de)$/.test(p[0] || '') ? p.slice(0, 2).join(' ') : (p[0] || '');
    return APELIDOS[chave] || chave;
}
