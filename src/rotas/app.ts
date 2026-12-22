// ══════════════════════════════════════════════════════════════════════════
// Rotas da APLICAÇÃO (analistas logados): /api/auth/*, /api/app/*, /api/admin/*
// As rotas antigas /api/mirror/* (página /teste) continuam funcionando.
// ══════════════════════════════════════════════════════════════════════════
import { rendaEmReais, normalizarFicha } from '../modules/ficha';
import { resumirJornada, sistemaDaFicha } from '../modules/jornada';
import { desprotegerPdf, pareceCriptografado, senhasDoCliente, cifrarSenha, decifrarSenha } from '../core/pdf-senha';
import { conferirFatura } from '../modules/fatura';
import { montarCalendario } from '../modules/calendario';
import { chaveRegra } from '../modules/consolidacao';
import fs from 'fs';
import path from 'path';
import express, { Request, Response } from 'express';
import multer from 'multer';
import { guardarArquivo, lerArquivo, apagarArquivo, nomeSeguro } from '../core/armazenamento';
import { chaveAdminConfere, criarAnalista, entrar, ErroLogin, exigirLogin, renovar } from '../core/auth';
import { Ajuste, Analise, Cliente, Documento, MODO_DEV, repo, limparDadosArquivo } from '../core/repositorio';
import { buildUserFriendlyError, jobs, novoJobId } from '../core/jobs';
import { analisarDocumento, ModuloDocumento } from '../core/pipeline';
import { novoUsageTotal } from '../core/ia';
import { buscarResultadoCacheado, hashArquivo, salvarResultadoCache } from '../core/supabase';
import { moduloExtrato } from '../modules/extrato';
import { finalizarFatura, moduloFatura } from '../modules/fatura';
import { AjusteLancamento, consolidar } from '../modules/consolidacao';
import { gerarExcel } from '../modules/excel';
import { gerarPlanilhaConsultoria, listarGrupos } from '../modules/planilha';
import { evolucaoMensal, linhaDoPainel, produtividade } from '../modules/painel';
import { CATEGORIAS, SUBCATEGORIAS } from '../modules/categorias';
import { basePlano, normalizarPlano, planoPadrao, simular } from '../modules/plano';
import { montarFoto } from '../modules/app-cliente';
import { obterIndices } from '../modules/indices';
import crypto from 'crypto';

const router = express.Router();

const uploadDir = path.join(process.cwd(), 'uploads');
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });
const upload = multer({
    storage: multer.diskStorage({
        destination: (_r, _f, cb) => cb(null, uploadDir),
        filename: (_r, f, cb) => cb(null, Date.now() + '-' + f.originalname.replace(/[^\w.\-]/g, '_'))
    }),
    limits: { fileSize: 100 * 1024 * 1024 }
});

const MODULOS: Record<string, ModuloDocumento<any>> = { extrato: moduloExtrato, fatura: moduloFatura };
const LIMITE_ARQUIVO = 20 * 1024 * 1024;   // arquivos do cliente: até 20 MB cada
const TIPOS_ACEITOS = /^(application\/pdf|image\/(jpeg|png|webp|heic|heif|gif)|application\/vnd\.openxmlformats-officedocument\.(spreadsheetml\.sheet|wordprocessingml\.document|presentationml\.presentation)|application\/vnd\.ms-excel|application\/msword|text\/(csv|plain)|application\/zip|application\/x-zip-compressed)$/i;
const EXT_ACEITAS = /\.(pdf|jpe?g|png|webp|heic|heif|gif|xlsx|xls|csv|docx|doc|pptx|txt|zip)$/i;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const pid = (req: Request): string => String(req.params.id || '');
const apagar = (p?: string) => { if (p) { try { fs.unlinkSync(p); } catch { /* já foi */ } } };

/** Envolve rota async: erro vira 500 com mensagem amigável. */
const rota = (fn: (req: Request, res: Response) => Promise<any>) => (req: Request, res: Response) => {
    fn(req, res).catch((e: any) => {
        console.error('[App] Erro:', e?.message || e);
        if (e instanceof ErroLogin) return res.status(e.status).json({ error: e.message });
        res.status(500).json({ error: 'Algo deu errado no servidor. Tente de novo.', details: e?.message });
    });
};

function semRepo(res: Response) {
    return res.status(503).json({ error: 'Banco de dados não configurado no servidor (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY).' });
}

// ─── Login ───────────────────────────────────────────────────────────────
router.post('/api/auth/login', rota(async (req, res) => {
    const { email, senha } = req.body || {};
    res.json(await entrar(email, senha));
}));

router.post('/api/auth/renovar', rota(async (req, res) => {
    res.json(await renovar(String(req.body?.renovacao || '')));
}));

router.post('/api/admin/analistas', rota(async (req, res) => {
    if (!chaveAdminConfere(String(req.get('x-mirror-key') || ''))) return res.status(401).json({ error: 'Chave de administrador inválida.' });
    const { email, senha, nome } = req.body || {};
    res.status(201).json(await criarAnalista(email, senha, nome));
}));

// Daqui pra baixo, tudo exige login
// ─── App do cliente: rota PÚBLICA (link pessoal, sem login) ──────────────
// Fica antes do exigirLogin. Devolve só a foto publicada pela consultora.
const acessosPublicos = new Map<string, { n: number; desde: number }>();
const TOKEN_OK = /^[A-Za-z0-9_-]{20,64}$/;
router.get('/api/publico/app/:token', rota(async (req, res) => {
    const ip = String(req.headers['x-forwarded-for'] || req.ip || '').split(',')[0].trim();
    const agora = Date.now(), a = acessosPublicos.get(ip);
    if (a && agora - a.desde < 60_000) { if (++a.n > 60) return res.status(429).json({ error: 'Muitas tentativas. Espere um minuto.' }); }
    else acessosPublicos.set(ip, { n: 1, desde: agora });
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Robots-Tag', 'noindex');
    const token = String(req.params.token || '');
    if (!repo || !TOKEN_OK.test(token)) return res.status(404).json({ error: 'Link inválido.' });
    const c = await repo.obterClientePorToken(token);
    if (!c || !c.app_ativo || !c.app_snapshot) return res.status(404).json({ error: 'Este link não está ativo. Fale com a sua consultora.' });
    res.json({ foto: c.app_snapshot });
}));

// Página do app e o manifesto (ícone / "Adicionar à tela inicial") de cada link
const paginaApp = [path.join(process.cwd(), 'public', 'cliente.html'), path.join(__dirname, '..', '..', 'public', 'cliente.html')].find(p => fs.existsSync(p)) || path.join(process.cwd(), 'public', 'cliente.html');
router.get('/c/:token', (req, res) => {
    res.setHeader('X-Robots-Tag', 'noindex');
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    if (!fs.existsSync(paginaApp)) return res.status(404).send('App indisponível.');
    res.sendFile(paginaApp);
});
router.get('/c/:token/manifest.webmanifest', (req, res) => {
    const token = String(req.params.token || '');
    if (!TOKEN_OK.test(token)) return res.status(404).end();
    res.type('application/manifest+json').send(JSON.stringify({
        name: 'Dees — minha vida financeira', short_name: 'Dees', start_url: `/c/${token}`, scope: `/c/${token}`,
        display: 'standalone', background_color: '#ffffff', theme_color: '#0F5A3F', lang: 'pt-BR',
        icons: [{ src: '/img/app-192.png', sizes: '192x192', type: 'image/png' }, { src: '/img/app-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }]
    }));
});

// Convite de calendário (.ics) da próxima conversa — botão "Adicionar à minha agenda"
// do app. Abre direto no Calendário do iPhone, no Outlook e no Google Agenda.
router.get('/c/:token/reuniao.ics', rota(async (req, res) => {
    const token = String(req.params.token || '');
    if (!repo || !TOKEN_OK.test(token)) return res.status(404).send('Link inválido.');
    const c = await repo.obterClientePorToken(token);
    const f: any = c?.app_ativo ? c.app_snapshot : null, pr = f?.proximaReuniao;
    if (!pr?.data) return res.status(404).send('Nenhuma conversa marcada.');
    const quem = f.consultora ? String(f.consultora) : 'sua consultora';
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Robots-Tag', 'noindex');
    res.type('text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', 'inline; filename="conversa-dees.ics"');
    res.send(montarIcs({ uid: `dees-${c!.id}-${pr.data}`, data: pr.data, hora: pr.hora, duracao: pr.duracao, titulo: `Conversa com ${quem} (Dees)`,
        descricao: `Conversa de acompanhamento financeiro com ${quem}.` + (f.contato?.whatsapp ? ` WhatsApp: https://wa.me/${f.contato.whatsapp}` : '') }));
}));

/** Arquivo .ics de um evento. Horário de Brasília (sem horário de verão desde 2019); sem hora = dia todo. */
function montarIcs(e: { uid: string; data: string; hora?: string; duracao?: number; titulo: string; descricao?: string }): string {
    const esc = (t: string) => t.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
    const z = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    const dia = e.data.replace(/-/g, '');
    let quando: string[];
    if (e.hora) {
        const ini = new Date(`${e.data}T${e.hora}:00-03:00`), fim = new Date(ini.getTime() + (e.duracao || 60) * 60_000);
        quando = [`DTSTART:${z(ini)}`, `DTEND:${z(fim)}`];
    } else {
        const prox = new Date(`${e.data}T12:00:00Z`); prox.setUTCDate(prox.getUTCDate() + 1);
        quando = [`DTSTART;VALUE=DATE:${dia}`, `DTEND;VALUE=DATE:${prox.toISOString().slice(0, 10).replace(/-/g, '')}`];
    }
    return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Dees//App do cliente//PT', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
        'BEGIN:VEVENT', `UID:${e.uid}@dees`, `DTSTAMP:${z(new Date())}`, ...quando, `SUMMARY:${esc(e.titulo)}`,
        ...(e.descricao ? [`DESCRIPTION:${esc(e.descricao)}`] : []),
        'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Lembrete', 'TRIGGER:-PT1H', 'END:VALARM',
        'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n');
}

router.use('/api/app', exigirLogin);

router.get('/api/app/me', (req, res) => res.json({ usuario: req.usuario, banco: repo?.modo || null }));

router.get('/api/app/categorias', (_req, res) => res.json({ categorias: CATEGORIAS, subcategorias: SUBCATEGORIAS }));

// ─── Clientes ────────────────────────────────────────────────────────────
router.get('/api/app/clientes', rota(async (_req, res) => {
    if (!repo) return semRepo(res);
    res.json({ clientes: await repo.listarClientes() });
}));

// ─── App do cliente: o que a consultora faz ─────────────────────────────
const novoToken = () => crypto.randomBytes(18).toString('base64url');
const estadoApp = (c: Cliente) => ({ token: c.app_token || null, ativo: !!c.app_ativo, publicadoEm: c.app_publicado_em || null, temFoto: !!c.app_snapshot });

router.get('/api/app/clientes/:id/app', rota(async (req, res) => {
    if (!repo) return semRepo(res);
    const c = UUID.test(pid(req)) ? await repo.obterCliente(pid(req)) : null;
    if (!c) return res.status(404).json({ error: 'Cliente não encontrado.' });
    res.json(estadoApp(c));
}));

/** Tira a foto da análise atual e publica (cria o link na primeira vez). */
/** Monta e guarda a foto do app do cliente (a mesma conta do botão "Publicar"). Sem documento, devolve null. */
async function publicarApp(c: Cliente, usuario: any, whatsapp: string | null, consultora?: string | null, manterAtivo = false) {
    const analise = await repo!.analiseAtual(c.id, usuario);
    const { docs, entrada, apuracao } = await montarApuracao(analise.id);
    if (!docs.length) return null;
    const { base, config } = planoDaAnalise(analise, apuracao, c);
    const foto = montarFoto({
        cliente: c, consultora: consultora ?? usuario?.nome ?? analise.analista ?? null, base, plano: config,
        parcelamentos: (apuracao.resumo as any).parcelamentos,
        mesesAnalise: Array.from(new Set(apuracao.lancamentos.map(l => l.mesReferencia))),
        lancamentos: apuracao.lancamentos,
        anterior: c.app_snapshot || null,
        whatsappConsultora: whatsapp,
        calendario: (() => { try { return montarCalendario({ lancamentos: apuracao.lancamentos, faturas: entrada.faturas, ficha: c.ficha }); } catch (e: any) { console.error('[calendario]', e?.message); return null; } })(),
        faturas: entrada.faturas
    });
    return repo!.salvarApp(c.id, { app_token: c.app_token || novoToken(), app_ativo: manterAtivo ? c.app_ativo !== false : true, app_snapshot: foto, app_publicado_em: foto.publicadoEm });
}

router.post('/api/app/clientes/:id/app/publicar', rota(async (req, res) => {
    if (!repo) return semRepo(res);
    const c = UUID.test(pid(req)) ? await repo.obterCliente(pid(req)) : null;
    if (!c) return res.status(404).json({ error: 'Cliente não encontrado.' });
    const salvo = await publicarApp(c, req.usuario, typeof req.body?.whatsapp === 'string' ? req.body.whatsapp : null);
    if (!salvo) return res.status(400).json({ error: 'Envie pelo menos um extrato ou fatura antes de publicar para o cliente.' });
    res.json(estadoApp(salvo));
}));

/** Atualiza de uma vez o app de todos os clientes que já têm app publicado (mesma consultora e WhatsApp de antes; quem estava desativado continua desativado). */
router.post('/api/app/apps/republicar-todos', rota(async (req, res) => {
    if (!repo) return semRepo(res);
    const lista = await repo.listarClientes();
    const feitos: string[] = [], falhas: { nome: string; erro: string }[] = [];
    for (const r of lista) {
        const c = await repo.obterCliente((r as any).id);
        if (!c || !c.app_snapshot) continue;
        try {
            const ant: any = c.app_snapshot;
            const salvo = await publicarApp(c, req.usuario, ant?.contato?.whatsapp || null, ant?.consultora ?? null, true);
            if (salvo) feitos.push(c.nome); else falhas.push({ nome: c.nome, erro: 'sem documentos' });
        } catch (e: any) { falhas.push({ nome: c.nome, erro: e?.message || String(e) }); }
    }
    res.json({ atualizados: feitos.length, feitos, falhas });
}));

/** Novo link: o antigo para de funcionar na hora. */
router.post('/api/app/clientes/:id/app/novo-link', rota(async (req, res) => {
    if (!repo) return semRepo(res);
    const c = UUID.test(pid(req)) ? await repo.obterCliente(pid(req)) : null;
    if (!c) return res.status(404).json({ error: 'Cliente não encontrado.' });
    res.json(estadoApp((await repo.salvarApp(c.id, { app_token: novoToken() }))!));
}));

router.post('/api/app/clientes/:id/app/ativo', rota(async (req, res) => {
    if (!repo) return semRepo(res);
    const c = UUID.test(pid(req)) ? await repo.obterCliente(pid(req)) : null;
    if (!c) return res.status(404).json({ error: 'Cliente não encontrado.' });
    const ativo = !!req.body?.ativo;
    if (ativo && !c.app_snapshot) return res.status(400).json({ error: 'Publique para o cliente antes de ativar o link.' });
    res.json(estadoApp((await repo.salvarApp(c.id, { app_ativo: ativo }))!));
}));

// ─── Painel: carteira + produtividade ────────────────────────────────────
router.get('/api/app/painel', rota(async (_req, res) => {
    if (!repo) return semRepo(res);
    const clientes = await repo.listarClientes();
    const todosDocs: { criado_em: string; custo_usd?: number | null }[] = [];
    const linhas = await Promise.all(clientes.map(async c => {
        const extra = { cpf: c.cpf || null, email: c.email || null };
        if (!c.analise || !c.documentos?.length) return { ...linhaDoPainel(c, c.analise || null, [], null), ...extra };
        const { docs, apuracao } = await montarApuracao(c.analise.id);
        todosDocs.push(...docs);
        return { ...linhaDoPainel(c, c.analise, docs, apuracao), ...extra };
    }));
    res.json({ linhas, produtividade: produtividade(linhas, todosDocs) });
}));

router.post('/api/app/clientes', rota(async (req, res) => {
    if (!repo) return semRepo(res);
    const nome = String(req.body?.nome || '').trim();
    if (!nome) return res.status(400).json({ error: 'Informe o nome do cliente.' });
    const corpo = { ...req.body, nome };
    const emReais = corpo.ficha ? rendaEmReais(normalizarFicha(corpo.ficha)) : null;
    if (emReais != null) corpo.renda_declarada = emReais;
    const cliente = await repo.criarCliente(corpo, req.usuario!);
    res.status(201).json({ cliente });
}));

router.patch('/api/app/clientes/:id', rota(async (req, res) => {
    if (!repo) return semRepo(res);
    if (!UUID.test(pid(req))) return res.status(404).json({ error: 'Cliente não encontrado.' });
    if ('nome' in (req.body || {}) && !String(req.body.nome || '').trim()) return res.status(400).json({ error: 'O nome não pode ficar vazio.' });
    const corpo = { ...(req.body || {}) };
    // A ficha chega por partes (tela da ficha, anotações, próximo contato): o que não veio continua como estava
    if (corpo.ficha && typeof corpo.ficha === 'object') {
        const atual = await repo.obterCliente(pid(req));
        if (!atual) return res.status(404).json({ error: 'Cliente não encontrado.' });
        corpo.ficha = { ...(atual.ficha || {}), ...corpo.ficha };
        // renda em moeda estrangeira: a renda em reais é sempre valor × cotação (todas as contas usam reais)
        const emReais = rendaEmReais(normalizarFicha(corpo.ficha));
        if (emReais != null) corpo.renda_declarada = emReais;
    }
    const cliente = await repo.atualizarCliente(pid(req), corpo);
    if (!cliente) return res.status(404).json({ error: 'Cliente não encontrado.' });
    res.json({ cliente });
}));

// ─── Apuração (cliente + análise + documentos + ajustes, já consolidado) ─
async function montarApuracao(analiseId: string) {
    const docs = await repo!.listarDocumentos(analiseId);
    const analiseReg = await repo!.obterAnalise(analiseId);
    const regras = (await repo!.listarRegras(analiseReg?.cliente_id || null))
        .map(r => ({ id: r.id, chave: r.chave, classe: r.classe as any, escopo: (r.cliente_id ? 'cliente' : 'todos') as 'cliente' | 'todos', exemplo: r.exemplo }));
    const ajustesRows = await repo!.listarAjustes(docs.map(d => d.id));
    const ajustes: Record<string, AjusteLancamento> = {};
    for (const a of ajustesRows) ajustes[`${a.documento_id}:${a.lancamento_ref}`] = a;
    const extratos = docs.filter(d => d.tipo === 'extrato');
    const faturas = docs.filter(d => d.tipo === 'fatura');
    const clienteReg = analiseReg?.cliente_id ? await repo!.obterCliente(analiseReg.cliente_id) : null;
    const entrada = {
        cotacoes: (clienteReg?.ficha as any)?.cotacoes || {},
        extratos: extratos.map(d => d.resultado),
        faturas: faturas.map(d => d.resultado),
        idsDocumentos: { extratos: extratos.map(d => d.id), faturas: faturas.map(d => d.id) },
        ajustes,
        regras
    };
    return { docs, entrada, apuracao: consolidar(entrada) };
}

/** Base da análise + plano salvo pelo analista (ou o sugerido, se ainda não salvou). */
function planoDaAnalise(analise: Analise, apuracao: ReturnType<typeof consolidar>, cliente?: Cliente | null) {
    const base = basePlano(apuracao.lancamentos, apuracao.resumo);
    return { base, config: analise.plano ? normalizarPlano(analise.plano) : planoPadrao(base, cliente?.ficha?.reservaAtual), salvo: !!analise.plano };
}

/** Conferência sempre com as regras de hoje (faturas antigas ganham as correções novas sem reenviar). Respeita o aceite da consultora. */
function conferenciaAtual(r: any) {
    if (!Array.isArray(r?.transacoes) || !r.transacoes.length) return r?.conferencia || null;
    try {
        const conf: any = conferirFatura(r);
        const ajustes = r.conferencia?.ajustes;
        if (ajustes?.length) { conf.ajustes = ajustes; if (conf.bateu) conf.observacao = conf.observacao + ' Ajustes automáticos: ' + ajustes.join(' '); }
        if (r.aceite && conf.bateu === false) { conf.bateu = true; conf.aceita = r.aceite; conf.observacao = `Diferença aceita por ${r.aceite.por}: ${r.aceite.motivo}`; }
        return conf;
    } catch { return r.conferencia || null; }
}
const resumoDocumento = (d: Documento) => {
    const r = d.resultado || {};
    return {
        id: d.id, tipo: d.tipo, nome_arquivo: d.nome_arquivo, banco: d.banco || r.banco, criado_em: d.criado_em,
        tem_arquivo: !!d.arquivo_caminho, arquivo_tamanho: d.arquivo_tamanho || null, custo_usd: d.custo_usd || 0,
        periodo: (() => { const ds = (Array.isArray(r.transacoes) ? r.transacoes : []).map((t: any) => String(t.data || '')).filter((x: string) => /^\d{4}-\d{2}-\d{2}/.test(x)).sort(); return ds.length ? { inicio: ds[0].slice(0, 10), fim: ds[ds.length - 1].slice(0, 10) } : null; })(),
        qualidade_ruim: d.qualidade_ruim, motivo_qualidade_ruim: r.motivoQualidadeRuim || null,
        titular: r.titular || null, relatorio: r.relatorioFalado || '',
        moeda: d.tipo === 'extrato' ? (r.moeda || 'BRL') : 'BRL',
        lancamentos: Array.isArray(r.transacoes) ? r.transacoes.length : 0,
        // só fatura
        vencimento: r.vencimento || null, valor_total: r.valorTotal ?? null, cartoes: r.cartoes || [],
        produto: r.produto || null, conferencia: d.tipo === 'fatura' ? conferenciaAtual(r) : r.conferencia || null,
        saldo_financiado: r.saldoFinanciado ?? null, encargos: r.encargosTotal ?? null,
        limite_disponivel: r.limiteDisponivel ?? null, proxima_fatura: r.proximaFatura ?? null,
        total_proximas_faturas: r.totalProximasFaturas ?? null, pagamento_minimo: r.pagamentoMinimo ?? null
    };
};

router.get('/api/app/clientes/:id', rota(async (req, res) => {
    if (!repo) return semRepo(res);
    if (!UUID.test(pid(req))) return res.status(404).json({ error: 'Cliente não encontrado.' });
    const cliente = await repo.obterCliente(pid(req));
    if (!cliente) return res.status(404).json({ error: 'Cliente não encontrado.' });
    const analise = await repo.analiseAtual(cliente.id, req.usuario!);
    const { docs, apuracao, entrada } = await montarApuracao(analise.id);
    const plano = planoDaAnalise(analise, apuracao, cliente);
    // Perfil do cliente: os mesmos números que o app do cliente mostraria se fosse publicado agora
    let perfil = null;
    if (docs.length) {
        try {
            perfil = montarFoto({
                cliente, consultora: req.usuario?.nome || analise.analista || null, base: plano.base, plano: plano.config,
                parcelamentos: (apuracao.resumo as any).parcelamentos,
                mesesAnalise: Array.from(new Set(apuracao.lancamentos.map(l => l.mesReferencia))),
                lancamentos: apuracao.lancamentos,
                anterior: cliente.app_snapshot || null,
                faturas: entrada.faturas
            });
        } catch (e: any) { console.error('[perfil]', e?.message); }
    }
    const arquivos = await repo.listarArquivos(cliente.id);
    res.json({ cliente, analise, documentos: docs.map(resumoDocumento), arquivos, apuracao, plano, evolucao: evolucaoMensal(apuracao.lancamentos), perfil, resumoPainel: linhaDoPainel(cliente, analise, docs, apuracao) });
}));

// ─── Calendário financeiro (dia a dia, só dias úteis) ────────────────────
// Jornada do cliente: resumo calculado no servidor (mesma conta do app)
// Índices do Banco Central (CDI, Selic, IPCA) para a renda fixa: a tela faz a mesma conta do servidor.
router.get('/api/app/indices', rota(async (_req, res) => {
    const i = await obterIndices();
    res.json({ ...i, ok: !!(i.cdi?.datas.length || i.ipca?.meses.length) });
}));

router.get('/api/app/clientes/:id/jornada', rota(async (req, res) => {
    if (!repo) return semRepo(res);
    const c = UUID.test(pid(req)) ? await repo.obterCliente(pid(req)) : null;
    if (!c) return res.status(404).json({ error: 'Cliente não encontrado.' });
    const analise = await repo.analiseAtual(c.id, req.usuario!);
    const taxa = analise.plano ? normalizarPlano(analise.plano).taxaAno : 10;
    const ficha: any = c.ficha || {};
    res.json({ resumo: resumirJornada(ficha.jornada, sistemaDaFicha(ficha), taxa, new Date(), ficha.cotacoes || {}), sistema: sistemaDaFicha(ficha) });
}));

router.get('/api/app/clientes/:id/calendario', rota(async (req, res) => {
    if (!repo) return semRepo(res);
    const c = UUID.test(pid(req)) ? await repo.obterCliente(pid(req)) : null;
    if (!c) return res.status(404).json({ error: 'Cliente não encontrado.' });
    const analise = await repo.analiseAtual(c.id, req.usuario!);
    const { entrada, apuracao } = await montarApuracao(analise.id);
    res.json(montarCalendario({ lancamentos: apuracao.lancamentos, faturas: entrada.faturas, ficha: c.ficha }));
}));

// ─── Documentos ──────────────────────────────────────────────────────────
router.post('/api/app/clientes/:id/documentos', upload.single('file'), rota(async (req, res) => {
    const filePath = req.file?.path;
    if (!repo) { apagar(filePath); return semRepo(res); }
    if (!req.file || !filePath) return res.status(400).json({ error: 'Nenhum arquivo enviado.' });
    const tipo = String(req.body?.tipoDocumento || '').toLowerCase();
    const modulo = MODULOS[tipo];
    if (!modulo) { apagar(filePath); return res.status(400).json({ error: 'Escolha se o documento é extrato bancário ou fatura de cartão.' }); }
    const cliente = UUID.test(pid(req)) ? await repo.obterCliente(pid(req)) : null;
    if (!cliente) { apagar(filePath); return res.status(404).json({ error: 'Cliente não encontrado.' }); }

    const analise = await repo.analiseAtual(cliente.id, req.usuario!);
    const { mimetype, originalname } = req.file;
    const password = req.body?.password ? String(req.body.password) : undefined;
    const jobId = novoJobId();
    const startedAt = Date.now();
    const usuario = req.usuario!;
    jobs.set(jobId, { status: 'processing', tipoDocumento: tipo, startedAt });
    console.log(`[App] Job ${jobId} (${tipo}) — cliente ${cliente.id} — ${originalname}`);

    const lembrarSenha = String(req.body?.lembrarSenha ?? '1') !== '0';

    (async () => {
        try {
            const original = await fs.promises.readFile(filePath);
            const fileHash = hashArquivo(original);
            // PDF com senha: tenta a digitada, as já usadas neste cliente, CPF e nascimento.
            // O que segue para a leitura (e fica guardado) é o PDF já sem senha.
            if (mimetype === 'application/pdf' && pareceCriptografado(original)) {
                const fichaAtual: any = cliente.ficha || {};
                const lembradas = (fichaAtual.senhasPdf || []).map(decifrarSenha).filter(Boolean) as string[];
                const aberto = await desprotegerPdf(original, password, [...lembradas, ...senhasDoCliente(cliente.cpf, fichaAtual.nascimento)]);
                if (aberto.protegido) await fs.promises.writeFile(filePath, aberto.buffer);
                if (aberto.protegido) console.log(`[App] Job ${jobId}: PDF protegido aberto (${aberto.comoAbriu}).`);
                if (aberto.comoAbriu === 'senha-digitada' && lembrarSenha && aberto.senhaUsada && !lembradas.includes(aberto.senhaUsada)) {
                    const cifrada = cifrarSenha(aberto.senhaUsada);
                    if (cifrada) {
                        try {
                            const atual = await repo!.obterCliente(cliente.id);
                            const fa: any = atual?.ficha || {};
                            await repo!.atualizarCliente(cliente.id, { ficha: { ...fa, senhasPdf: [...(fa.senhasPdf || []), cifrada] } as any });
                        } catch (e: any) { console.error('[App] Senha do PDF não guardada:', e?.message); }
                    }
                }
            }
            const cacheado = await buscarResultadoCacheado(fileHash, tipo, usuario.id || 'admin');
            const usage = novoUsageTotal();
            const result: any = cacheado
                ? { ...cacheado, _custoUSDTotal: 0 }
                : await analisarDocumento(modulo, filePath, mimetype, usage, undefined, (progress) => {
                    const atual = jobs.get(jobId);
                    if (atual?.status === 'processing') jobs.set(jobId, { ...atual, progress });
                });
            if (!cacheado && !result.qualidadeRuim && result.transacoes?.length) {
                const { _tokensInput, _tokensOutput, _tokensCacheWrite, _tokensCacheRead, _custoUSD, _custoUSDTentativasFalhas, _custoUSDTotal, _modelo, ...limpo } = result;
                await salvarResultadoCache(fileHash, tipo, usuario.id || 'admin', undefined, limpo);
            }
            const { _tokensInput, _tokensOutput, _tokensCacheWrite, _tokensCacheRead, _custoUSD, _custoUSDTentativasFalhas, _custoUSDTotal, _modelo, ...resultado } = result;
            const tempo = (Date.now() - startedAt) / 1000;
            // Guarda o PDF/foto original para visualizar e baixar depois (se falhar, a leitura continua valendo)
            let arquivo_caminho: string | null = null;
            const tamanho = (await fs.promises.stat(filePath)).size;
            if (tamanho <= LIMITE_ARQUIVO) {
                try {
                    const caminho = `clientes/${cliente.id}/documentos/${crypto.randomUUID()}-${nomeSeguro(originalname)}`;
                    await guardarArquivo(caminho, await fs.promises.readFile(filePath), mimetype);
                    arquivo_caminho = caminho;
                } catch (e: any) { console.error('[App] Original não guardado:', e?.message); }
            }
            const doc = await repo!.inserirDocumento({
                arquivo_caminho, arquivo_mime: arquivo_caminho ? mimetype : null, arquivo_tamanho: arquivo_caminho ? tamanho : null,
                analise_id: analise.id, tipo: tipo as any, nome_arquivo: originalname, file_hash: fileHash, resultado,
                custo_usd: _custoUSDTotal || 0, tokens_input: _tokensInput || 0, tokens_output: _tokensOutput || 0,
                tokens_cache_write: _tokensCacheWrite || 0, tokens_cache_read: _tokensCacheRead || 0,
                modelo_usado: _modelo || (cacheado ? 'cache' : ''), tempo_processamento: Math.round(tempo * 10) / 10
            });
            jobs.set(jobId, { status: 'completed', tipoDocumento: tipo, result: { documentoId: doc.id, qualidadeRuim: doc.qualidade_ruim }, startedAt, completedAt: Date.now() });
            console.log(`[App] Job ${jobId} salvo como documento ${doc.id} em ${tempo.toFixed(1)}s — custo $${(_custoUSDTotal || 0).toFixed(4)}`);
        } catch (error: any) {
            const ehSenha = error?.code === 'PDF_PASSWORD_REQUIRED' || error?.code === 'PDF_PASSWORD_INCORRECT';
            if (!ehSenha) console.error(`[App] Job ${jobId} falhou:`, error?.message);
            jobs.set(jobId, { status: 'error', tipoDocumento: tipo, error: buildUserFriendlyError(error), errorCode: error?.code || null, startedAt, completedAt: Date.now() });
        } finally {
            apagar(filePath);
        }
    })();

    res.status(202).json({ jobId });
}));

// SÓ NO MODO DE DESENVOLVIMENTO (MIRROR_MODO_DEV=1): importa um resultado pronto,
// sem chamar a IA — usado nos testes locais. Em produção esta rota não existe.
if (MODO_DEV) {
    router.post('/api/app/clientes/:id/documentos-json', rota(async (req, res) => {
        if (!repo) return semRepo(res);
        const tipo = String(req.body?.tipo || '');
        if (!['extrato', 'fatura'].includes(tipo) || !Array.isArray(req.body?.resultado?.transacoes)) return res.status(400).json({ error: 'tipo e resultado.transacoes são obrigatórios.' });
        const cliente = await repo.obterCliente(pid(req));
        if (!cliente) return res.status(404).json({ error: 'Cliente não encontrado.' });
        const analise = await repo.analiseAtual(cliente.id, req.usuario!);
        const resultado = tipo === 'fatura' ? finalizarFatura(req.body.resultado) : req.body.resultado;
        let arquivo_caminho: string | null = null;
        if (typeof req.body.arquivoBase64 === 'string') {   // testes: simula o PDF original guardado
            arquivo_caminho = `clientes/${cliente.id}/documentos/${crypto.randomUUID()}-${nomeSeguro(req.body.nome || 'doc.pdf')}`;
            await guardarArquivo(arquivo_caminho, Buffer.from(req.body.arquivoBase64, 'base64'), 'application/pdf');
        }
        const doc = await repo.inserirDocumento({ analise_id: analise.id, tipo: tipo as any, nome_arquivo: req.body.nome || 'importado.json', resultado,
            custo_usd: Number(req.body.custo_usd) || 0, tempo_processamento: Number(req.body.tempo) || 0,
            arquivo_caminho, arquivo_mime: arquivo_caminho ? 'application/pdf' : null, arquivo_tamanho: arquivo_caminho ? Buffer.byteLength(req.body.arquivoBase64, 'base64') : null });
        res.status(201).json({ documentoId: doc.id });
    }));
}

router.get('/api/app/jobs/:jobId', (req, res) => {
    const job = jobs.get(req.params.jobId);
    if (!job) return res.status(404).json({ error: 'Processamento não encontrado (pode ter expirado).' });
    const { resultCompleto, ...seguro } = job as any;
    res.json(seguro);
});

router.delete('/api/app/documentos/:id', rota(async (req, res) => {
    if (!repo) return semRepo(res);
    const doc = UUID.test(pid(req)) ? await repo.obterDocumento(pid(req)) : null;
    if (!doc) return res.status(404).json({ error: 'Documento não encontrado.' });
    await repo.excluirDocumento(doc.id);
    await apagarArquivo(doc.arquivo_caminho);
    res.json({ ok: true });
}));

// ── Corrigir a conferência de uma fatura (sem apagar e reenviar) ─────────
// acao: reconferir | ignorar {indice, motivo} | restaurar {indice} | adicionar {linha} | aceitar {motivo} | desfazer_aceite
// Linhas nunca são apagadas: "ignorar" marca a linha (o índice das outras não muda, as classificações ficam no lugar).
// Moeda do extrato (dez/2026): a IA reconhece pelo documento; a consultora confirma ou troca aqui.
router.post('/api/app/documentos/:id/moeda', rota(async (req, res) => {
    if (!repo) return semRepo(res);
    const doc = UUID.test(pid(req)) ? await repo.obterDocumento(pid(req)) : null;
    if (!doc) return res.status(404).json({ error: 'Documento não encontrado.' });
    if (doc.tipo !== 'extrato') return res.status(400).json({ error: 'Só extrato de conta tem moeda (a fatura já vem em reais).' });
    const moeda = String(req.body?.moeda || '').toUpperCase();
    if (!['BRL', 'USD', 'AUD', 'EUR', 'GBP', 'CAD'].includes(moeda)) return res.status(400).json({ error: 'Moeda inválida.' });
    await repo.atualizarResultadoDocumento(doc.id, { ...(doc.resultado || {}), moeda });
    res.json({ ok: true, moeda });
}));

router.post('/api/app/documentos/:id/conferencia', rota(async (req, res) => {
    if (!repo) return semRepo(res);
    const doc = UUID.test(pid(req)) ? await repo.obterDocumento(pid(req)) : null;
    if (!doc) return res.status(404).json({ error: 'Documento não encontrado.' });
    if (doc.tipo !== 'fatura') return res.status(400).json({ error: 'Só faturas têm conferência.' });
    const r: any = JSON.parse(JSON.stringify(doc.resultado || {}));
    r.transacoes = Array.isArray(r.transacoes) ? r.transacoes : [];
    const quem = (req as any).usuario?.nome || 'consultora';
    const b = req.body || {}, acao = String(b.acao || '');
    const idx = Number(b.indice);
    const indiceOk = Number.isInteger(idx) && idx >= 0 && idx < r.transacoes.length;
    const hist = (txt: string) => { r.correcoes = [...(Array.isArray(r.correcoes) ? r.correcoes : []), { em: new Date().toISOString(), por: quem, txt }].slice(-100); };
    const brl = (n: number) => 'R$ ' + Number(n).toFixed(2).replace('.', ',');
    if (acao === 'ignorar' || acao === 'restaurar') {
        if (!indiceOk) return res.status(400).json({ error: 'Linha inválida.' });
        const t = r.transacoes[idx];
        if (acao === 'ignorar') { t.ignorada = true; t.motivoIgnorada = String(b.motivo || '').slice(0, 120) || 'lida errado'; hist(`Tirou "${t.estabelecimento}" (${brl(t.valor)}): ${t.motivoIgnorada}`); }
        else { delete t.ignorada; delete t.motivoIgnorada; hist(`Voltou "${t.estabelecimento}" (${brl(t.valor)})`); }
    } else if (acao === 'adicionar') {
        const l = b.linha || {};
        const valor = Number(String(l.valor ?? '').replace(/\./g, '').replace(',', '.'));
        if (!/^\d{4}-\d{2}-\d{2}$/.test(String(l.data || '')) || !(valor > 0) || !String(l.estabelecimento || '').trim()) return res.status(400).json({ error: 'Informe data, descrição e valor da linha.' });
        const pa = Number(l.parcelaAtual) || undefined, pt = Number(l.parcelaTotal) || undefined;
        const tipo = ['compra', 'anuidade', 'tarifa', 'estorno', 'encargo', 'iof'].includes(l.tipo) ? l.tipo : 'compra';
        r.transacoes.push({ data: l.data, estabelecimento: String(l.estabelecimento).trim().slice(0, 80), valor: Math.round(valor * 100) / 100, tipo,
            secao: tipo === 'anuidade' || tipo === 'tarifa' ? 'produtos_servicos' : tipo === 'encargo' || tipo === 'iof' ? 'encargos' : 'compras',
            cartaoFinal: l.cartaoFinal ? String(l.cartaoFinal).slice(0, 8) : undefined, portador: l.portador || r.titular || undefined,
            categoria: String(l.categoria || 'Outros').slice(0, 40), ...(pa && pt && pt > 1 ? { parcelaAtual: pa, parcelaTotal: pt } : {}), adicionadaPor: quem });
        hist(`Adicionou "${String(l.estabelecimento).trim()}" (${brl(valor)})`);
    } else if (acao === 'aceitar') {
        const motivo = String(b.motivo || '').trim().slice(0, 200);
        if (!motivo) return res.status(400).json({ error: 'Escreva o motivo para aceitar a diferença.' });
        r.aceite = { por: quem, em: new Date().toISOString(), motivo };
        hist(`Aceitou a diferença: ${motivo}`);
    } else if (acao === 'desfazer_aceite') {
        delete r.aceite; hist('Desfez o aceite da diferença');
    } else if (acao !== 'reconferir') return res.status(400).json({ error: 'Ação desconhecida.' });
    const conf: any = conferenciaAtual(r);
    r.conferencia = conf;
    await repo.atualizarResultadoDocumento(doc.id, r);
    res.json({ ok: true, conferencia: conf, transacoes: r.transacoes, correcoes: r.correcoes || [] });
}));

// ── Arquivos guardados (original do extrato/fatura e arquivos do cliente) ──
/** Envia o arquivo para o navegador: ?baixar=1 força o download; sem ele abre na aba (PDF/imagem). */
async function enviarArquivo(res: Response, caminho: string | null | undefined, nome: string, mime: string | null | undefined, baixar: boolean) {
    const a = caminho ? await lerArquivo(caminho) : null;
    if (!a) return res.status(404).json({ error: 'Arquivo não encontrado no armazenamento.' });
    const tipo = mime || a.mime || 'application/octet-stream';
    const visualizavel = /^(application\/pdf|image\/|text\/plain)/.test(tipo);
    res.setHeader('Content-Type', tipo);
    res.setHeader('Content-Length', String(a.buf.length));
    res.setHeader('Content-Disposition', `${baixar || !visualizavel ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(nome)}`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.end(a.buf);
}

router.get('/api/app/documentos/:id/arquivo', rota(async (req, res) => {
    if (!repo) return semRepo(res);
    const doc = UUID.test(pid(req)) ? await repo.obterDocumento(pid(req)) : null;
    if (!doc) return res.status(404).json({ error: 'Documento não encontrado.' });
    if (!doc.arquivo_caminho) return res.status(404).json({ error: 'O original deste documento não foi guardado (enviado antes desta função existir).' });
    await enviarArquivo(res, doc.arquivo_caminho, doc.nome_arquivo || 'documento', doc.arquivo_mime, req.query.baixar === '1');
}));

const uploadArquivo = multer({
    storage: multer.diskStorage({
        destination: (_r, _f, cb) => cb(null, uploadDir),
        filename: (_r, f, cb) => cb(null, Date.now() + '-' + nomeSeguro(f.originalname))
    }),
    limits: { fileSize: LIMITE_ARQUIVO }
});

router.get('/api/app/clientes/:id/arquivos', rota(async (req, res) => {
    if (!repo) return semRepo(res);
    res.json({ arquivos: UUID.test(pid(req)) ? await repo.listarArquivos(pid(req)) : [] });
}));

router.post('/api/app/clientes/:id/arquivos', (req, res, next) => {
    uploadArquivo.single('file')(req, res, (err: any) => {
        if (err?.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'O arquivo passa de 20 MB.' });
        if (err) return res.status(400).json({ error: 'Não foi possível receber o arquivo.' });
        next();
    });
}, rota(async (req, res) => {
    const filePath = req.file?.path;
    try {
        if (!repo) return semRepo(res);
        if (!req.file || !filePath) return res.status(400).json({ error: 'Nenhum arquivo enviado.' });
        const cliente = UUID.test(pid(req)) ? await repo.obterCliente(pid(req)) : null;
        if (!cliente) return res.status(404).json({ error: 'Cliente não encontrado.' });
        const { originalname, mimetype, size } = req.file;
        if (!TIPOS_ACEITOS.test(mimetype) && !EXT_ACEITAS.test(originalname)) return res.status(415).json({ error: 'Tipo de arquivo não aceito. Use PDF, imagem, Excel, Word, CSV ou ZIP.' });
        const caminho = `clientes/${cliente.id}/arquivos/${crypto.randomUUID()}-${nomeSeguro(originalname)}`;
        await guardarArquivo(caminho, await fs.promises.readFile(filePath), mimetype);
        const d = limparDadosArquivo({ nome: req.body?.nome || originalname.replace(/\.[^.]+$/, ''), categoria: req.body?.categoria || 'outros', anotacao: req.body?.anotacao || '' });
        try {
            const arquivo = await repo.inserirArquivo({
                cliente_id: cliente.id, nome: d.nome!, categoria: d.categoria!, anotacao: d.anotacao ?? null,
                nome_original: originalname.slice(0, 255), mime: mimetype || null, tamanho: size, caminho,
                enviado_por: req.usuario?.nome || null, enviado_por_id: req.usuario?.id || null
            });
            res.status(201).json({ arquivo });
        } catch (e) { await apagarArquivo(caminho); throw e; }
    } finally { apagar(filePath); }
}));

router.patch('/api/app/arquivos/:id', rota(async (req, res) => {
    if (!repo) return semRepo(res);
    const a = UUID.test(pid(req)) ? await repo.atualizarArquivo(pid(req), req.body || {}) : null;
    if (!a) return res.status(404).json({ error: 'Arquivo não encontrado.' });
    res.json({ arquivo: a });
}));

router.delete('/api/app/arquivos/:id', rota(async (req, res) => {
    if (!repo) return semRepo(res);
    const a = UUID.test(pid(req)) ? await repo.obterArquivo(pid(req)) : null;
    if (!a) return res.status(404).json({ error: 'Arquivo não encontrado.' });
    await repo.excluirArquivo(a.id);
    await apagarArquivo(a.caminho);
    res.json({ ok: true });
}));

router.get('/api/app/arquivos/:id/conteudo', rota(async (req, res) => {
    if (!repo) return semRepo(res);
    const a = UUID.test(pid(req)) ? await repo.obterArquivo(pid(req)) : null;
    if (!a) return res.status(404).json({ error: 'Arquivo não encontrado.' });
    const ext = (a.nome_original || '').match(/\.[^.]+$/)?.[0] || '';
    await enviarArquivo(res, a.caminho, a.nome.endsWith(ext) ? a.nome : a.nome + ext, a.mime, req.query.baixar === '1');
}));

// ─── Ajustes do analista ─────────────────────────────────────────────────
const SITUACOES = new Set(['incluido', 'excluido', 'entre_contas']);
const CLASSES = new Set(['fixo', 'variavel', 'investimento', 'entrada', 'cartao_vista', 'fora']);

router.put('/api/app/analises/:id/ajustes', rota(async (req, res) => {
    if (!repo) return semRepo(res);
    const analise = UUID.test(pid(req)) ? await repo.obterAnalise(pid(req)) : null;
    if (!analise) return res.status(404).json({ error: 'Análise não encontrada.' });
    const lista = Array.isArray(req.body?.ajustes) ? req.body.ajustes : null;
    if (!lista || !lista.length) return res.status(400).json({ error: 'Nenhum ajuste enviado.' });
    if (lista.length > 2000) return res.status(400).json({ error: 'Ajustes demais de uma vez.' });

    const docs = await repo.listarDocumentos(analise.id);
    const docIds = new Set(docs.map(d => d.id));
    const qtdPorDoc = new Map(docs.map(d => [d.id, Array.isArray(d.resultado?.transacoes) ? d.resultado.transacoes.length : 0]));
    const salvar: Ajuste[] = [];
    const remover: { documento_id: string; lancamento_ref: number }[] = [];
    const texto = (v: any, max: number) => v == null || String(v).trim() === '' ? null : String(v).trim().slice(0, max);

    for (const a of lista) {
        const [docId, refTxt] = String(a?.id || '').split(':');
        const ref = Number(refTxt);
        if (!docIds.has(docId) || !Number.isInteger(ref) || ref < 0 || ref >= (qtdPorDoc.get(docId) || 0)) {
            return res.status(400).json({ error: `Lançamento inválido: ${a?.id}` });
        }
        if (a.situacao != null && !SITUACOES.has(a.situacao)) return res.status(400).json({ error: `Situação inválida: ${a.situacao}` });
        if (a.classe != null && !CLASSES.has(a.classe)) return res.status(400).json({ error: `Classificação inválida: ${a.classe}` });
        const linha: Ajuste = {
            documento_id: docId, lancamento_ref: ref,
            categoria: texto(a.categoria, 80), subcategoria: texto(a.subcategoria, 80),
            observacao: texto(a.observacao, 1000), situacao: a.situacao || null, classe: a.classe || null,
            atualizado_por: req.usuario!.nome, atualizado_por_id: req.usuario!.id
        };
        if (!linha.categoria && !linha.subcategoria && !linha.observacao && !linha.situacao && !linha.classe) remover.push({ documento_id: docId, lancamento_ref: ref });
        else salvar.push(linha);
    }
    await repo.salvarAjustes(salvar, remover);
    const { apuracao } = await montarApuracao(analise.id);
    res.json({ apuracao, plano: planoDaAnalise(analise, apuracao, await repo.obterCliente(analise.cliente_id)), salvoEm: new Date().toISOString() });
}));

// ─── Regras "lembrar sempre" ─────────────────────────────────────────────
// A classificação de um lançamento vira regra: tudo o que chegar depois com a
// mesma descrição (deste cliente ou de todos) já entra classificado.
router.get('/api/app/regras', rota(async (req, res) => {
    if (!repo) return semRepo(res);
    const cli = String(req.query.cliente || '');
    res.json({ regras: await repo.listarRegras(UUID.test(cli) ? cli : null) });
}));
router.post('/api/app/regras', rota(async (req, res) => {
    if (!repo) return semRepo(res);
    const classe = String(req.body?.classe || ''), escopo = req.body?.escopo === 'cliente' ? 'cliente' : 'todos';
    const descricao = String(req.body?.descricao || '').slice(0, 200);
    const chave = String(req.body?.chave || '').trim() ? String(req.body.chave).trim().toUpperCase().slice(0, 60) : chaveRegra(descricao);
    if (!CLASSES.has(classe)) return res.status(400).json({ error: 'Classificação inválida.' });
    if (chave.replace(/ /g, '').length < 3) return res.status(400).json({ error: 'Não deu para tirar um nome reconhecível dessa descrição.' });
    const analise = UUID.test(String(req.body?.analiseId || '')) ? await repo.obterAnalise(String(req.body.analiseId)) : null;
    const clienteId = escopo === 'cliente' ? (analise?.cliente_id || null) : null;
    if (escopo === 'cliente' && !clienteId) return res.status(400).json({ error: 'Cliente não encontrado para a regra.' });
    const regra = await repo.salvarRegra({ cliente_id: clienteId, chave, exemplo: descricao || null, classe: classe as any, criado_por: req.usuario!.nome, criado_por_id: req.usuario!.id });
    if (!analise) return res.json({ regra });
    const { apuracao } = await montarApuracao(analise.id);
    res.json({ regra, apuracao, plano: planoDaAnalise(analise, apuracao, await repo.obterCliente(analise.cliente_id)) });
}));
router.delete('/api/app/regras/:id', rota(async (req, res) => {
    if (!repo) return semRepo(res);
    if (!UUID.test(pid(req))) return res.status(400).json({ error: 'Regra inválida.' });
    await repo.excluirRegra(pid(req));
    const analise = UUID.test(String(req.query.analise || '')) ? await repo.obterAnalise(String(req.query.analise)) : null;
    if (!analise) return res.json({ ok: true });
    const { apuracao } = await montarApuracao(analise.id);
    res.json({ ok: true, apuracao, plano: planoDaAnalise(analise, apuracao, await repo.obterCliente(analise.cliente_id)) });
}));

router.patch('/api/app/analises/:id', rota(async (req, res) => {
    if (!repo) return semRepo(res);
    const temStatus = req.body?.status !== undefined, temPlano = req.body?.plano !== undefined;
    const status = String(req.body?.status || '');
    if (!temStatus && !temPlano) return res.status(400).json({ error: 'Nada para atualizar.' });
    if (temStatus && !['aberta', 'concluida'].includes(status)) return res.status(400).json({ error: 'Situação da análise inválida.' });
    const analise = UUID.test(pid(req)) ? await repo.obterAnalise(pid(req)) : null;
    if (!analise) return res.status(404).json({ error: 'Análise não encontrada.' });
    // plano: null volta para o sugerido; senão é validado campo a campo
    const plano = temPlano ? (req.body.plano === null ? null : normalizarPlano(req.body.plano)) : undefined;
    await repo.atualizarAnalise(analise.id, { status: temStatus ? status as any : undefined, plano: plano as any });
    res.json({ ok: true, status: temStatus ? status : analise.status, plano });
}));

// ─── Plano do cliente: base + plano + simulação (para outros aplicativos) ─
router.get('/api/app/analises/:id/simulacao', rota(async (req, res) => {
    if (!repo) return semRepo(res);
    const analise = UUID.test(pid(req)) ? await repo.obterAnalise(pid(req)) : null;
    if (!analise) return res.status(404).json({ error: 'Análise não encontrada.' });
    const { apuracao } = await montarApuracao(analise.id);
    const plano = planoDaAnalise(analise, apuracao, await repo.obterCliente(analise.cliente_id));
    const meses = Math.round(Math.min(480, Math.max(12, Number(req.query.meses) || 240)));
    res.json({ ...plano, simulacao: simular(plano.base, plano.config, meses) });
}));

router.get('/api/app/analises/:id/excel', rota(async (req, res) => {
    if (!repo) return semRepo(res);
    const analise = UUID.test(pid(req)) ? await repo.obterAnalise(pid(req)) : null;
    if (!analise) return res.status(404).json({ error: 'Análise não encontrada.' });
    const cliente = await repo.obterCliente(analise.cliente_id);
    const { docs, entrada } = await montarApuracao(analise.id);
    if (!docs.length) return res.status(400).json({ error: 'Esta análise ainda não tem documentos.' });
    const buffer = await gerarExcel({ ...entrada, cliente: cliente?.nome, analista: req.usuario?.nome });
    const nome = `Mirror - ${(cliente?.nome || 'cliente').replace(/[^\p{L}\p{N}\- ]/gu, '').trim()} - ${new Date().toISOString().slice(0, 10)}.xlsx`;
    const nomeAscii = nome.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\x20-\x7e]/g, '_');
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${nomeAscii}"; filename*=UTF-8''${encodeURIComponent(nome)}`);
    res.send(buffer);
}));

// ─── Planilha da consultoria (modelo do cliente preenchido) ─────────────
// Lançamentos com o mesmo nome que podem virar uma linha só (o analista escolhe)
router.get('/api/app/analises/:id/planilha/grupos', rota(async (req, res) => {
    if (!repo) return semRepo(res);
    const analise = UUID.test(pid(req)) ? await repo.obterAnalise(pid(req)) : null;
    if (!analise) return res.status(404).json({ error: 'Análise não encontrada.' });
    const { apuracao } = await montarApuracao(analise.id);
    res.json({ grupos: listarGrupos(apuracao.lancamentos) });
}));

// ─── Planilha ÚNICA do cliente (dez/2026) ───────────────────────────────
// Cada cliente tem uma planilha só, guardada nos arquivos dele. O botão "Atualizar planilha"
// gera de novo com tudo o que está no sistema e substitui o conteúdo (mesmo arquivo, mesmo nome).
// As escolhas de "juntar nomes repetidos" ficam guardadas para a próxima atualização.
const MARCA_PLANILHA = '/planilha-consultoria/';
const ehPlanilhaUnica = (a: { caminho: string }) => a.caminho.includes(MARCA_PLANILHA);
const MIME_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

router.post('/api/app/analises/:id/planilha/atualizar', rota(async (req, res) => {
    if (!repo) return semRepo(res);
    const analise = UUID.test(pid(req)) ? await repo.obterAnalise(pid(req)) : null;
    if (!analise) return res.status(404).json({ error: 'Análise não encontrada.' });
    const cliente = await repo.obterCliente(analise.cliente_id);
    if (!cliente) return res.status(404).json({ error: 'Cliente não encontrado.' });
    const { docs, apuracao } = await montarApuracao(analise.id);
    if (!docs.length) return res.status(400).json({ error: 'Esta análise ainda não tem documentos.' });
    const juntar = req.body?.juntar === true;
    const separar = (Array.isArray(req.body?.separar) ? req.body.separar : []).map((x: any) => String(x).trim().slice(0, 120)).filter(Boolean).slice(0, 300);
    const r = await gerarPlanilhaConsultoria(apuracao.lancamentos, apuracao.resumo.parcelamentos, { projetarParcelas: true, cliente: cliente.nome, juntar, naoJuntar: separar });
    const resumo = { meses: r.meses, mesesProjetados: r.mesesProjetados, linhas: r.linhas, aClassificar: r.aClassificar, aClassificarCartao: r.aClassificarCartao, abasCriadas: r.abasCriadas, linhasExtras: r.linhasExtras, juntados: r.juntados, agrupados: r.agrupados, avisos: r.avisos };
    const anotacao = JSON.stringify({ juntar, separar, resumo });
    const limpo = cliente.nome.replace(/[^\p{L}\p{N}\- ]/gu, '').trim() || 'cliente';
    const caminho = `clientes/${cliente.id}${MARCA_PLANILHA}${crypto.randomUUID()}.xlsx`;
    await guardarArquivo(caminho, r.buffer, MIME_XLSX);
    const atual = (await repo.listarArquivos(cliente.id)).find(ehPlanilhaUnica);
    const caminhoAntigo = atual?.caminho;
    const quem = { enviado_por: req.usuario?.nome || null, enviado_por_id: req.usuario?.id || null };
    let arquivo;
    try {
        arquivo = atual
            ? await repo.trocarConteudoArquivo(atual.id, { caminho, tamanho: r.buffer.length, anotacao, ...quem })
            : await repo.inserirArquivo({ cliente_id: cliente.id, nome: `Planilha - ${limpo}`, categoria: 'planilha', anotacao, nome_original: `Planilha - ${limpo}.xlsx`, mime: MIME_XLSX, tamanho: r.buffer.length, caminho, ...quem });
    } catch (e) { await apagarArquivo(caminho); throw e; }
    if (caminhoAntigo) await apagarArquivo(caminhoAntigo).catch(() => {});
    res.json({ arquivo, resumo });
}));

router.get('/api/app/analises/:id/planilha', rota(async (req, res) => {
    if (!repo) return semRepo(res);
    const analise = UUID.test(pid(req)) ? await repo.obterAnalise(pid(req)) : null;
    if (!analise) return res.status(404).json({ error: 'Análise não encontrada.' });
    const cliente = await repo.obterCliente(analise.cliente_id);
    const { docs, apuracao } = await montarApuracao(analise.id);
    if (!docs.length) return res.status(400).json({ error: 'Esta análise ainda não tem documentos.' });
    const r = await gerarPlanilhaConsultoria(apuracao.lancamentos, apuracao.resumo.parcelamentos, {
        projetarParcelas: req.query.projetar !== '0', cliente: cliente?.nome,
        juntar: req.query.juntar === '1',
        naoJuntar: String(req.query.separar || '').split('|').map(x => x.trim()).filter(Boolean)
    });
    const nome = `Consultoria - ${(cliente?.nome || 'cliente').replace(/[^\p{L}\p{N}\- ]/gu, '').trim()} - ${new Date().toISOString().slice(0, 10)}.xlsx`;
    const nomeAscii = nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7e]/g, '_');
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${nomeAscii}"; filename*=UTF-8''${encodeURIComponent(nome)}`);
    res.setHeader('X-Mirror-Resumo', encodeURIComponent(JSON.stringify({
        meses: r.meses, mesesProjetados: r.mesesProjetados, linhas: r.linhas, aClassificar: r.aClassificar, aClassificarCartao: r.aClassificarCartao, abasCriadas: r.abasCriadas, linhasExtras: r.linhasExtras, juntados: r.juntados.length, agrupados: r.agrupados, avisos: r.avisos
    })));
    res.setHeader('Access-Control-Expose-Headers', 'X-Mirror-Resumo, Content-Disposition');
    res.send(r.buffer);
}));

export default router;
