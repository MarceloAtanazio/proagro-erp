/* Compressão de imagens no envio de anexos (economiza espaço no banco).
 *
 * api() chama window.comprimirAnexoBody(path, body) antes de enviar qualquer
 * POST /api/attachments/:tipo/:id. Se for foto (JPEG/PNG/WebP), reduz para no
 * máximo 1600 px no lado maior e regrava em JPEG (qualidade 0,72). Só usa o
 * resultado se ficar menor que o original; qualquer falha envia o original.
 * PDFs ≥ 300 KB: cada página é rasterizada (1600 px, JPEG 0,65) e remontada;
 * só substitui se o resultado ficar ≤ 55% do original (PDF de texto/vetor quase
 * nunca passa nessa regra e segue intacto). Não mexe em PDF com assinatura
 * digital (/ByteRange), com mais de 40 páginas, ou em caso de erro.
 * window.desenharPaginaPdf(página, contexto, viewport) desenha as páginas aqui,
 * na importação do Flash e na leitura de comprovantes escaneados. */
(function () {
  const MAX_LADO = 1600, QUALIDADE = 0.72, MIN_BYTES = 150 * 1024;
  const IMG = ['image/jpeg', 'image/png', 'image/webp'];

  function carregar(blob) {
    return new Promise((ok, err) => {
      const url = URL.createObjectURL(blob), im = new Image();
      im.onload = () => { URL.revokeObjectURL(url); ok(im); };
      im.onerror = () => { URL.revokeObjectURL(url); err(new Error('imagem ilegível')); };
      im.src = url;
    });
  }
  const paraBlob = (b64, mime) => {
    const bin = atob(b64), u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return new Blob([u], { type: mime });
  };
  const paraB64 = blob => new Promise((ok, err) => {
    const fr = new FileReader();
    fr.onload = () => ok(String(fr.result).split(',')[1] || '');
    fr.onerror = () => err(new Error('leitura falhou'));
    fr.readAsDataURL(blob);
  });

  const PDF_MIN = 300 * 1024, PDF_MAX_PAG = 40, PDF_PX = 1600, PDF_Q = 0.65;
  const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js', PDFJS_W = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js';
  const carregados = {};
  const script = url => carregados[url] || (carregados[url] = new Promise((ok, err) => { const e = document.createElement('script'); e.src = url; e.onload = ok; e.onerror = () => err(new Error('leitor de PDF indisponível')); document.head.appendChild(e); }));
  async function pdfjs() {
    await script(PDFJS);
    if (!window.pdfjsWorker) await script(PDFJS_W);
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_W;
    return window.pdfjsLib;
  }
  // Devolve a vez ao navegador sem depender da tela nem de setTimeout, que ficam parados ou lentos com a aba em segundo plano.
  const canal = new MessageChannel(), espera = [];
  canal.port1.onmessage = () => espera.shift()();
  const ceder = () => new Promise(ok => { espera.push(ok); canal.port2.postMessage(0); });
  // O modo normal do pdf.js só avança quando a tela é pintada, e o navegador para de pintar a aba em segundo plano. O modo de impressão não espera a tela; o onContinue
  // devolve a vez a cada fatia, para o ERP não travar. Os dois só diferem nas anotações (carimbo, campo, comentário): se a página tem alguma visível que não se imprime
  // (bandeiras 0) ou que só sai no papel (36), vale o modo normal, para o arquivo guardado ficar igual ao que se vê. 39 = invisível 1 + oculta 2 + imprimível 4 + sem exibição 32.
  window.desenharPaginaPdf = async function (pg, canvasContext, viewport) {
    const difere = await pg.getAnnotations({ intent: 'any' }).then(l => l.some(a => [0, 36].includes(a.annotationFlags & 39) && (a.hasAppearance || !['Link', 'Popup'].includes(a.subtype))), () => true);
    const tarefa = pg.render({ canvasContext, viewport, intent: difere ? 'display' : 'print' });
    tarefa.onContinue = continuar => ceder().then(continuar);
    await tarefa.promise;
  };
  async function comprimirPdf(body) {
    const bin = atob(body.data);
    if (bin.length < PDF_MIN || bin.includes('/ByteRange')) return body;
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    if (!window.jspdf || !window.jspdf.jsPDF) return body;
    const lib = await pdfjs();
    const pdf = await lib.getDocument({ data: bytes }).promise;
    if (pdf.numPages > PDF_MAX_PAG) return body;
    const { jsPDF } = window.jspdf; let doc = null;
    for (let n = 1; n <= pdf.numPages; n++) {
      const pg = await pdf.getPage(n), v1 = pg.getViewport({ scale: 1 });
      const f = Math.min(2, PDF_PX / Math.max(v1.width, v1.height)), vp = pg.getViewport({ scale: f });
      const cv = document.createElement('canvas'); cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
      const cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height);
      await window.desenharPaginaPdf(pg, cx, vp);
      const img = cv.toDataURL('image/jpeg', PDF_Q), w = v1.width, h = v1.height;
      if (!doc) doc = new jsPDF({ unit: 'pt', format: [w, h], orientation: w > h ? 'l' : 'p', compress: true }); else doc.addPage([w, h], w > h ? 'l' : 'p');
      doc.addImage(img, 'JPEG', 0, 0, w, h, undefined, 'FAST');
    }
    if (!doc) return body;
    const out = doc.output('blob');
    if (out.size > bin.length * 0.55) return body;
    return { ...body, mime_type: 'application/pdf', data: await paraB64(out) };
  }

  window.comprimirAnexoBody = async function (path, body) {
    try {
      if (body && body.data && String(body.mime_type || '').toLowerCase() === 'application/pdf'
          && /^\/api\/attachments\/[a-z_]+\/[^/]+$/i.test(path.split('?')[0])) return await comprimirPdf(body);
      if (!body || !body.data || !IMG.includes(String(body.mime_type || '').toLowerCase())) return body;
      if (!/^\/api\/attachments\/[a-z_]+\/[^/]+$/i.test(path.split('?')[0])) return body;
      const original = paraBlob(body.data, body.mime_type);
      if (original.size < MIN_BYTES) return body;
      const im = await carregar(original);
      const k = Math.min(1, MAX_LADO / Math.max(im.naturalWidth, im.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(im.naturalWidth * k));
      c.height = Math.max(1, Math.round(im.naturalHeight * k));
      const g = c.getContext('2d');
      g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
      g.drawImage(im, 0, 0, c.width, c.height);
      const out = await new Promise(ok => c.toBlob(ok, 'image/jpeg', QUALIDADE));
      if (!out || out.size >= original.size * 0.9) return body;
      return {
        ...body,
        mime_type: 'image/jpeg',
        file_name: String(body.file_name || 'foto').replace(/\.(png|webp|jpe?g)$/i, '') + '.jpg',
        data: await paraB64(out)
      };
    } catch (e) { return body; }
  };
})();
