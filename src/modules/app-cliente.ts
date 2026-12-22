// ══════════════════════════════════════════════════════════════════════════
// APP DO CLIENTE — o resumo que o cliente vê no celular (link pessoal).
//
// É uma FOTO da análise, tirada quando a consultora clica em "Publicar para o
// cliente": o cliente nunca vê a análise pela metade. A foto guarda só o que
// as 4 telas mostram (Hoje, Parcelas, Plano, Futuro) — nada de lançamentos,
// CPF, e-mail ou documentos.
// ══════════════════════════════════════════════════════════════════════════
import { nomeDoBanco } from './bancos';
import { situacaoDivida } from './dividas';
import { resumirInvestimentos, normalizarInvestimentos, textoRentabilidade, Moeda } from './investimentos';
import { indicesEmCache } from './indices';
import { resumirJornada, sistemaDaFicha, ResumoJornada } from './jornada';
import { Lancamento, somarMeses } from './consolidacao';
import { BasePlano, PlanoConfig, simular } from './plano';
import { Ficha } from './ficha';
import { montarCalendario } from './calendario';

const arred = (n: number) => Math.round(n * 100) / 100;

/** Categorias que não são "gasto de vida" para o cliente ver na tela Hoje. */
const FORA_DO_HOJE = new Set(['Pagamento de fatura', 'Transferência', 'Investimento', 'Salário', 'Rendimento', 'Pix Recebido', 'Estorno']);

const NOME_OBJETIVO: Record<string, string> = {
    reserva: 'Reserva de emergência', dividas: 'Sair das dívidas', viagem: 'Viagem', carro: 'Carro',
    casa: 'Casa própria', aposentadoria: 'Aposentadoria', outro: 'Objetivo'
};

/** Um mês da vida do cliente, do jeito que ele entende: entrou, gastou, sobrou. */
export interface MesCliente {
    mes: string;                        // YYYY-MM
    entrou: number;
    gastou: number;                     // conta + cartão (sem transferências, investimentos e pagamento de fatura já detalhada)
    sobra: number;
    juros: number;                      // juros, IOF e encargos do cartão
    categorias: Record<string, number>; // gasto por categoria (top 10)
    comFatura: boolean;                 // tem a fatura do mês detalhada (só se compara categoria entre meses do mesmo tipo)
    rendaEstimada?: boolean;            // sem extrato: entrou = renda declarada
    semRenda?: boolean;                 // sem extrato e sem renda na ficha: só mostra o que gastou
    // conta da planilha (dez/2026): só o que a consultora classificou
    fixo?: number;                      // custo fixo: conta (fixo) + cartão parcelado (e projeção das parcelas)
    variavel?: number;                  // custo variável: conta (variável / cartão à vista) + cartão à vista
    investiu?: number;                  // classificado como investimento (sai da sobra, como na planilha)
    foraEntrou?: number;                // "Não vai para a planilha"
    foraSaiu?: number;
    semClasse?: number;                 // lançamentos da conta ainda sem classificação (não entram)
    /** Mês incompleto: o extrato cobre poucos dias (ex.: só 01/12) ou nada foi classificado como entrada.
     *  Fica visível, mas não vira "o mês atual" da nota, da comparação nem dos alertas. */
    parcial?: boolean;
    diasExtrato?: number;               // do 1º ao último dia com lançamento de extrato no mês
    extratoAte?: string | null;         // último dia com extrato no mês (YYYY-MM-DD)
}

/** Dias mínimos de extrato para o mês contar como fechado. */
export const DIAS_MES_FECHADO = 20;
/** Último mês fechado (não parcial); sem nenhum, o último que houver. */
export function mesFechado(meses: MesCliente[]): MesCliente | null {
    for (let i = meses.length - 1; i >= 0; i--) if (!meses[i].parcial) return meses[i];
    return meses[meses.length - 1] || null;
}

export type TipoEvento = 'conquista' | 'alerta' | 'atencao';
export interface EventoCliente { tipo: TipoEvento; titulo: string; texto: string; mes: string }

export interface NotaSaude {
    valor: number;                      // 0 a 100
    rotulo: string;                     // Ótima / Boa / Atenção / Delicada
    anterior: number | null;            // nota da publicação anterior
    faixa?: Faixa;
    pilares: Pilar[];
    passo?: { alvo: number; faixa: string; texto: string } | null;   // o que leva à próxima faixa
}
export type Faixa = 'Delicada' | 'Atenção' | 'Boa' | 'Ótima';
export interface Pilar {
    nome: string;
    nota: number;                       // 0 a 100, mesma régua da nota geral
    faixa: Faixa;
    valor: string;                      // o número do cliente ("−R$ 1.738", "4% da renda")
    texto: string;                      // explicação curta com a meta
    status: 'ok' | 'atencao' | 'ruim';
    pontos?: number;                    // legado (0 a 25), só para apps publicados antes
}

export interface HistoricoPublicacao { data: string; nota: number; sobra: number; juros: number; rotativo: boolean; metasConcluidas: string[] }

export interface FotoCliente {
    versao: 1 | 2;
    // ── v2 (tela Hoje completa)
    meses?: MesCliente[];
    nota?: NotaSaude;
    eventos?: EventoCliente[];
    historico?: HistoricoPublicacao[];
    contato?: { whatsapp: string | null };                    // WhatsApp da consultora (botão no menu do app)
    proximaReuniao?: { data: string; hora: string; duracao?: number } | null;
    calendario?: any;                                          // calendário financeiro (compacto) — ver calendario.ts   // próximo contato marcado no sistema
    publicadoEm: string;
    nome: string;                       // primeiro nome
    consultora: string | null;
    periodo: { de: string | null; ate: string | null };    // YYYY-MM dos extratos/faturas
    hoje: {
        renda: number; custoVida: number; sobra: number;
        juros: number;                  // juros do cartão no mês (0 = não mostra o alerta)
        categorias: { nome: string; valor: number }[];
    };
    parcelas: {
        proxima: { mes: string; valor: number } | null;
        porMes: { mes: string; valor: number; terminam: number }[];
        pico: { mes: string; valor: number } | null;
        alivio: { mes: string; valor: number } | null;
        livreEm: string | null;
        totalRestante: number;
        itens: { descricao: string; parcela: string; fim: string; valor: number; cartao?: string }[];
        /** Com mais de um cartão: o mesmo quadro, cartão por cartão (o "geral" é o de cima). */
        cartoes?: ParcelasCartao[];
        /** Faturas enviadas, da mais nova para a mais antiga, com o total de cada final de cartão. */
        faturas?: { cartao: string; produto: string; vencimento: string; total: number; final: string; finais: { final: string; portador: string; subtotal: number; adicional: boolean }[]; quadro: ParcelasCartao }[];
    };
    plano: {
        economiaMensal: number;
        atitudes: { titulo: string; texto: string; ganho: number; data?: string }[];
        datas: { titulo: string; quando: string | null }[];      // YYYY-MM ou null (= já tem / sem data)
    };
    futuro: {
        taxaAno: number;
        horizontes: { rotulo: string; mes: string; comPlano: number; continuando: number }[];
        metas: { titulo: string; valor: number; atual: number; prazo: string | null; previsao: string | null; moeda?: string; original?: number | null;
            /** dez/2026: o que já está guardado para ela (investimentos ligados ao objetivo) e quanto guardar por mês para chegar no prazo */
            ligados?: string[]; porMes?: number | null; tipo?: string }[];
        /** dez/2026: o que a pessoa tem hoje (investimentos + reserva − dívidas), em reais. */
        patrimonio?: { investido: number; reserva: number; dividas: number; total: number };
        /** dez/2026: quando cada aplicação de renda fixa pode ser retirada, e com quanto (líquido de IR, quando dá). */
        liberacoes?: { data: string; nome: string; valor: number; moeda: string; liquido: boolean; objetivo: string | null }[];
        /** Dívidas da ficha: quanto já foi pago com aportes e quando termina. */
        dividas?: { nome: string; original: number; pago: number; saldo: number; pct: number; termina: string | null; nunca: boolean; parcela: number; aporteMensal: number; moeda?: string; saldoReais?: number | null; pagoReais?: number }[];
    };
    /** Investimentos digitados pela consultora (só aparece se houver algum). */
    investimentos?: InvestimentosApp;
    /** Jornada: ponto de partida, mudanças da consultoria e os dois caminhos (só se a consultora preencheu). */
    jornada?: ResumoJornada;
}

export interface InvestimentosApp {
    atualizadoEm: string | null; cotacaoDolar: number | null; cotacaoEm: string | null; semCotacao: boolean;
    total: number; totalRV: number; totalRF: number; totalDolar: number; totalDolarReais: number;
    porMoeda: { moeda: string; total: number; emReais: number; cotacao: number | null }[];
    rv: { codigo: string; nome: string; tipo: string; moeda: Moeda; quantidade: number | null; total: number | null; investido: number | null; resultado: number | null; pct: number | null }[];
    rvQuer: { codigo: string; nome: string; moeda: Moeda; quantidade: number | null; precoAlvo: number | null; noPreco: boolean | null; ate: string | null }[];
    /** dez/2026: CDI, Selic e IPCA de hoje (Banco Central), para o app explicar a conta. */
    indices?: { cdi: number | null; selic: number | null; ipca12: number | null; ate: string | null } | null;
    /** dez/2026: total em reais ligado a cada objetivo da ficha (tipo → R$). */
    porObjetivo?: Record<string, number>;
    rf: { nome: string; tipo: string; moeda: Moeda; instituicao: string; rende: string; rentabilidade: string | null; valor: number | null; resultado: number | null; pct: number | null; vence: string | null; vencimento: string | null;
        aplicado?: number | null; aplicadoEm?: string | null; origem?: 'calculado' | 'digitado' | null; ate?: string | null; taxaAnual?: number | null; indiceHoje?: number | null; ipcaAcumulado?: number | null; objetivo?: string | null; liquidez: string; noVencimento: number | null; noVencimentoLiquido: boolean }[];
    rfQuer: { nome: string; moeda: Moeda; valor: number | null; frequencia: 'mensal' | 'unica'; inicio: string | null; para: string }[];
}

/** O que vai para o app: a carteira com os totais já calculados (mesma conta da tela da consultora). */
export function investimentosDoApp(bruto: any): InvestimentosApp | null {
    const I = normalizarInvestimentos(bruto), IX = indicesEmCache(), R = resumirInvestimentos(I, IX);
    if (R.vazio) return null;
    const anual = (d?: number) => d == null ? null : Math.round((Math.pow(1 + d / 100, 252) - 1) * 10000 + 1e-7) / 100;
    const ipca12 = IX.ipca?.taxas.length ? Math.round((IX.ipca.taxas.slice(-12).reduce((x, t) => x * (1 + t / 100), 1) - 1) * 10000 + 1e-7) / 100 : null;
    const indices = IX.cdi?.datas.length || ipca12 != null ? { cdi: anual(IX.cdi?.taxas.at(-1)), selic: anual(IX.selic?.taxas.at(-1)), ipca12, ate: IX.cdi?.datas.at(-1) || null } : null;
    const porObjetivo: Record<string, number> = {};
    I.rv.forEach((a, i) => { if (a.objetivo && R.rv[i].emReais != null) porObjetivo[a.objetivo] = arred((porObjetivo[a.objetivo] || 0) + R.rv[i].emReais!); });
    I.rf.forEach((a, i) => { if (a.objetivo && R.rf[i].emReais != null) porObjetivo[a.objetivo] = arred((porObjetivo[a.objetivo] || 0) + R.rf[i].emReais!); });
    return {
        indices, porObjetivo,
        atualizadoEm: I.atualizadoEm, cotacaoDolar: I.cotacaoDolar, cotacaoEm: I.cotacaoEm, semCotacao: R.semCotacao,
        total: R.total, totalRV: R.totalRV, totalRF: R.totalRF, totalDolar: R.totalDolar, totalDolarReais: R.totalDolarReais, porMoeda: R.porMoeda.map(x => ({ moeda: x.moeda, total: x.total, emReais: x.emReais, cotacao: x.cotacao })),
        rv: I.rv.map((a, i) => ({ codigo: a.codigo, nome: a.nome, tipo: a.tipo, moeda: a.moeda, quantidade: a.quantidade, total: R.rv[i].total, investido: R.rv[i].investido, resultado: R.rv[i].resultado, pct: R.rv[i].pct })),
        rvQuer: I.rvQuer.map((d, i) => ({ codigo: d.codigo, nome: d.nome, moeda: d.moeda, quantidade: d.quantidade, precoAlvo: d.precoAlvo, noPreco: R.rvQuer[i].noPreco, ate: d.ate })),
        rf: I.rf.map((a, i) => ({ nome: a.nome, tipo: a.tipo, moeda: a.moeda, instituicao: a.instituicao, rende: textoRentabilidade(a), rentabilidade: a.rentabilidade, valor: R.rf[i].total, resultado: R.rf[i].resultado, pct: R.rf[i].pct, vence: a.vence, vencimento: a.vencimento, liquidez: a.liquidez, noVencimento: R.rfEstimativas[i].liquido ?? R.rfEstimativas[i].bruto, noVencimentoLiquido: R.rfEstimativas[i].liquido != null,
            aplicado: a.aplicado, aplicadoEm: a.aplicadoEm, origem: a.valorHoje != null ? 'digitado' : R.rfEstimativas[i].valorHoje != null ? 'calculado' : null,
            ate: R.rfEstimativas[i].ate ?? null, taxaAnual: R.rfEstimativas[i].taxaAnual, indiceHoje: R.rfEstimativas[i].indiceHoje ?? null, ipcaAcumulado: R.rfEstimativas[i].ipcaAcumulado ?? null, objetivo: a.objetivo ?? null })),
        rfQuer: I.rfQuer.map(p => ({ nome: p.nome, moeda: p.moeda, valor: p.valor, frequencia: p.frequencia, inicio: p.inicio, para: p.para }))
    };
}

/** Próximo contato marcado na ficha (só se ainda não passou); o horário vem da ata que combinou a data. */
function proximaReuniaoDe(ficha: Ficha | null | undefined, agoraIso: string): { data: string; hora: string; duracao: number } | null {
    const pc = ficha?.proximoContato, data = pc?.data;
    if (!data || data < agoraIso.slice(0, 10)) return null;
    const ata = (ficha?.atas || []).find(a => a.proxima?.data === data && a.proxima?.hora);
    return { data, hora: pc?.hora || ata?.proxima?.hora || '', duracao: pc?.duracao || 60 };
}

/** Mês do plano (1 = mês que vem) em YYYY-MM, a partir da data de publicação. */
const mesDoPlano = (hoje: string, n: number) => somarMeses(hoje.slice(0, 7), n);
const mesesAte = (hoje: string, mes: string) => {
    const [a, b] = [hoje.slice(0, 7), mes].map(k => Number(k.slice(0, 4)) * 12 + Number(k.slice(5, 7)) - 1);
    return b - a;
};

export interface ParcelasCartao {
    nome: string;
    proxima: { mes: string; valor: number } | null;
    porMes: { mes: string; valor: number; terminam: number }[];
    pico: { mes: string; valor: number } | null;
    alivio: { mes: string; valor: number } | null;
    livreEm: string | null;
    totalRestante: number;
    itens: { descricao: string; parcela: string; fim: string; valor: number; cartao?: string }[];
}
const mesSeguinte = (m: string) => { const [a, b] = m.split('-').map(Number); const t = a * 12 + b; return `${Math.floor(t / 12)}-${String(t % 12 + 1).padStart(2, '0')}`; };
/** Quadro de parcelas de UM cartão: mesma conta do geral (mês a mês desde a fatura atual), só com as parcelas dele. */
export function parcelasDoCartao(nome: string, lista: any[], mesAtual: string, itensDoApp: (l: any[]) => ParcelasCartao['itens']): ParcelasCartao {
    const porMes: ParcelasCartao['porMes'] = [];
    if (lista.length) {
        const ultimo = lista.reduce((m: string, i: any) => (i.fim > m ? i.fim : m), mesAtual);
        for (let mes = mesAtual; mes <= ultimo; mes = mesSeguinte(mes)) {
            const caem = lista.filter((i: any) => i.inicio <= mes && mes <= i.fim);
            porMes.push({ mes, valor: arred(caem.reduce((a: number, i: any) => a + i.valorParcela, 0)), terminam: caem.filter((i: any) => i.fim === mes).length });
        }
    }
    const prox = porMes[1] || null;
    const pico = porMes.slice(1).reduce<ParcelasCartao['pico']>((m, x) => (!m || x.valor > m.valor ? { mes: x.mes, valor: x.valor } : m), null);
    const alivio = prox ? porMes.slice(2).find(m => m.valor <= prox.valor / 2) || null : null;
    return {
        nome, porMes,
        proxima: prox ? { mes: prox.mes, valor: prox.valor } : null,
        pico, alivio: alivio ? { mes: alivio.mes, valor: alivio.valor } : null,
        livreEm: porMes.length ? mesSeguinte(porMes[porMes.length - 1].mes) : null,
        totalRestante: arred(lista.reduce((a: number, i: any) => a + (i.valorRestante || 0), 0)),
        itens: itensDoApp(lista)
    };
}

/** Quadro de parcelas de UMA fatura: as compras parceladas dela, a partir do mês dela (cada aba do app). */
function quadroDaFatura(f: any, itensDoApp: (l: any[]) => ParcelasCartao['itens']): ParcelasCartao {
    const mesF = String(f.vencimento).slice(0, 7);
    const itens = (f.transacoes || []).filter((t: any) => t && t.tipo !== 'estorno' && t.tipo !== 'pagamento' && Number(t.parcelaTotal) > 1 && Number(t.parcelaAtual) >= 1 && Number(t.valor) > 0)
        .map((t: any) => {
            const pa = Number(t.parcelaAtual), pt = Number(t.parcelaTotal), inicio = somarMesesApp(mesF, -(pa - 1));
            return { descricao: String(t.estabelecimento || t.descricao || 'Compra parcelada'), banco: nomeDoBanco(f.banco), valorParcela: Number(t.valor), parcelaAtual: pa, parcelaTotal: pt, inicio, fim: somarMesesApp(inicio, pt - 1), restantes: Math.max(0, pt - pa), valorRestante: arred(Number(t.valor) * Math.max(0, pt - pa)) };
        });
    return parcelasDoCartao(nomeDoBanco(f.banco) || 'Cartão', itens, mesF, itensDoApp);
}
const somarMesesApp = (m: string, n: number) => { const [a, b] = m.split('-').map(Number); const t = a * 12 + (b - 1) + n; return `${Math.floor(t / 12)}-${String(t % 12 + 1).padStart(2, '0')}`; };

export function montarFoto(entrada: {
    cliente: { nome: string; ficha?: Ficha | null; renda_declarada?: number | null };
    consultora?: string | null;
    base: BasePlano;
    plano: PlanoConfig;
    parcelamentos: { itens: any[]; porMes: { mes: string; valor: number; terminam: any[] }[]; mesMaisApertado: string | null; livreDeParcelasEm: string | null; totalRestante: number } | undefined;
    mesesAnalise: string[];
    lancamentos?: Lancamento[];
    anterior?: FotoCliente | null;      // publicação anterior (para conquistas e histórico)
    whatsappConsultora?: string | null;
    calendario?: ReturnType<typeof montarCalendario> | null;
    faturas?: any[];                    // faturas lidas (para a lista de faturas e os finais de cada cartão)
    agora?: Date;
}): FotoCliente {
    const { base, plano } = entrada;
    const agora = (entrada.agora || new Date()).toISOString();
    const p = entrada.parcelamentos;
    const pm = p?.porMes || [];

    // ── Futuro: até a última parcela e até o prazo de cada meta (máx. 30 anos)
    const objetivos = (entrada.cliente.ficha?.objetivos || []).filter(o => o && o.tipo);
    const prazos = [p?.livreDeParcelasEm, ...objetivos.map(o => o.prazo)].filter((m): m is string => !!m && /^\d{4}-\d{2}$/.test(m));
    const horizonteMax = Math.min(360, Math.max(24, ...prazos.map(m => mesesAte(agora, m))));
    const sim = simular(base, plano, horizonteMax);
    const ponto = (n: number) => sim.pontos[Math.max(0, Math.min(n, sim.pontos.length - 1))];
    const primeiroMes = (valor: number) => { const i = sim.pontos.findIndex(x => x.mes > 0 && x.comMudancas >= valor); return i > 0 ? mesDoPlano(agora, sim.pontos[i].mes) : null; };

    // investimentos de hoje rendem na taxa do plano nos dois caminhos (com ou sem plano, eles já existem)
    const invApp = investimentosDoApp((entrada.cliente.ficha as any)?.investimentos);
    const investido = invApp ? invApp.total : 0;
    const investidoEm = (n: number) => investido * Math.pow(1 + plano.taxaAno / 100, n / 12);
    const horizontes: FotoCliente['futuro']['horizontes'] = [];
    const addH = (rotulo: string, n: number) => {
        if (n <= 0) return;
        const igual = horizontes.find(h => h.mes === mesDoPlano(agora, n));
        if (igual) { igual.rotulo = `${igual.rotulo} · ${rotulo}`; return; }   // mesmo mês: um ponto só, com os dois nomes
        const pt = ponto(n);
        horizontes.push({ rotulo, mes: mesDoPlano(agora, n), comPlano: arred(pt.comMudancas + investidoEm(n)), continuando: arred(pt.continuandoAssim + investidoEm(n)) });
    };
    addH('6 meses', 6);
    if (p?.livreDeParcelasEm) addH('fim das parcelas', mesesAte(agora, p.livreDeParcelasEm));
    const CURTO: Record<string, string> = { reserva: 'Reserva', dividas: 'Dívidas', casa: 'Casa', aposentadoria: 'Aposentar' };
    for (const o of objetivos) if (o.prazo) addH(CURTO[o.tipo] || (o.tipo === 'outro' && o.descricao ? o.descricao.slice(0, 14) : NOME_OBJETIVO[o.tipo]) || 'meta', mesesAte(agora, o.prazo));
    horizontes.sort((a, b) => a.mes.localeCompare(b.mes));

    const i_m = Math.pow(1 + plano.taxaAno / 100, 1 / 12) - 1;
    /** Quanto guardar por mês para ter `valor` em `prazo`, partindo de `atual` (rendendo na taxa do plano). */
    const porMesAte = (valor: number, atual: number, prazo: string | null) => {
        if (!prazo) return null; const n = mesesAte(agora, prazo); if (n <= 0) return null;
        const falta = valor - atual * Math.pow(1 + i_m, n); if (falta <= 0) return 0;
        return arred(i_m > 0 ? falta * i_m / (Math.pow(1 + i_m, n) - 1) : falta / n);
    };
    const ligadosA = (tipo: string) => [...(invApp?.rf || []).filter(a => a.objetivo === tipo).map(a => a.nome), ...((entrada.cliente.ficha as any)?.investimentos?.rv || []).filter((a: any) => a?.objetivo === tipo).map((a: any) => a.codigo || a.nome)];
    const metas: FotoCliente['futuro']['metas'] = [];
    for (const o of objetivos) {
        const titulo = o.tipo === 'outro' && o.descricao ? o.descricao : NOME_OBJETIVO[o.tipo] || 'Objetivo';
        if (o.tipo === 'reserva') {
            const valor = o.valor || sim.metaReserva;
            const lig = invApp?.porObjetivo?.reserva, atual = arred(lig != null ? lig : plano.reservaAtual);
            metas.push({ titulo, tipo: o.tipo, valor: arred(valor), atual, prazo: o.prazo, ligados: ligadosA('reserva'), porMes: porMesAte(valor, atual, o.prazo),
                previsao: atual >= valor ? agora.slice(0, 7) : primeiroMes(valor) });
        } else if (o.tipo === 'dividas') {
            if (base.emRotativo) metas.push({ titulo, tipo: o.tipo, valor: arred(base.saldoRotativo), atual: 0, prazo: o.prazo,
                previsao: plano.sairRotativo && sim.mesQuitaRotativo ? mesDoPlano(agora, sim.mesQuitaRotativo) : null });
        } else if (o.valor) {
            const atual = arred(invApp?.porObjetivo?.[o.tipo] || 0);
            metas.push({ titulo, tipo: o.tipo, valor: arred(o.valor), atual, prazo: o.prazo, ligados: ligadosA(o.tipo), porMes: porMesAte(o.valor, atual, o.prazo),
                previsao: atual >= o.valor ? agora.slice(0, 7) : primeiroMes(Math.max(0, o.valor - atual)), ...((o as any).moeda && (o as any).moeda !== 'BRL' ? { moeda: (o as any).moeda, original: (o as any).original } : {}) });
        }
    }
    // Sem reserva na ficha: mostra a reserva de emergência do plano mesmo assim
    if (!metas.some(m => m.titulo === NOME_OBJETIVO.reserva) && sim.metaReserva > 0) {
        metas.unshift({ titulo: NOME_OBJETIVO.reserva, tipo: 'reserva', valor: arred(sim.metaReserva), atual: arred(plano.reservaAtual), prazo: null,
            previsao: sim.mesReservaCompleta === 0 ? agora.slice(0, 7) : sim.mesReservaCompleta ? mesDoPlano(agora, sim.mesReservaCompleta) : null });
    }

    // ── Dívidas da ficha (aportes e previsão)
    const NOME_DIV: Record<string, string> = { emprestimo: 'Empréstimo pessoal', veiculo: 'Financiamento de veículo', imobiliario: 'Financiamento imobiliário', consignado: 'Consignado', cheque_especial: 'Cheque especial', outro: 'Dívida' };
    const fichaJ: any = entrada.cliente.ficha || {};
    const jorn = resumirJornada(fichaJ.jornada, sistemaDaFicha(fichaJ, entrada.agora || new Date()), plano.taxaAno, entrada.agora || new Date(), fichaJ.cotacoes || {});
    // dívida em outra moeda: os números do app ficam na moeda dela (e "saldoReais" para somar o total)
    const naMoeda = (d: any) => d.moeda && d.moeda !== 'BRL' ? { ...d, saldo: d.saldoOriginal, parcela: d.parcelaOriginal, aporteMensal: d.aporteMensalOriginal, aportes: (d.aportes || []).map((a: any) => ({ ...a, valor: a.original ?? 0 })) } : d;
    const dividasApp = (entrada.cliente.ficha?.dividas || []).filter((d: any) => ((d.moeda && d.moeda !== 'BRL' ? d.saldoOriginal : d.saldo) || 0) > 0).map((d: any) => {
        const s = situacaoDivida(naMoeda(d), entrada.agora || new Date()), sR = situacaoDivida(d, entrada.agora || new Date());
        return { nome: (d.nome || '').trim() || NOME_DIV[d.tipo] || 'Dívida', original: s.original, pago: s.pago, saldo: s.saldo, pct: s.pct, termina: s.previsao?.termina || null, nunca: !!s.previsao?.nunca, parcela: s.parcela, aporteMensal: s.aporteMensal,
            ...(d.moeda && d.moeda !== 'BRL' ? { moeda: d.moeda, saldoReais: d.saldo != null ? sR.saldo : null, pagoReais: sR.pago } : {}) };
    });

    // ── Plano
    const atitudes: FotoCliente['plano']['atitudes'] = [];
    if (plano.sairRotativo && base.emRotativo && sim.ganhos.rotativo > 0)
        atitudes.push({ titulo: plano.tituloRotativo || 'Sair do rotativo', texto: plano.textoRotativo || '', ganho: arred(sim.ganhos.rotativo) });
    // atitudes escritas pela consultora, na ordem dela; "ganho" só quando ligada a uma categoria
    plano.cortes.forEach((c, k) => {
        if (!c.titulo) return;
        const g = c.categoria ? sim.ganhos.cortes[k]?.valor || 0 : 0;
        atitudes.push({ titulo: c.titulo, texto: c.texto || '', ganho: arred(g), ...(c.data ? { data: c.data } : {}) });
    });
    const datas: FotoCliente['plano']['datas'] = [];
    if (base.emRotativo && plano.sairRotativo) datas.push({ titulo: 'Fora do rotativo', quando: sim.mesQuitaRotativo ? mesDoPlano(agora, sim.mesQuitaRotativo) : null });
    if (p?.livreDeParcelasEm) datas.push({ titulo: 'Sem parcelas', quando: p.livreDeParcelasEm });
    datas.push({ titulo: `Reserva de ${plano.mesesReserva} meses`, quando: sim.mesReservaCompleta === 0 ? agora.slice(0, 7) : sim.mesReservaCompleta ? mesDoPlano(agora, sim.mesReservaCompleta) : null });

    // ── Parcelas
    const prox = pm[1] || null;
    const alivio = prox ? pm.slice(2).find(m => m.valor <= prox.valor / 2) || null : null;
    const pico = p?.mesMaisApertado ? pm.find(m => m.mes === p.mesMaisApertado) || null : null;
    const nomeCartao = (i: any) => nomeDoBanco(i.banco) || 'Cartão';
    const listaCartoes = Array.from(new Set((p?.itens || []).map(nomeCartao)));
    const variosCartoes = listaCartoes.length > 1;
    const itensDoApp = (lista: any[]) => lista.filter((i: any) => i.restantes > 0)
        .sort((a: any, b: any) => a.fim.localeCompare(b.fim) || b.valorParcela - a.valorParcela).slice(0, 60)
        .map((i: any) => ({ descricao: String(i.descricao || '').slice(0, 40), parcela: `${i.parcelaAtual}/${i.parcelaTotal}`, fim: i.fim, valor: arred(i.valorParcela), ...(variosCartoes ? { cartao: nomeCartao(i) } : {}) }));
    const itens = itensDoApp(p?.itens || []);
    const faturasApp = (entrada.faturas || []).filter(f => /^\d{4}-\d{2}-\d{2}$/.test(f?.vencimento || ''))
        .map(f => ({
            cartao: nomeDoBanco(f.banco) || 'Cartão', produto: String(f.produto || '').slice(0, 60), vencimento: f.vencimento,
            total: arred(Number(f.valorTotal) || 0),
            final: String(((f.cartoes || []).find((c: any) => c?.final && !c.adicional) || (f.cartoes || []).find((c: any) => c?.final) || {}).final || ''),
            finais: (f.cartoes || []).filter((c: any) => c && (c.final || c.portador)).map((c: any) => ({ final: String(c.final || ''), portador: String(c.portador || '').slice(0, 40), subtotal: arred(Number(c.subtotal) || 0), adicional: !!c.adicional })),
            quadro: quadroDaFatura(f, itensDoApp)
        }))
        .sort((a, b) => b.vencimento.localeCompare(a.vencimento)).slice(0, 24);
    const cartoes = variosCartoes && pm.length
        // todos os cartões na mesma linha do tempo do geral (fatura mais recente); cartão sem fatura nova segue pela projeção
        ? listaCartoes.map(nome => parcelasDoCartao(nome, (p!.itens || []).filter((i: any) => nomeCartao(i) === nome), pm[0].mes, itensDoApp))
        : undefined;

    const mesesAn = entrada.mesesAnalise.filter(m => /^\d{4}-\d{2}$/.test(m)).sort();
    // ── v2: mês a mês, nota, linha do tempo e histórico
    const rendaInformada = Number(entrada.cliente.renda_declarada) > 0 ? Number(entrada.cliente.renda_declarada) : base.rendaMensal;
    const meses = entrada.lancamentos ? mesesDoCliente(entrada.lancamentos, rendaInformada, p) : [];
    // nota, histórico e alertas olham o último mês FECHADO (um extrato com só 01/12 não vira "dezembro faltou R$ 22 mil")
    const atual = mesFechado(meses);
    const anterior = entrada.anterior || null;
    const notaAnterior = anterior?.historico?.length ? anterior.historico[anterior.historico.length - 1].nota : null;
    const nota = notaSaude({ base, plano, atual, proximaParcela: pm[1]?.valor ?? pm[0]?.valor ?? 0, anterior: notaAnterior });
    const metasConcluidas = metas.filter(m => m.atual >= m.valor && m.valor > 0).map(m => m.titulo);
    const agoraHist: HistoricoPublicacao = { data: agora, nota: nota.valor, sobra: arred(atual?.sobra ?? base.rendaMensal - base.custoVidaEstimado),
        juros: arred(atual?.juros ?? 0), rotativo: !!base.emRotativo, metasConcluidas };
    const eventos = linhaDoTempo({ meses: meses.filter(m => !m.parcial), pm, picoMes: p?.mesMaisApertado || null, agora, ultimo: anterior?.historico?.[anterior.historico.length - 1] || null,
        atualHist: agoraHist, eventosAnteriores: anterior?.eventos || [] });
    // "Sair das dívidas" concluída quando saiu do rotativo
    if (!base.emRotativo && anterior?.historico?.some(h => h.rotativo)) {
        const m = metas.find(x => x.titulo === NOME_OBJETIVO.dividas); if (m) m.atual = m.valor;
    }

    return {
        versao: 2,
        meses, nota, eventos,
        historico: [...(anterior?.historico || []), agoraHist].slice(-24),
        contato: { whatsapp: (String(entrada.whatsappConsultora || '').replace(/\D/g, '').slice(0, 15)) || anterior?.contato?.whatsapp || null },
        proximaReuniao: proximaReuniaoDe(entrada.cliente.ficha, agora),
        calendario: entrada.calendario ? {
            saldoInformado: entrada.calendario.saldoInicial != null, diaADia: entrada.calendario.diaADia,
            meses: entrada.calendario.meses.map(m => ({ mes: m.mes, entra: m.entra, sai: m.sai, menor: m.menor, negativos: m.negativos,
                dias: m.dias.map(d => ({ d: d.data, u: d.util ? 1 : 0, ...(d.feriado ? { f: d.feriado } : {}), s: d.saldo,
                    ...(d.eventos.length ? { e: d.eventos.map(e => ({ t: e.titulo, k: e.tipo === 'entrada' ? 1 : 0, v: e.valor, ...(e.original ? { o: e.original } : {}), ...(e.estimado ? { x: 1 } : {}) })) } : {}) })) }))
        } : (entrada.anterior?.calendario || null),
        publicadoEm: agora,
        nome: (entrada.cliente.nome || '').trim().split(/\s+/)[0] || 'Cliente',
        consultora: entrada.consultora || null,
        periodo: { de: mesesAn[0] || null, ate: mesesAn[mesesAn.length - 1] || null },
        hoje: {
            renda: arred(base.rendaMensal), custoVida: arred(base.custoVidaEstimado), sobra: arred(base.rendaMensal - base.custoVidaEstimado),
            juros: base.emRotativo ? arred(base.jurosMensal) : 0,
            categorias: base.mediaPorCategoria.filter(c => !FORA_DO_HOJE.has(c.categoria) && c.valor > 0).slice(0, 6).map(c => ({ nome: c.categoria, valor: arred(c.valor) }))
        },
        parcelas: {
            proxima: prox ? { mes: prox.mes, valor: arred(prox.valor) } : null,
            porMes: pm.map(m => ({ mes: m.mes, valor: arred(m.valor), terminam: (m.terminam || []).length })),
            pico: pico ? { mes: pico.mes, valor: arred(pico.valor) } : null,
            alivio: alivio ? { mes: alivio.mes, valor: arred(alivio.valor) } : null,
            livreEm: p?.livreDeParcelasEm || null,
            totalRestante: arred(p?.totalRestante || 0),
            itens,
            ...(cartoes ? { cartoes } : {}),
            ...(faturasApp.length ? { faturas: faturasApp } : {})
        },
        plano: { economiaMensal: arred(sim.economiaMensal), atitudes, datas },
        futuro: { taxaAno: plano.taxaAno, horizontes, metas, ...(dividasApp.length ? { dividas: dividasApp } : {}),
            patrimonio: (() => { const dv = arred(dividasApp.reduce((a: number, d: any) => a + (d.moeda ? (d.saldoReais || 0) : (d.saldo || 0)), 0)); const rs = arred(invApp?.porObjetivo?.reserva != null ? 0 : plano.reservaAtual);
                return { investido: arred(investido), reserva: rs, dividas: dv, total: arred(investido + rs - dv) }; })(),
            liberacoes: (invApp?.rf || []).filter(a => a.vencimento && a.vencimento >= agora.slice(0, 10) && (a.noVencimento ?? a.valor) != null)
                .map(a => ({ data: a.vencimento!, nome: a.nome, valor: (a.noVencimento ?? a.valor)!, moeda: a.moeda, liquido: !!(a as any).noVencimentoLiquido, objetivo: a.objetivo ?? null }))
                .sort((x, y) => x.data.localeCompare(y.data)) },
        ...(invApp ? { investimentos: invApp } : {}),
        ...(jorn.configurada ? { jornada: jorn } : {})
    };
}

// ─── Mês a mês do cliente ───────────────────────────────────────────────
// Mesma conta da planilha da consultoria (src/modules/planilha.ts), dez/2026:
//  • Entrou = só o que a consultora classificou como "Entrada" na conta.
//  • Gastou = custo fixo + custo variável:
//      conta: classificado como fixo, variável ou cartão à vista;
//      cartão: parcelada → fixo (e a projeção das parcelas já compradas), à vista → variável.
//  • Sobrou = entrou − gastou − investimento (como a "Diferença" da planilha).
//  • "Não vai para a planilha" e o que ainda não foi classificado ficam fora (contados à parte).
//  Estorno/devolução abate (mesmo sinal da planilha).
const JUROS = /Encargos|IOF/i;     // juros, mora, multa e IOF (anuidade e tarifa não são juros)
const somarMesesMc = (m: string, n: number) => { const [a, b] = m.split('-').map(Number); const t = a * 12 + (b - 1) + n; return `${Math.floor(t / 12)}-${String(t % 12 + 1).padStart(2, '0')}`; };

/** Parcelas projetadas por mês (as mesmas linhas de projeção da planilha). */
export function projecaoParcelasPorMes(parcelamentos: any): Map<string, { descricao: string; valor: number }[]> {
    const porMes = new Map<string, { descricao: string; valor: number }[]>();
    for (const p of parcelamentos?.itens || []) {
        const mesDaFatura = somarMesesMc(p.inicio, p.parcelaAtual - 1);
        for (let k = 1; k <= 600; k++) {
            const mes = somarMesesMc(mesDaFatura, k);
            if (mes > p.fim) break;
            (porMes.get(mes) || porMes.set(mes, []).get(mes)!).push({ descricao: p.descricao, valor: p.valorParcela });
        }
    }
    return porMes;
}

export function mesesDoCliente(lancamentos: Lancamento[], rendaDeclarada = 0, parcelamentos: any = null): MesCliente[] {
    const inc = lancamentos.filter(l => l.situacao === 'incluido' && /^\d{4}-\d{2}$/.test(l.mesReferencia));
    const mesesExtrato = new Set(inc.filter(l => l.origem === 'extrato').map(l => l.mesReferencia));
    const mesesFatura = new Set(inc.filter(l => l.origem === 'fatura').map(l => l.mesReferencia));
    const semExtrato = mesesExtrato.size === 0;
    const base = Array.from(semExtrato ? mesesFatura : mesesExtrato).sort().slice(-12);
    const projecao = projecaoParcelasPorMes(parcelamentos);
    return base.map(mes => {
        let entrou = 0, fixo = 0, variavel = 0, investiu = 0, juros = 0, foraEntrou = 0, foraSaiu = 0, semClasse = 0;
        const cat: Record<string, number> = {};
        const gasto = (c: string, v: number, bloco: 'fixo' | 'variavel') => { cat[c] = (cat[c] || 0) + v; if (bloco === 'fixo') fixo += v; else variavel += v; };
        for (const l of inc) {
            if (l.mesReferencia !== mes) continue;
            const sinalSaida = l.direcao === 'saida' ? l.valor : -l.valor;
            if (l.origem === 'fatura') {
                gasto(l.categoria, sinalSaida, l.parcelaCartao ? 'fixo' : 'variavel');
                if (JUROS.test(l.categoria)) juros += sinalSaida;
                continue;
            }
            switch (l.classe) {
                case 'entrada': entrou += l.direcao === 'entrada' ? l.valor : -l.valor; break;
                case 'fixo': gasto(l.categoria, sinalSaida, 'fixo'); break;
                case 'variavel': case 'cartao_vista': gasto(l.categoria, sinalSaida, 'variavel'); break;
                case 'investimento': investiu += sinalSaida; break;
                case 'fora': if (l.direcao === 'entrada') foraEntrou += l.valor; else foraSaiu += l.valor; break;
                default: semClasse++;
            }
        }
        for (const p of projecao.get(mes) || []) { fixo += p.valor; cat['Cartão parcelado'] = (cat['Cartão parcelado'] || 0) + p.valor; }
        if (semExtrato) entrou = rendaDeclarada;
        const gastou = fixo + variavel;
        const diasEx = inc.filter(l => l.origem === 'extrato' && l.mesReferencia === mes && /^\d{4}-\d{2}-\d{2}$/.test(l.data || '')).map(l => l.data).sort();
        const diasExtrato = diasEx.length ? Math.round((Date.parse(diasEx[diasEx.length - 1]) - Date.parse(diasEx[0])) / 86400000) + 1 : 0;
        const parcial = !semExtrato && (diasExtrato < DIAS_MES_FECHADO || entrou <= 0);
        const top = Object.entries(cat).filter(([, v]) => v > 0.5).sort((a, b) => b[1] - a[1]).slice(0, 10);
        return {
            mes, entrou: arred(entrou), gastou: arred(gastou), sobra: arred(entrou - gastou - investiu), juros: arred(Math.max(0, juros)),
            categorias: Object.fromEntries(top.map(([k, v]) => [k, arred(v)])),
            comFatura: mesesFatura.has(mes),
            fixo: arred(fixo), variavel: arred(variavel), investiu: arred(investiu), foraEntrou: arred(foraEntrou), foraSaiu: arred(foraSaiu), semClasse,
            ...(semExtrato ? (rendaDeclarada > 0 ? { rendaEstimada: true } : { semRenda: true }) : { diasExtrato, extratoAte: diasEx[diasEx.length - 1] || null }),
            ...(parcial ? { parcial: true } : {})
        };
    });
}

// ─── Nota de saúde financeira ────────────────────────────────────────────
// Cada parte tem uma nota de 0 a 100 (mesma régua e faixas da nota geral).
// A nota geral é a média ponderada: sobra e reserva pesam mais, porque são o
// que protege o cliente de um imprevisto.
const limitar = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const PESOS_NOTA = { sobra: 0.35, reserva: 0.30, juros: 0.20, parcelas: 0.15 };
export const faixaDe = (n: number): Faixa => n >= 80 ? 'Ótima' : n >= 60 ? 'Boa' : n >= 40 ? 'Atenção' : 'Delicada';
const statusDe = (n: number): 'ok' | 'atencao' | 'ruim' => n >= 60 ? 'ok' : n >= 40 ? 'atencao' : 'ruim';
const pct = (v: number) => Math.round(v * 100);

/**
 * Regra da nota (cada pilar vale até 25 pontos):
 *  • Sobra do mês: 15% da renda ou mais = 25; zero ou negativa = 0; no meio, proporcional.
 *  • Juros: nenhum juro do cartão = 25; até 1% da renda = 12; acima = 0.
 *  • Parcelas: próxima fatura com até 10% da renda em parcelas = 25; 50% ou mais = 0.
 *  • Reserva: proporcional aos meses de custo de vida guardados (meta do plano = 25).
 */
export function notaSaude(e: { base: BasePlano; plano: PlanoConfig; atual: MesCliente | null; proximaParcela: number; anterior: number | null }): NotaSaude {
    const renda = e.atual?.entrou || e.base.rendaMensal || 0;
    const sobra = e.atual ? e.atual.sobra : e.base.rendaMensal - e.base.custoVidaEstimado;
    const juros = e.atual ? e.atual.juros : (e.base.emRotativo ? e.base.jurosMensal : 0);
    const custo = e.base.custoVidaEstimado || 1;
    const metaMeses = e.plano.mesesReserva || 6;
    const nSobra = renda > 0 ? limitar((sobra / renda) / 0.15, 0, 1) * 100 : 0;
    const nJuros = juros <= 0.5 ? 100 : renda > 0 && juros / renda <= 0.01 ? 50 : 0;
    const fracParc = renda > 0 ? e.proximaParcela / renda : 1;
    const nParc = limitar((0.5 - fracParc) / 0.4, 0, 1) * 100;
    const mesesGuardados = e.plano.reservaAtual / custo;
    const nRes = limitar(mesesGuardados / metaMeses, 0, 1) * 100;
    const P = PESOS_NOTA;
    const bruto = nSobra * P.sobra + nRes * P.reserva + nJuros * P.juros + nParc * P.parcelas;
    const valor = Math.round(bruto);
    const fmt = (n: number) => n.toFixed(1).replace('.', ',').replace(',0', '');
    const reais = (n: number) => (n < 0 ? '−' : '') + 'R$ ' + Math.round(Math.abs(n)).toLocaleString('pt-BR');
    const pil = (nome: string, n: number, valor: string, texto: string): Pilar =>
        ({ nome, nota: Math.round(n), faixa: faixaDe(n), valor, texto, status: statusDe(n), pontos: Math.round(n / 4) });

    // próximo passo: quanto falta para a próxima faixa, pelo caminho mais direto (sobra; se não der, reserva)
    let passo: NotaSaude['passo'] = null;
    const alvo = valor < 40 ? 40 : valor < 60 ? 60 : valor < 80 ? 80 : null;
    if (alvo != null && renda > 0) {
        const falta = alvo - bruto;
        const nSobraNec = nSobra + falta / P.sobra;
        if (nSobraNec <= 100) {
            const sobraNec = Math.ceil((nSobraNec / 100) * 0.15 * renda / 10) * 10;
            passo = { alvo, faixa: faixaDe(alvo), texto: `sobrar ${reais(sobraNec)} por mês já leva a nota para ${alvo}` };
        } else {
            const nResNec = nRes + (falta - (100 - nSobra) * P.sobra) / P.reserva;
            if (nResNec <= 100) {
                const mesesNec = (nResNec / 100) * metaMeses;
                passo = { alvo, faixa: faixaDe(alvo), texto: `sobrar 15% da renda e juntar ${reais(mesesNec * custo)} de reserva leva a nota para ${alvo}` };
            }
        }
    }
    return {
        valor,
        rotulo: faixaDe(valor),
        faixa: faixaDe(valor),
        anterior: e.anterior,
        passo,
        pilares: [
            pil('Sobra do mês', nSobra, sobra >= 0 ? `${pct(renda ? sobra / renda : 0)}% da renda` : reais(sobra),
                sobra >= 0 ? `Sobra ${reais(sobra)} no mês. Meta: sobrar 15%` : 'Saiu mais do que entrou. Meta: sobrar 15%'),
            pil('Reserva de emergência', nRes, `${fmt(mesesGuardados)} de ${metaMeses} meses`, `Meta: ${metaMeses} meses de custo de vida guardados`),
            pil('Juros do cartão', nJuros, reais(Math.max(0, juros)), juros <= 0.5 ? 'Nenhum juro ou encargo no mês' : 'Juros e encargos no mês. Meta: zero'),
            pil('Parcelas', nParc, e.proximaParcela ? `${pct(fracParc)}% da renda` : 'nenhuma', e.proximaParcela ? 'Na próxima fatura. Meta: até 10%' : 'Sem parcelas pela frente')
        ]
    };
}

// ─── Linha do tempo: conquistas e alertas ────────────────────────────────
const brl0 = (n: number) => 'R$ ' + Math.round(Math.abs(n)).toLocaleString('pt-BR');
const NOMES_MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const nomeMes = (k: string) => NOMES_MES[Number(k.slice(5, 7)) - 1] || k;

export function linhaDoTempo(e: {
    meses: MesCliente[];
    pm: { mes: string; valor: number; terminam: any[] }[];
    picoMes: string | null;
    agora: string;
    ultimo: HistoricoPublicacao | null;
    atualHist: HistoricoPublicacao;
    eventosAnteriores: EventoCliente[];
}): EventoCliente[] {
    const novos: EventoCliente[] = [];
    const mesHoje = e.agora.slice(0, 7);
    const ms = e.meses, atual = ms[ms.length - 1];

    // comparando com a publicação anterior
    if (e.ultimo) {
        if (e.ultimo.rotativo && !e.atualHist.rotativo) novos.push({ tipo: 'conquista', titulo: 'Você saiu do rotativo!', texto: 'Nenhum real de juros por deixar a fatura para depois.', mes: mesHoje });
        const d = e.atualHist.nota - e.ultimo.nota;
        if (d >= 5) novos.push({ tipo: 'conquista', titulo: `Sua nota subiu ${d} pontos`, texto: `De ${e.ultimo.nota} para ${e.atualHist.nota}.`, mes: mesHoje });
        if (d <= -5) novos.push({ tipo: 'atencao', titulo: `Sua nota caiu ${-d} pontos`, texto: `De ${e.ultimo.nota} para ${e.atualHist.nota}. Vale conversar com a sua consultora.`, mes: mesHoje });
        for (const m of e.atualHist.metasConcluidas) if (!e.ultimo.metasConcluidas.includes(m))
            novos.push({ tipo: 'conquista', titulo: `Objetivo alcançado: ${m}`, texto: 'Parabéns pela disciplina!', mes: mesHoje });
    }

    // mês a mês
    for (let i = 1; i < ms.length; i++) {
        const a = ms[i - 1], b = ms[i];
        if (a.juros > 0.5 && b.juros <= 0.5) novos.push({ tipo: 'conquista', titulo: 'Mês sem juros do cartão', texto: `Em ${nomeMes(b.mes)} a fatura veio sem juros.`, mes: b.mes });
        if (!a.semRenda && !b.semRenda && a.sobra < 0 && b.sobra > 0) novos.push({ tipo: 'conquista', titulo: 'Voltou a sobrar dinheiro', texto: `Sobraram ${brl0(b.sobra)} em ${nomeMes(b.mes)}.`, mes: b.mes });
    }
    if (atual) {
        if (atual.juros > 0.5) novos.push({ tipo: 'alerta', titulo: `${brl0(atual.juros)} foram para juros do cartão`, texto: 'Pagar a fatura inteira evita esse custo.', mes: atual.mes });
        if (!atual.semRenda && atual.sobra < 0) novos.push({ tipo: 'alerta', titulo: `O mês fechou com ${brl0(atual.sobra)} a menos`, texto: 'Gastou mais do que entrou.', mes: atual.mes });
        // categorias que mudaram muito contra o MÊS PASSADO (só se os dois meses forem do mesmo tipo)
        const pa = ms.length > 1 ? ms[ms.length - 2] : null;
        if (pa && pa.comFatura === atual.comFatura) {
            const mudancas = Object.entries(atual.categorias).map(([c, v]) => {
                const antes = pa.categorias[c] || 0;
                return { c, v, antes, d: antes > 0 ? (v - antes) / antes : 0 };
            }).filter(x => x.antes >= 100 && Math.abs(x.v - x.antes) >= 100 && Math.abs(x.d) >= 0.3).sort((x, y) => Math.abs(y.v - y.antes) - Math.abs(x.v - x.antes)).slice(0, 2);
            for (const x of mudancas) novos.push(x.d > 0
                ? { tipo: 'atencao', titulo: `Gasto com ${x.c.toLowerCase()} subiu ${Math.round(x.d * 100)}%`, texto: `${brl0(x.v)} em ${nomeMes(atual.mes)}, contra ${brl0(x.antes)} em ${nomeMes(pa.mes)}.`, mes: atual.mes }
                : { tipo: 'conquista', titulo: `Gasto com ${x.c.toLowerCase()} caiu ${Math.round(-x.d * 100)}%`, texto: `${brl0(x.v)} em ${nomeMes(atual.mes)}, contra ${brl0(x.antes)} em ${nomeMes(pa.mes)}.`, mes: atual.mes });
        }
    }
    // parcelas
    const prox = e.pm[1], depois = e.pm[2];
    if (prox && prox.mes >= mesHoje && prox.terminam?.length) novos.push({ tipo: 'conquista', titulo: `${prox.terminam.length} parcela${prox.terminam.length > 1 ? 's terminam' : ' termina'} em ${nomeMes(prox.mes)}`,
        texto: depois ? `A fatura de ${nomeMes(depois.mes)} vem ${brl0(prox.valor - depois.valor)} menor.` : 'Depois disso, sem parcelas.', mes: prox.mes });
    if (e.picoMes && e.picoMes >= mesHoje && e.pm.slice(1, 4).some(m => m.mes === e.picoMes)) {
        const v = e.pm.find(m => m.mes === e.picoMes)!.valor;
        novos.push({ tipo: 'atencao', titulo: `${nomeMes(e.picoMes)[0].toUpperCase() + nomeMes(e.picoMes).slice(1)} é o mês mais apertado`, texto: `${brl0(v)} já comprometidos em parcelas.`, mes: e.picoMes });
    }

    // junta com os anteriores (sem repetir) e ordena do mais recente
    const chave = (x: EventoCliente) => `${x.titulo}|${x.mes}`;
    const vistos = new Set<string>();
    // das publicações anteriores ficam só as conquistas (alertas valem para o momento em que saíram)
    return [...novos, ...e.eventosAnteriores.filter(x => x.tipo === 'conquista' && x.mes < mesHoje)].filter(x => { const k = chave(x); if (vistos.has(k)) return false; vistos.add(k); return true; })
        .sort((a, b) => b.mes.localeCompare(a.mes)).slice(0, 10);
}
