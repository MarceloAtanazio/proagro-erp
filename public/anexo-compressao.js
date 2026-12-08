/* Compressão de imagens no envio de anexos (economiza espaço no banco).
 *
 * api() chama window.comprimirAnexoBody(path, body) antes de enviar qualquer
 * POST /api/attachments/:tipo/:id. Se for foto (JPEG/PNG/WebP), reduz para no
 * máximo 1600 px no lado maior e regrava em JPEG (qualidade 0,72). Só usa o
 * resultado se ficar menor que o original; qualquer falha envia o original.
 * PDFs e demais arquivos não são alterados aqui. */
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

  window.comprimirAnexoBody = async function (path, body) {
    try {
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
