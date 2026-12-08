// ══════════════════════════════════════════════════════════════════════════
// PDF COM SENHA — abre de verdade (RC4, AES-128 e AES-256) usando o MuPDF.
//
// Antes, o pdf-lib carregava o PDF protegido "ignorando a criptografia" e o
// arquivo seguia ainda cifrado para a leitura: a tela nunca pedia a senha e a
// leitura falhava (ou lia lixo). Agora:
//   1. se o PDF não tem proteção, nada muda (o arquivo segue igual);
//   2. se só tem restrição de impressão/cópia (sem senha para abrir), tira a restrição;
//   3. se tem senha para abrir, tenta as senhas candidatas (a digitada e as
//      automáticas: CPF, nascimento, senhas que já abriram PDFs desse cliente).
//      A que abrir é devolvida para poder ser lembrada.
// O resultado é um PDF sem senha: é ele que vai para a leitura e que fica guardado.
// ══════════════════════════════════════════════════════════════════════════
import crypto from 'crypto';
import { PdfPasswordError } from './pdf';

// O mupdf é um módulo ESM com await no topo: num build CommonJS o import()
// precisa ficar "de verdade" (o TypeScript trocaria por require()).
const importarEsm = new Function('m', 'return import(m)') as (m: string) => Promise<any>;
let mupdfP: Promise<any> | null = null;
const mupdf = () => (mupdfP ??= importarEsm('mupdf'));

/** Olhada rápida nos bytes: o PDF declara criptografia? (evita carregar o MuPDF à toa) */
export function pareceCriptografado(buf: Buffer): boolean {
    return buf.includes('/Encrypt');
}

export interface PdfAberto { buffer: Buffer; protegido: boolean; senhaUsada: string | null; comoAbriu: 'sem-protecao' | 'so-restricao' | 'senha-digitada' | 'senha-automatica' }

/**
 * Devolve o PDF sem proteção.
 * @param senhaDigitada senha que a pessoa digitou (se errada → PDF_PASSWORD_INCORRECT)
 * @param automaticas senhas tentadas sozinhas antes de pedir (CPF, nascimento, lembradas)
 */
export async function desprotegerPdf(buf: Buffer, senhaDigitada?: string, automaticas: string[] = []): Promise<PdfAberto> {
    if (!pareceCriptografado(buf)) return { buffer: buf, protegido: false, senhaUsada: null, comoAbriu: 'sem-protecao' };
    const m = await mupdf();
    let doc: any;
    try { doc = m.Document.openDocument(buf, 'application/pdf'); }
    catch { return { buffer: buf, protegido: false, senhaUsada: null, comoAbriu: 'sem-protecao' }; }   // não abriu no MuPDF: segue o caminho antigo
    try {
        const pdf = doc.asPDF();
        if (!pdf || pdf.getTrailer().get('Encrypt').isNull()) return { buffer: buf, protegido: false, senhaUsada: null, comoAbriu: 'sem-protecao' };
        let senhaUsada: string | null = null, comoAbriu: PdfAberto['comoAbriu'] = 'so-restricao';
        if (doc.needsPassword()) {
            const tentar = (s: string) => { try { return doc.authenticatePassword(s) > 0; } catch { return false; } };
            if (senhaDigitada && tentar(senhaDigitada)) { senhaUsada = senhaDigitada; comoAbriu = 'senha-digitada'; }
            else if (senhaDigitada) throw new PdfPasswordError('PDF_PASSWORD_INCORRECT', 'Senha incorreta para este PDF.');
            else {
                for (const s of Array.from(new Set(automaticas.filter(Boolean)))) if (tentar(s)) { senhaUsada = s; comoAbriu = 'senha-automatica'; break; }
                if (!senhaUsada) throw new PdfPasswordError('PDF_PASSWORD_REQUIRED', 'Este PDF está protegido por senha. Informe a senha para continuar.');
            }
        }
        const saida = Buffer.from(pdf.saveToBuffer('encrypt=none,garbage=compact').asUint8Array());
        return { buffer: saida, protegido: true, senhaUsada, comoAbriu };
    } finally {
        try { doc.destroy?.(); } catch { /* nada */ }
    }
}

/**
 * Senhas que os bancos costumam usar no PDF: partes do CPF e a data de nascimento.
 * A ordem importa pouco (cada tentativa leva milissegundos).
 */
export function senhasDoCliente(cpf?: string | null, nascimento?: string | null): string[] {
    const s: string[] = [];
    const d = String(cpf || '').replace(/\D/g, '');
    if (d.length === 11) {
        s.push(d);
        for (const n of [5, 6, 4, 3, 7, 8, 9]) s.push(d.slice(0, n));
        s.push(d.slice(0, 9));                        // sem os dígitos verificadores
        for (const n of [4, 5, 6]) s.push(d.slice(-n));
        s.push(`${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`);
    }
    const n = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(nascimento || ''));
    if (n) {
        const [, a, m, dd] = n;
        s.push(`${dd}${m}${a}`, `${dd}${m}${a.slice(2)}`, `${a}${m}${dd}`, `${dd}${m}`, `${dd}/${m}/${a}`);
    }
    return Array.from(new Set(s));
}

// ─── Senhas lembradas por cliente ─────────────────────────────────────────
// Quando a consultora digita a senha de um PDF, ela fica guardada CIFRADA na
// ficha do cliente (AES-256-GCM, chave só no servidor) e é tentada sozinha no
// próximo documento. A tela nunca recebe a senha em texto.

function chaveSenhas(): Buffer | null {
    const base = process.env.MIRROR_CHAVE_SENHAS || process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.MIRROR_ACCESS_KEY;
    return base ? crypto.createHash('sha256').update('mirror-senhas-pdf:' + base).digest() : null;
}
export function cifrarSenha(senha: string): string | null {
    const k = chaveSenhas(); if (!k || !senha) return null;
    const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', k, iv);
    const dados = Buffer.concat([c.update(senha, 'utf8'), c.final()]);
    return 'v1:' + Buffer.concat([iv, c.getAuthTag(), dados]).toString('base64');
}
export function decifrarSenha(cifrada: string): string | null {
    const k = chaveSenhas(); if (!k || !/^v1:/.test(cifrada || '')) return null;
    try {
        const b = Buffer.from(cifrada.slice(3), 'base64');
        const d = crypto.createDecipheriv('aes-256-gcm', k, b.subarray(0, 12));
        d.setAuthTag(b.subarray(12, 28));
        return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
    } catch { return null; }
}
