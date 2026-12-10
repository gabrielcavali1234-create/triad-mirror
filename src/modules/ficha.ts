// ══════════════════════════════════════════════════════════════════════════
// FICHA DO CLIENTE — o que a "entrevista guiada" coleta além dos campos
// básicos do perfil (nome, CPF, telefone, e-mail, renda, objetivo, observação).
// Só o nome é obrigatório; tudo aqui é opcional.
//
// Usos: a reserva atual entra no plano sugerido (modules/plano.ts); os
// objetivos com valor e prazo dizem quanto guardar por mês.
// ══════════════════════════════════════════════════════════════════════════
import { ConfigCalendario, normalizarConfig } from './calendario';
import { Investimentos, normalizarInvestimentos } from './investimentos';
import { Jornada, normalizarJornada } from './jornada';

export const MOEDAS_RENDA = ['BRL', 'USD', 'AUD', 'EUR', 'GBP', 'CAD'] as const;
export type MoedaRenda = typeof MOEDAS_RENDA[number];
function valorMoeda(v: any, casas: number): number | null {
    const n = typeof v === 'number' ? v : v == null || v === '' ? NaN : Number(String(v).replace(/[^\d,.-]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
    if (!Number.isFinite(n) || n <= 0) return null;
    const f = 10 ** casas; return Math.round(Math.min(n, 1e12) * f) / f;
}
export const MOEDAS_FORA = ['USD', 'AUD', 'EUR', 'GBP', 'CAD'] as const;
export type MoedaFora = typeof MOEDAS_FORA[number];
/** Cotações do cliente (R$ por 1 unidade), digitadas pela consultora. Um lugar só para o sistema todo. */
export type Cotacoes = Partial<Record<MoedaFora, { valor: number; em: string | null }>>;
const arredF = (n: number) => Math.round((n + Math.sign(n) * Number.EPSILON) * 100) / 100;
/** Valor em reais de um valor em outra moeda (null = sem cotação). */
export function emReaisDe(moeda: string | null | undefined, original: number | null, cot: Cotacoes): number | null {
    if (original == null) return null;
    if (!moeda || moeda === 'BRL') return original;
    const c = cot[moeda as MoedaFora]?.valor;
    return c ? arredF(original * c) : null;
}

/** Renda em reais a partir da moeda estrangeira (null = renda em reais, não mexe). */
export function rendaEmReais(f: { rendaMoeda?: string; rendaOriginal?: number | null; rendaCotacao?: number | null } | null | undefined): number | null {
    if (!f || !f.rendaMoeda || f.rendaMoeda === 'BRL' || !f.rendaOriginal || !f.rendaCotacao) return null;
    return Math.round((f.rendaOriginal * f.rendaCotacao + Number.EPSILON) * 100) / 100;
}

export const FORMAS_RENDA = ['clt', 'autonomo', 'empresario', 'aposentado', 'outro'] as const;
export const TIPOS_DIVIDA = ['emprestimo', 'veiculo', 'imobiliario', 'consignado', 'cheque_especial', 'outro'] as const;
export const TIPOS_OBJETIVO = ['reserva', 'dividas', 'viagem', 'carro', 'casa', 'aposentadoria', 'outro'] as const;

export interface Divida {
    tipo: typeof TIPOS_DIVIDA[number];
    nome: string;                      // nome dado pela consultora (ex: "Empréstimo Itaú"); vazio = nome do tipo
    saldo: number | null;              // quanto falta pagar
    parcela: number | null;
    parcelasRestantes: number | null;
    juros?: number | null;             // % ao mês (opcional)
    aporteMensal?: number | null;      // quanto o cliente põe a mais por mês, além da parcela
    aportes?: AporteDivida[];          // pagamentos extras já feitos (abatem o saldo)
    criadaEm?: string | null;          // YYYY-MM-DD: quando a dívida entrou na ficha
    /** Dívida em outra moeda: os valores na moeda ficam em *Original; saldo/parcela/aporteMensal/aportes.valor são em reais (pela cotação). */
    moeda?: MoedaRenda;
    saldoOriginal?: number | null; parcelaOriginal?: number | null; aporteMensalOriginal?: number | null;
}

export interface AporteDivida { data: string; valor: number; obs: string; original?: number | null }

export interface Objetivo {
    tipo: typeof TIPOS_OBJETIVO[number];
    descricao: string;
    valor: number | null;              // em reais (convertido pela cotação, se a moeda não for real)
    prazo: string | null;              // YYYY-MM
    moeda?: MoedaRenda;                // moeda em que a meta foi informada
    original?: number | null;          // valor na moeda informada
}

export interface Ficha {
    nascimento: string | null;         // YYYY-MM-DD
    profissao: string;
    formaRenda: typeof FORMAS_RENDA[number] | null;
    dependentes: number | null;        // pessoas que dependem da renda, além do cliente
    outrasRendas: number | null;       // em reais
    reservaAtual: number | null;       // em reais
    outrasRendasMoeda: MoedaRenda; outrasRendasOriginal: number | null;   // valor na moeda informada
    reservaAtualMoeda: MoedaRenda; reservaAtualOriginal: number | null;
    cotacoes: Cotacoes;
    semDividas: boolean;               // marcou "nenhuma" (diferente de não ter respondido)
    dividas: Divida[];
    objetivos: Objetivo[];
    lgpd: boolean;                     // cliente autorizou o uso dos dados para a análise
    lgpdEm: string | null;             // quando autorizou
    // ── perfil do cliente
    cidade: string;
    obsRenda: string;                  // observações do passo "Renda e família"
    obsDinheiro: string;               // observações do passo "Dinheiro hoje"
    notas: Nota[];                     // anotações da consultora (aparecem na linha do tempo)
    proximoContato: { data: string | null; hora: string; duracao: number; motivo: string };   // hora HH:MM ('' = dia todo), duração em minutos
    atas: Ata[];                       // atas de reunião com o cliente
    calendario: ConfigCalendario;      // ajustes do calendário financeiro (saldo, contas incluídas, dias)
    investimentos: Investimentos;      // carteira do cliente, digitada pela consultora (modules/investimentos.ts)
    /** Renda em moeda estrangeira: o valor na moeda e a cotação digitada. renda_declarada (em reais) = original × cotação. */
    rendaMoeda: MoedaRenda;
    rendaOriginal: number | null;
    rendaCotacao: number | null;
    rendaCotacaoEm: string | null;
    jornada: Jornada;                  // ponto de partida e mudanças feitas pela consultoria (modules/jornada.ts)
    senhasPdf: string[];               // senhas de PDF que já abriram documentos deste cliente, CIFRADAS (core/pdf-senha.ts)
}

export interface Nota { texto: string; em: string; autor: string }

export const FORMATOS_REUNIAO = ['online', 'presencial', 'whatsapp', 'telefone'] as const;
export interface Combinado { texto: string; responsavel: string; prazo: string | null; feito: boolean; feitoEm: string | null }
export interface Ata {
    id: string;
    numero: number;
    titulo: string;
    data: string;                       // YYYY-MM-DD
    hora: string;                       // HH:MM ou ''
    duracao: number | null;             // minutos
    formato: typeof FORMATOS_REUNIAO[number] | null;
    participantes: string;
    temas: string[];
    assuntos: string[];
    combinados: Combinado[];
    proxima: { data: string | null; hora: string };
    observacoes: string;
    nota: number | null;                // nota de saúde financeira no dia
    autor: string;
    criadoEm: string;
}

const texto = (v: any, max: number) => String(v ?? '').trim().slice(0, max);
const dinheiro = (v: any): number | null => {
    if (v === null || v === undefined || v === '') return null;
    const n = typeof v === 'number' ? v : Number(String(v).replace(/[^\d,.-]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
    return Number.isFinite(n) && n >= 0 ? Math.round(Math.min(n, 1e10) * 100) / 100 : null;
};
const inteiro = (v: any, max: number): number | null => {
    if (v === null || v === undefined || v === '') return null;
    const n = Math.round(Number(v));
    return Number.isFinite(n) && n >= 0 ? Math.min(n, max) : null;
};
const umDe = <T extends readonly string[]>(lista: T, v: any): T[number] | null => (lista as readonly string[]).includes(v) ? v : null;

/** Valida o que veio da tela. Campo inválido vira vazio; nunca recusa a ficha inteira. */
export function normalizarFicha(v: any, agora = new Date()): Ficha {
    const nasc = /^\d{4}-\d{2}-\d{2}$/.test(String(v?.nascimento || '')) ? String(v.nascimento) : null;
    const nascOk = nasc && nasc >= '1900-01-01' && nasc <= agora.toISOString().slice(0, 10) ? nasc : null;
    // ── cotações: um lugar só. Migra as antigas (cotação da renda e do dólar dos investimentos). ──
    const moedaOk = (m: any): MoedaRenda => (MOEDAS_RENDA as readonly string[]).includes(m) ? m : 'BRL';
    const dataCot = (x: any) => /^\d{4}-\d{2}-\d{2}$/.test(String(x || '')) ? String(x) : null;
    const cotacoes: Cotacoes = {};
    for (const m of MOEDAS_FORA) { const c = v?.cotacoes?.[m]; const val = valorMoeda(c?.valor ?? c, 4); if (val) cotacoes[m] = { valor: val, em: dataCot(c?.em) }; }
    if (moedaOk(v?.rendaMoeda) !== 'BRL' && !cotacoes[v.rendaMoeda as MoedaFora]) { const val = valorMoeda(v?.rendaCotacao, 4); if (val) cotacoes[v.rendaMoeda as MoedaFora] = { valor: val, em: dataCot(v?.rendaCotacaoEm) }; }
    if (!cotacoes.USD) { const val = valorMoeda(v?.investimentos?.cotacaoDolar, 4); if (val) cotacoes.USD = { valor: val, em: dataCot(v?.investimentos?.cotacaoEm) }; }
    const outrasRendasMoeda = moedaOk(v?.outrasRendasMoeda), reservaAtualMoeda = moedaOk(v?.reservaAtualMoeda);
    const outrasRendasOriginal = outrasRendasMoeda === 'BRL' ? null : valorMoeda(v?.outrasRendasOriginal, 2);
    const reservaAtualOriginal = reservaAtualMoeda === 'BRL' ? null : valorMoeda(v?.reservaAtualOriginal, 2);
    const rendaMoeda = moedaOk(v?.rendaMoeda), cotRenda = rendaMoeda !== 'BRL' ? cotacoes[rendaMoeda as MoedaFora] : undefined;
    const invBruto = normalizarInvestimentos(v?.investimentos);
    const investimentos = { ...invBruto, cotacaoDolar: cotacoes.USD?.valor ?? null, cotacaoEm: cotacoes.USD?.em ?? null,
        cotacoes: Object.fromEntries(MOEDAS_FORA.filter(m => cotacoes[m]).map(m => [m, cotacoes[m]!.valor])) };
    const dividas: Divida[] = (Array.isArray(v?.dividas) ? v.dividas : []).flatMap((d: any) => {
        const tipo = umDe(TIPOS_DIVIDA, d?.tipo);
        if (!tipo) return [];
        const dataOk = (x: any) => /^\d{4}-\d{2}-\d{2}$/.test(String(x || '')) ? String(x) : null;
        const juros = d?.juros === null || d?.juros === undefined || d?.juros === '' ? null : Number(String(d.juros).replace(',', '.'));
        const moeda = moedaOk(d?.moeda), fora = moeda !== 'BRL';
        const conv = (o: number | null) => emReaisDe(moeda, o, cotacoes);
        const aportes: AporteDivida[] = (Array.isArray(d?.aportes) ? d.aportes : []).flatMap((a: any) => {
            const data = dataOk(a?.data);
            if (fora) { const original = valorMoeda(a?.original, 2); return data && original ? [{ data, valor: conv(original) ?? 0, obs: texto(a?.obs, 120), original }] : []; }
            const valor = dinheiro(a?.valor);
            return data && valor && valor > 0 ? [{ data, valor, obs: texto(a?.obs, 120) }] : [];
        }).sort((a: AporteDivida, b: AporteDivida) => a.data.localeCompare(b.data)).slice(-300);
        const saldoOriginal = fora ? valorMoeda(d?.saldoOriginal, 2) : null, parcelaOriginal = fora ? valorMoeda(d?.parcelaOriginal, 2) : null, aporteMensalOriginal = fora ? valorMoeda(d?.aporteMensalOriginal, 2) : null;
        return [{ tipo, nome: texto(d?.nome, 60), saldo: fora ? conv(saldoOriginal) : dinheiro(d?.saldo), parcela: fora ? conv(parcelaOriginal) : dinheiro(d?.parcela), parcelasRestantes: inteiro(d?.parcelasRestantes, 600),
            juros: juros !== null && Number.isFinite(juros) && juros >= 0 ? Math.min(20, Math.round(juros * 100) / 100) : null,
            aporteMensal: fora ? conv(aporteMensalOriginal) : dinheiro(d?.aporteMensal), aportes, criadaEm: dataOk(d?.criadaEm),
            moeda, saldoOriginal, parcelaOriginal, aporteMensalOriginal }];
    }).slice(0, 8);
    const objetivos: Objetivo[] = (Array.isArray(v?.objetivos) ? v.objetivos : []).flatMap((o: any) => {
        const tipo = umDe(TIPOS_OBJETIVO, o?.tipo);
        if (!tipo) return [];
        const prazo = /^\d{4}-(0[1-9]|1[0-2])$/.test(String(o?.prazo || '')) ? String(o.prazo) : null;
        const moeda = moedaOk(o?.moeda), original = moeda === 'BRL' ? null : valorMoeda(o?.original, 2);
        return [{ tipo, descricao: texto(o?.descricao, 120), valor: moeda === 'BRL' ? dinheiro(o?.valor) : emReaisDe(moeda, original, cotacoes), prazo, moeda, original }];
    }).slice(0, 3);
    const lgpd = !!v?.lgpd;
    const notas: Nota[] = (Array.isArray(v?.notas) ? v.notas : []).flatMap((n: any) => {
        const t = texto(n?.texto, 1000);
        const em = typeof n?.em === 'string' && !Number.isNaN(Date.parse(n.em)) ? n.em : agora.toISOString();
        return t ? [{ texto: t, em, autor: texto(n?.autor, 80) }] : [];
    }).slice(-100);
    const dataOk = (x: any) => /^\d{4}-\d{2}-\d{2}$/.test(String(x || '')) ? String(x) : null;
    const horaOk = (x: any) => /^\d{2}:\d{2}$/.test(String(x || '')) ? String(x) : '';
    const atas: Ata[] = (Array.isArray(v?.atas) ? v.atas : []).flatMap((a: any, i: number) => {
        const data = dataOk(a?.data);
        if (!data) return [];
        const nota = Number(a?.nota);
        return [{
            id: texto(a?.id, 40) || ('ata-' + Date.now().toString(36) + i),
            numero: inteiro(a?.numero, 9999) || i + 1,
            titulo: texto(a?.titulo, 120) || 'Reunião',
            data, hora: horaOk(a?.hora), duracao: inteiro(a?.duracao, 1440),
            formato: umDe(FORMATOS_REUNIAO, a?.formato),
            participantes: texto(a?.participantes, 300),
            temas: (Array.isArray(a?.temas) ? a.temas : []).map((t: any) => texto(t, 40)).filter(Boolean).slice(0, 15),
            assuntos: (Array.isArray(a?.assuntos) ? a.assuntos : []).map((t: any) => texto(t, 2000)).filter(Boolean).slice(0, 30),
            combinados: (Array.isArray(a?.combinados) ? a.combinados : []).flatMap((c: any) => {
                const t = texto(c?.texto, 300);
                return t ? [{ texto: t, responsavel: texto(c?.responsavel, 80), prazo: dataOk(c?.prazo), feito: !!c?.feito, feitoEm: c?.feito ? (dataOk(c?.feitoEm) || agora.toISOString().slice(0, 10)) : null }] : [];
            }).slice(0, 30),
            proxima: { data: dataOk(a?.proxima?.data), hora: horaOk(a?.proxima?.hora) },
            observacoes: texto(a?.observacoes, 2000),
            nota: Number.isFinite(nota) && a?.nota !== null && a?.nota !== '' ? Math.max(0, Math.min(100, Math.round(nota))) : null,
            autor: texto(a?.autor, 80),
            criadoEm: typeof a?.criadoEm === 'string' && !Number.isNaN(Date.parse(a.criadoEm)) ? a.criadoEm : agora.toISOString()
        }];
    }).slice(-300);
    const pcData = /^\d{4}-\d{2}-\d{2}$/.test(String(v?.proximoContato?.data || '')) ? String(v.proximoContato.data) : null;
    return {
        nascimento: nascOk,
        profissao: texto(v?.profissao, 120),
        formaRenda: umDe(FORMAS_RENDA, v?.formaRenda),
        dependentes: inteiro(v?.dependentes, 20),
        outrasRendas: outrasRendasMoeda === 'BRL' ? dinheiro(v?.outrasRendas) : emReaisDe(outrasRendasMoeda, outrasRendasOriginal, cotacoes),
        reservaAtual: reservaAtualMoeda === 'BRL' ? dinheiro(v?.reservaAtual) : emReaisDe(reservaAtualMoeda, reservaAtualOriginal, cotacoes),
        outrasRendasMoeda, outrasRendasOriginal, reservaAtualMoeda, reservaAtualOriginal,
        cotacoes,
        semDividas: !!v?.semDividas && !dividas.length,
        dividas,
        objetivos,
        lgpd,
        lgpdEm: lgpd ? (typeof v?.lgpdEm === 'string' && !Number.isNaN(Date.parse(v.lgpdEm)) ? v.lgpdEm : agora.toISOString()) : null,
        cidade: texto(v?.cidade, 80),
        obsRenda: texto(v?.obsRenda, 2000),
        obsDinheiro: texto(v?.obsDinheiro, 2000),
        notas,
        proximoContato: {
            data: pcData,
            hora: /^([01]\d|2[0-3]):[0-5]\d$/.test(String(v?.proximoContato?.hora || '')) ? String(v.proximoContato.hora) : '',
            duracao: [15, 30, 45, 60, 90, 120].includes(Number(v?.proximoContato?.duracao)) ? Number(v.proximoContato.duracao) : 60,
            motivo: texto(v?.proximoContato?.motivo, 200)
        },
        atas,
        calendario: normalizarConfig(v?.calendario),
        investimentos,
        rendaMoeda,
        rendaOriginal: rendaMoeda !== 'BRL' ? valorMoeda(v?.rendaOriginal, 2) : null,
        rendaCotacao: rendaMoeda !== 'BRL' ? (cotRenda?.valor ?? null) : null,          // vem das cotações do cliente
        rendaCotacaoEm: rendaMoeda !== 'BRL' ? (cotRenda?.em ?? null) : null,
        jornada: normalizarJornada(v?.jornada),
        senhasPdf: Array.isArray(v?.senhasPdf) ? v.senhasPdf.filter((x: any) => typeof x === 'string' && /^v1:[A-Za-z0-9+/=]{20,400}$/.test(x)).slice(-10) : []
    };
}
