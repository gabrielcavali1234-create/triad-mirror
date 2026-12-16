// ══════════════════════════════════════════════════════════════════════════
// ÍNDICES DO BANCO CENTRAL (dez/2026) — CDI, Selic e IPCA de verdade, para a
// renda fixa: a consultora digita só "110% do CDI" (o que está no contrato) e o
// sistema acompanha o CDI de cada dia.
//
// Fonte: SGS do Banco Central (api.bcb.gov.br), séries públicas:
//   12  = CDI diário (% ao dia)       · 11  = Selic diária (% ao dia)
//   433 = IPCA mensal (% no mês)
// As séries diárias só aceitam 10 anos por consulta; buscamos os últimos 10.
//
// Cache: em memória (atualiza a cada 6 h) e em arquivo, para o servidor reiniciar
// com os índices na mão. Se o Banco Central estiver fora, fica o último que veio.
// ══════════════════════════════════════════════════════════════════════════
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Indices, SerieDiaria, SerieMensal, indicesVazios } from './investimentos';

const VALIDADE_MS = 6 * 60 * 60 * 1000;
const ARQUIVO = process.env.MIRROR_INDICES_ARQUIVO || path.join(os.tmpdir(), 'mirror-indices-bcb.json');
const URL_SGS = (serie: number, ini: string, fim: string) =>
    `https://api.bcb.gov.br/dados/serie/bcdata.sgs.${serie}/dados?formato=json&dataInicial=${ini}&dataFinal=${fim}`;

let cache: Indices | null = null;
let buscadoEm = 0;
let emAndamento: Promise<Indices> | null = null;

const br = (d: Date) => `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${d.getUTCFullYear()}`;
const iso = (dataBr: string) => { const [d, m, y] = dataBr.split('/'); return `${y}-${m}-${d}`; };

/** Converte a resposta do SGS ([{data:'02/01/2017', valor:'0.050788'}]) numa série em ordem de data. */
export function serieDiariaDoSgs(linhas: any[]): SerieDiaria {
    const ok = (Array.isArray(linhas) ? linhas : [])
        .map(l => ({ d: /^\d{2}\/\d{2}\/\d{4}$/.test(l?.data) ? iso(l.data) : '', t: Number(String(l?.valor).replace(',', '.')) }))
        .filter(x => x.d && Number.isFinite(x.t) && x.t >= 0 && x.t < 1)       // taxa ao dia: entre 0% e 1%
        .sort((a, b) => a.d.localeCompare(b.d));
    return { datas: ok.map(x => x.d), taxas: ok.map(x => x.t) };
}
export function serieMensalDoSgs(linhas: any[]): SerieMensal {
    const ok = (Array.isArray(linhas) ? linhas : [])
        .map(l => ({ m: /^\d{2}\/\d{2}\/\d{4}$/.test(l?.data) ? iso(l.data).slice(0, 7) : '', t: Number(String(l?.valor).replace(',', '.')) }))
        .filter(x => x.m && Number.isFinite(x.t) && x.t > -10 && x.t < 10)
        .sort((a, b) => a.m.localeCompare(b.m));
    return { meses: ok.map(x => x.m), taxas: ok.map(x => x.t) };
}

async function buscarSgs(serie: number, ini: Date, fim: Date): Promise<any[]> {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 20000);
    try {
        const r = await fetch(URL_SGS(serie, br(ini), br(fim)), { signal: ctl.signal, headers: { accept: 'application/json' } });
        if (!r.ok) throw new Error(`Banco Central respondeu ${r.status} na série ${serie}`);
        return await r.json() as any[];
    } finally { clearTimeout(t); }
}

async function buscarTudo(): Promise<Indices> {
    const hoje = new Date();
    const dezAnos = new Date(Date.UTC(hoje.getUTCFullYear() - 10, hoje.getUTCMonth(), hoje.getUTCDate() + 1));
    const [cdi, selic, ipca] = await Promise.allSettled([buscarSgs(12, dezAnos, hoje), buscarSgs(11, dezAnos, hoje), buscarSgs(433, new Date(Date.UTC(2000, 0, 1)), hoje)]);
    const anterior = cache || indicesVazios();
    const novo: Indices = {
        cdi: cdi.status === 'fulfilled' ? serieDiariaDoSgs(cdi.value) : anterior.cdi,
        selic: selic.status === 'fulfilled' ? serieDiariaDoSgs(selic.value) : anterior.selic,
        ipca: ipca.status === 'fulfilled' ? serieMensalDoSgs(ipca.value) : anterior.ipca,
        em: new Date().toISOString()
    };
    for (const [nome, r] of [['CDI', cdi], ['Selic', selic], ['IPCA', ipca]] as const)
        if (r.status === 'rejected') console.warn(`[indices] não consegui buscar o ${nome} no Banco Central: ${(r.reason as Error)?.message || r.reason}`);
    if (!novo.cdi?.datas.length && !novo.selic?.datas.length && !novo.ipca?.meses.length) return anterior;
    if (cdi.status === 'rejected' && selic.status === 'rejected' && ipca.status === 'rejected') novo.em = anterior.em;
    return novo;
}

/** Atualiza o cache (uma busca por vez). */
export function atualizarIndices(): Promise<Indices> {
    if (!emAndamento) emAndamento = buscarTudo()
        .then(async i => {
            cache = i; buscadoEm = Date.now();
            await fs.writeFile(ARQUIVO, JSON.stringify(i)).catch(() => {});
            return i;
        })
        .catch(e => { console.warn('[indices] falha ao atualizar:', e?.message || e); buscadoEm = Date.now() - VALIDADE_MS + 15 * 60 * 1000; return cache || indicesVazios(); })
        .finally(() => { emAndamento = null; });
    return emAndamento;
}

/** Lê o cache do arquivo (ao subir o servidor) e já dispara uma atualização. */
export async function iniciarIndices(): Promise<void> {
    try {
        const i = JSON.parse(await fs.readFile(ARQUIVO, 'utf8')) as Indices;
        if (i && (i.cdi || i.ipca)) { cache = i; buscadoEm = Date.parse(i.em || '') || 0; }
    } catch { /* sem arquivo ainda */ }
    if (Date.now() - buscadoEm > VALIDADE_MS) void atualizarIndices();
}

/** O que já está em memória (sem esperar); se estiver velho, atualiza em segundo plano. */
export function indicesEmCache(): Indices {
    if (Date.now() - buscadoEm > VALIDADE_MS) void atualizarIndices();
    return cache || indicesVazios();
}

/** Espera os índices (só na primeira vez demora; depois é o cache). */
export async function obterIndices(): Promise<Indices> {
    if (cache && Date.now() - buscadoEm <= VALIDADE_MS) return cache;
    if (cache) { void atualizarIndices(); return cache; }
    return atualizarIndices();
}

/** Só para testes: coloca índices prontos no cache. */
export function definirIndicesParaTeste(i: Indices | null): void { cache = i; buscadoEm = i ? Date.now() : 0; }
