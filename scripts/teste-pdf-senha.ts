// PDF com senha: abre de verdade (RC4/AES), tenta CPF/nascimento/senhas lembradas e pede a senha só se nada abrir.
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { desprotegerPdf, senhasDoCliente, cifrarSenha, decifrarSenha, pareceCriptografado } from '../src/core/pdf-senha';
import { splitPdfIntoChunks } from '../src/core/pdf';

const importarEsm = new Function('m', 'return import(m)') as (m: string) => Promise<any>;
const falhas: string[] = [];
const ok = (c: boolean, t: string) => { if (!c) falhas.push(t); else console.log('✅ ' + t); };
const erro = async (p: Promise<any>) => { try { await p; return 'sem erro'; } catch (e: any) { return e.code || e.message; } };

(async () => {
    const d = await PDFDocument.create(); const f = await d.embedFont(StandardFonts.Helvetica);
    d.addPage().drawText('EXTRATO 01/11/2026 PIX RECEBIDO 1.234,56', { x: 50, y: 700, font: f });
    const base = Buffer.from(await d.save());
    const m = await importarEsm('mupdf');
    const proteger = (opc: string) => { const doc = m.Document.openDocument(base, 'application/pdf'); return Buffer.from(doc.asPDF().saveToBuffer(opc).asUint8Array()); };
    const aes256 = proteger('encrypt=aes-256,user-password=12345,owner-password=dono');
    const rc4 = proteger('encrypt=rc4-128,user-password=01011980,owner-password=dono');
    const soDono = proteger('encrypt=aes-128,owner-password=dono');
    const outra = proteger('encrypt=aes-128,user-password=xyz789,owner-password=dono');

    ok(!pareceCriptografado(base) && (await desprotegerPdf(base)).buffer === base, 'PDF sem senha segue igual, sem passar pelo MuPDF');
    const auto = senhasDoCliente('123.456.789-01', '1980-01-01');
    ok(auto.includes('12345') && auto.includes('123456') && auto.includes('12345678901') && auto.includes('01011980'), 'senhas automáticas: partes do CPF e nascimento');
    const a = await desprotegerPdf(aes256, undefined, auto);
    ok(a.comoAbriu === 'senha-automatica' && a.senhaUsada === '12345' && !pareceCriptografado(a.buffer), 'AES-256 com os 5 primeiros dígitos do CPF abre sozinho e sai sem senha');
    ok((await desprotegerPdf(rc4, undefined, auto)).senhaUsada === '01011980', 'RC4 com a data de nascimento abre sozinho');
    ok((await desprotegerPdf(soDono)).comoAbriu === 'so-restricao', 'só restrição de cópia/impressão: abre sem pedir senha');
    ok(await erro(desprotegerPdf(outra, undefined, auto)) === 'PDF_PASSWORD_REQUIRED', 'senha que não é CPF/nascimento: pede a senha');
    ok(await erro(desprotegerPdf(outra, 'errada', auto)) === 'PDF_PASSWORD_INCORRECT', 'senha digitada errada: avisa que está incorreta');
    ok((await desprotegerPdf(outra, 'xyz789')).comoAbriu === 'senha-digitada', 'senha digitada certa abre');
    const lido = await splitPdfIntoChunks(outra, 'xyz789');
    ok(!!lido && lido.chunks.length === 1 && !Buffer.from(lido.chunks[0], 'base64').includes('/Encrypt'), 'o que vai para a leitura é o PDF sem senha (antes ia cifrado)');
    ok(await erro(splitPdfIntoChunks(outra)) === 'PDF_PASSWORD_REQUIRED', 'sem senha, a leitura pede a senha (antes seguia e falhava)');
    process.env.MIRROR_CHAVE_SENHAS = 'chave-de-teste';
    const c = cifrarSenha('xyz789')!;
    ok(/^v1:/.test(c) && !c.includes('xyz789') && decifrarSenha(c) === 'xyz789', 'senha lembrada fica cifrada e volta igual');
    process.env.MIRROR_CHAVE_SENHAS = 'outra-chave';
    ok(decifrarSenha(c) === null, 'com outra chave não decifra');
    if (falhas.length) { console.error('❌ PDF com senha:\n - ' + falhas.join('\n - ')); process.exit(1); }
    console.log('✅ PDF com senha: tudo certo.');
})();
