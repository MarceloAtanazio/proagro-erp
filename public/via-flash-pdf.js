/* Viáticos > comprovação: "Importar prestação (PDF do Flash)".
   O PDF "Prestação de conta dos gastos com cartão corporativo" traz, numa só peça: o resumo, UMA página por despesa (ID EXP-xxxx, data, estabelecimento,
   valor, categoria, status, comentário) e, logo depois de cada despesa, as páginas dos comprovantes dela. O sistema lê tudo no próprio navegador, confere as somas
   com o resumo da 1ª página, mostra uma tela de conferência e só então grava: cada despesa com o ID e o status do Flash (Finalizada = aprovada) e o próprio PDF,
   comprimido, uma vez por viagem. Nada sai do computador para serviços externos (pdf.js carrega do jsDelivr, como na leitura de comprovantes da pasta).
   As funções flashPdf* (leitura do texto) são puras e testadas em Node: scripts/2026-12-08_verifica_flash_pdf.js. */
(function () {
  'use strict';
  const dentro = (typeof window !== 'undefined');
  const SEM = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const num = s => Number(String(s).replace(/\./g, '').replace(',', '.'));
  const r2 = v => Math.round(v * 100) / 100;
  const STATUS = { finalizada: 'Finalizada', aberta: 'Aberta', reprovada: 'Reprovada', cancelada: 'Cancelada' };
  const CAT_FLASH = { outros: 'outro', outro: 'outro', combustivel: 'combustivel', pedagio: 'pedagio', hospedagem: 'hospedagem', alimentacao: 'alimentacao', refeicao: 'alimentacao',
    estacionamento: 'estacionamento', taxi: 'taxi_uber', uber: 'taxi_uber', apps: 'taxi_uber', aereas: 'passagem_aviao', veiculo: 'aluguel_carro' };

  /* Recebe as páginas já em linhas de texto (pdf.js agrupa por posição; no teste vem do pdftotext -layout).
     Devolve { cabecalho, despesas:[{id,data,estabelecimento,valor,categoriaFlash,categoria,status,comentario,paginas:[nº das páginas: a da despesa + as de comprovante que a seguem]}], avisos, validacao }. */
  function flashPdfLer(paginas) {
    const avisos = [];
    const cab = { colaborador: '', cpf: '', periodo: null, geradoEm: '' };
    const pg1 = (paginas[0] || []).join('\n');
    // o nome fica na mesma linha do CPF (pdftotext) ou na linha de cima (pdf.js agrupa por posição)
    const l1 = paginas[0] || [], iCpf = l1.findIndex(l => /\bCPF\s+[\d.\-]+/.test(l));
    if (iCpf >= 0) {
      const mC = l1[iCpf].match(/^(.*?)\s*\bCPF\s+([\d.\-]+)/);
      cab.cpf = mC[2]; cab.colaborador = (mC[1].trim() || (l1[iCpf - 1] || '').trim());
    }
    const mPer = pg1.match(/(\d{2}\/\d{2}\/\d{4})\s+a\s+(\d{2}\/\d{2}\/\d{4})/);
    if (mPer) cab.periodo = [mPer[1], mPer[2]];
    const despesas = [];
    let atual = null;
    // uma página pode trazer mais de uma despesa: cada "ID da despesa" abre um bloco
    const unidades = [];
    paginas.forEach((l, idx) => {
      const ix = []; l.forEach((x, i) => { if (/ID da despesa/i.test(x)) ix.push(i); });
      if (ix.length < 2) unidades.push({ linhas: l, idx });
      else ix.forEach((a, k) => unidades.push({ linhas: l.slice(a, k + 1 < ix.length ? ix[k + 1] : undefined), idx }));
    });
    unidades.forEach(({ linhas, idx }) => {
      const txt = linhas.join('\n');
      let mId = txt.match(/^\s*(EXP-\d+)\s+(\d{2})\/(\d{2})\/(\d{4})\s*(.*?)\s*R\$\s*([\d.]+,\d{2})/m);
      // plano B: ID, data e valor em linhas/colunas separadas (estabelecimento longo, quebra de linha, texto depois do valor…)
      if (!mId && /ID da despesa/i.test(txt)) {
        const iE = txt.search(/\bEXP-\d+/), resto = iE >= 0 ? txt.slice(iE) : '';
        const mi = resto.match(/\b(EXP-\d+)/), md = resto.match(/(\d{2})\/(\d{2})\/(\d{4})/), mv = resto.match(/R\$\s*([\d.]+,\d{2})/);
        if (mi && md && mv) mId = [null, mi[1], md[1], md[2], md[3], '', mv[1]];
      }
      if (/ID da despesa/i.test(txt) && !mId) avisos.push('Página ' + (idx + 1) + ': parece ser de uma despesa, mas não consegui ler o ID/data/valor — ela ficou de fora.');
      if (/ID da despesa/i.test(txt) && mId) {
        const iId = linhas.findIndex(l => l.includes(mId[1]));
        // estabelecimento: pode quebrar em 2 linhas (a de baixo é só o texto da coluna do meio)
        // (no pdf.js a 1ª parte vem na linha de cima do ID, abaixo do rótulo "Estabelecimento")
        let estab = mId[5].trim();
        const ant = (linhas[iId - 1] || '').trim(), prox = linhas[iId + 1] || '';
        if (!estab && ant && !/ID da despesa|^Estabelecimento$/i.test(ant)) estab = ant;
        if (prox && !/^\s*Categoria\b/i.test(prox) && !/R\$/.test(prox)) estab += ' ' + prox.trim();
        // categoria: 1ª célula da linha logo abaixo do cabeçalho "Categoria"
        let catFlash = '';
        const iCat = linhas.findIndex(l => /^\s*Categoria\b/i.test(l));
        if (iCat >= 0) {
          const alvo = linhas[iCat + 1] || '';
          const conhecida = Object.keys(CAT_FLASH).find(k => SEM(alvo).startsWith(k));
          catFlash = conhecida ? alvo.trim().split(/\s{2,}|\s--/)[0].trim() : (alvo.trim().split(/\s{2,}|\s--/)[0] || '').trim();
        }
        const mSt = txt.match(/\b(Finalizada|Aberta|Reprovada|Cancelada)\b/i);
        const iCom = linhas.findIndex(l => /^\s*Coment[aá]rio/i.test(l));
        let coment = '';
        if (iCom >= 0) {
          const fim = linhas.findIndex((l, i) => i > iCom && /Comprovantes da despesa/i.test(l));
          coment = linhas.slice(iCom + 1, fim < 0 ? undefined : fim).map(l => l.trim()).filter(Boolean).join(' ');
          if (/^-+$/.test(coment)) coment = '';
        }
        atual = {
          id: mId[1], data: `${mId[4]}-${mId[3]}-${mId[2]}`, estabelecimento: estab.replace(/\s+/g, ' '), valor: num(mId[6]),
          categoriaFlash: catFlash, categoria: CAT_FLASH[SEM(catFlash)] || '', status: mSt ? STATUS[mSt[1].toLowerCase()] : '', comentario: coment, paginas: [idx + 1], pagina: idx + 1
        };
        if (!atual.status) avisos.push(`${atual.id}: status não identificado.`);
        despesas.push(atual);
      } else if (idx > 0 && atual) {
        atual.paginas.push(idx + 1); // página extra de comprovante (a própria página da despesa já traz o comprovante embutido e vai junto)
      }
    });
    // ---- conferência com o resumo da 1ª página ----
    const valoresPg1 = [...pg1.matchAll(/R\$\s*([\d.]+,\d{2})/g)].map(m => num(m[1]));
    const soma = st => r2(despesas.filter(d => d.status === st).reduce((t, d) => t + d.valor, 0));
    const grupos = Object.values(STATUS).map(st => ({ status: st, qtd: despesas.filter(d => d.status === st).length, total: soma(st) }));
    const falhas = [];
    grupos.forEach(g => { if (g.total > 0 && !valoresPg1.some(v => Math.abs(v - g.total) < 0.005)) falhas.push(`A soma das ${g.qtd} despesa(s) ${g.status.toLowerCase()}(s) (${g.total.toFixed(2).replace('.', ',')}) não aparece no resumo do PDF.`); });
    const ids = despesas.map(d => d.id);
    if (new Set(ids).size !== ids.length) falhas.push('Há despesas com o mesmo ID no PDF.');
    despesas.forEach(d => { if (!d.categoria) avisos.push(`${d.id}: categoria "${d.categoriaFlash || '—'}" não reconhecida — escolha na conferência.`); });
    return { cabecalho: cab, despesas, avisos, validacao: { grupos, falhas, ok: !falhas.length && despesas.length > 0 } };
  }

  // Agrupa os itens de texto de uma página em linhas (mesmo y), com 2 espaços entre colunas distantes. Pura: testada em Node com o pdf.js de verdade.
  function linhasDaPagina(content) {
    const it = content.items.filter(i => i.str && i.str.trim()).map(i => ({ s: i.str, x: i.transform[4], y: i.transform[5], w: i.width || 0 }));
    it.sort((a, b) => b.y - a.y);
    const grupos = [];
    it.forEach(i => { const g = grupos[grupos.length - 1]; if (g && Math.abs(g.y - i.y) <= 3) g.itens.push(i); else grupos.push({ y: i.y, itens: [i] }); });
    return grupos.map(g => {
      g.itens.sort((a, b) => a.x - b.x);
      let fim = 0, txt = '';
      g.itens.forEach((i, k) => { const gap = i.x - fim; txt += (k ? (gap > 12 ? '  ' : (gap > 1 ? ' ' : '')) : '') + i.s; fim = i.x + i.w; });
      return txt;
    });
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = { flashPdfLer, linhasDaPagina };
  if (!dentro) return;

  // ---------------- leitura no navegador ----------------
  const carregados = {};
  const script = url => carregados[url] || (carregados[url] = new Promise((ok, err) => { const s = document.createElement('script'); s.src = url; s.onload = ok; s.onerror = () => err(new Error('Não foi possível carregar o leitor de PDF (sem internet?).')); document.head.appendChild(s); }));
  const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js', PDFJS_W = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js';
  async function pdfjs() {
    await script(PDFJS);
    if (!window.pdfjsWorker) await script(PDFJS_W);
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_W;
    return window.pdfjsLib;
  }
  async function lerArquivo(file, aoProgresso) {
    const lib = await pdfjs();
    const pdf = await lib.getDocument({ data: await file.arrayBuffer() }).promise;
    const paginas = [];
    for (let p = 1; p <= pdf.numPages; p++) { aoProgresso && aoProgresso(`Lendo o PDF… página ${p} de ${pdf.numPages}`); paginas.push(linhasDaPagina(await (await pdf.getPage(p)).getTextContent())); }
    return { pdf, resultado: flashPdfLer(paginas) };
  }
  // Renderiza as páginas de comprovante de uma despesa e junta num único PDF comprimido (JPEG ~1400 px, qualidade 0,6).
  async function pdfDosComprovantes(pdf, numeros, maxPx, qualidade) {
    const { jsPDF } = window.jspdf; let doc = null;
    for (const n of numeros) {
      const pg = await pdf.getPage(n), v1 = pg.getViewport({ scale: 1 });
      const f = Math.min(2, (maxPx || 1400) / Math.max(v1.width, v1.height)), vp = pg.getViewport({ scale: f });
      const cv = document.createElement('canvas'); cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
      const cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height);
      await pg.render({ canvasContext: cx, viewport: vp }).promise;
      const img = cv.toDataURL('image/jpeg', qualidade || 0.6), w = v1.width * 0.75, h = v1.height * 0.75; // pt
      if (!doc) doc = new jsPDF({ unit: 'pt', format: [w, h], orientation: w > h ? 'l' : 'p', compress: true }); else doc.addPage([w, h], w > h ? 'l' : 'p');
      doc.addImage(img, 'JPEG', 0, 0, w, h, undefined, 'FAST');
    }
    return doc ? doc.output('blob') : null;
  }
  const b64 = blob => new Promise((ok, err) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result).split(',')[1] || ''); fr.onerror = () => err(new Error('leitura do arquivo falhou')); fr.readAsDataURL(blob); });
  const E = s => (typeof esc === 'function' ? esc(s) : String(s == null ? '' : s));
  const MONEY = v => brl(v);
  const KB = n => (n / 1024 < 1024 ? Math.round(n / 1024) + ' KB' : (n / 1048576).toFixed(1).replace('.', ',') + ' MB');

  // ---------------- tela ----------------
  // soGuardar: comprovação já encerrada e sem o PDF. O arquivo é lido e conferido do mesmo jeito, mas nenhuma despesa é lançada nem alterada.
  function viaFlashPdfModal(s, { soGuardar = false } = {}) {
    openModal(`${soGuardar ? 'Guardar o PDF do Flash' : 'Importar prestação (PDF do Flash)'} — ${s.colaborador_name}`, `
      <div class="field"><label>PDF "Prestação de conta" do Flash</label><input type="file" id="fp-file" accept="application/pdf,.pdf"></div>
      <div id="fp-box"><div style="font-size:13px; color:var(--muted)">${soGuardar
        ? 'Escolha o PDF que foi importado nesta viagem. O sistema confere o colaborador, a OT e as despesas e guarda o arquivo para consulta. Nenhuma despesa é lançada ou alterada.'
        : 'Escolha o PDF exportado do Flash. O sistema lê tudo aqui no navegador, confere as somas e mostra o que vai ser lançado antes de gravar. Despesas <strong>Finalizadas</strong> entram como aprovadas.'}</div></div>`,
      [{ label: 'Voltar', onClick: () => viewSolicitacao(s.id) }], { xwide: !soGuardar });
    let lido = null, pdf = null, linhas = [], arq = null, lote = null, guardado = null;   // guardado: este PDF já está na viagem? null = não deu para conferir

    const nomeAnexo = () => (arq.name || 'prestacao-flash.pdf').replace(/[^\w .()\-À-ÿ]/g, '_');
    // Reconhece o mesmo arquivo pela impressão digital, ainda que renomeado. PDF anexado à mão não tem; nesse caso vale o nome.
    const conferirGuardado = async () => (await api(`/api/attachments/viatico_prestacao/${s.id}`)).some(a => a.doc_tipo ? a.doc_tipo === lote : a.file_name === nomeAnexo());
    const aLancar = () => linhas.filter(l => l.incluir && l.status !== 'Cancelada' && l.status !== 'Aberta');
    // Nada a lançar, despesas já na viagem e arquivo fora dela: a importação serve só para guardar o PDF.
    const soFaltaPdf = () => guardado === false && !aLancar().length && linhas.some(l => l.jaImportada);
    const rotulo = () => (soGuardar || soFaltaPdf()) ? 'Guardar o PDF na viagem' : 'Confirmar importação';

    // O PDF importado fica guardado na viagem, em vez de um comprovante por despesa: economiza espaço e dá a visão completa. Devolve o tamanho, ou 0 se ele já estava lá.
    async function guardarPdf() {
      if (await conferirGuardado()) return 0;
      $('#fp-prog').textContent = 'Comprimindo o PDF para guardar…';
      const LIMITE = 3 * 1024 * 1024, todas = Array.from({ length: pdf.numPages }, (_, k) => k + 1);
      let blob = null;
      for (const [max, q] of [[1400, 0.6], [1100, 0.5], [900, 0.4]]) { blob = await pdfDosComprovantes(pdf, todas, max, q); if (blob && blob.size <= LIMITE) break; blob = null; }
      if (arq.size <= (blob ? blob.size : LIMITE)) blob = arq;   // o original, quando já é o menor ou é o único que cabe
      if (!blob) throw new Error('ficou acima de 3 MB mesmo comprimido');
      await api(`/api/attachments/viatico_prestacao/${s.id}`, { method: 'POST', body: { file_name: nomeAnexo(), mime_type: 'application/pdf', kind: 'comprovante', doc_tipo: lote, data: await b64(blob) } });
      return blob.size;
    }

    // Comprovação encerrada: só o resultado da conferência e o botão de guardar.
    const desenharSoGuardar = () => {
      const finais = linhas.filter(l => l.status === 'Finalizada'), fora = finais.filter(l => !l.jaImportada && !l.existenteId), aqui = finais.filter(l => !fora.includes(l));
      const semBotao = guardado || !aqui.length;
      $('#fp-box').innerHTML = guardado ? '<div class="alert-item ok" style="margin:12px 0">✅ Este PDF já está guardado nesta viagem.</div>'
        : !aqui.length ? '<div class="alert-item red" style="margin:12px 0">🚫 Nenhuma despesa deste PDF está nesta viagem. Confira se é o arquivo certo.</div>'
        : `<div class="alert-item ok" style="margin:12px 0">✅ ${aqui.length} de ${finais.length} despesa(s) finalizada(s) deste PDF estão nesta viagem (${MONEY(aqui.reduce((t, l) => t + l.valor, 0))}).</div>
          ${fora.length ? `<div class="alert-item warn" style="margin:8px 0">⚠️ Fora desta viagem: ${fora.map(l => `${E(l.id)} (${MONEY(l.valor)})`).join(', ')}. O PDF pode ser guardado assim mesmo; para lançar o que falta, reabra a comprovação.</div>` : ''}`;
      if (semBotao) return;
      $('#fp-box').insertAdjacentHTML('beforeend', `<button class="btn primary" id="fp-confirm" type="button" style="margin-top:14px">${rotulo()}</button>
        <div id="fp-prog" style="margin-top:8px; font-size:13px; color:var(--muted)"></div>`);
      $('#fp-confirm').onclick = gravar;
    };

    const desenhar = () => {
      const box = $('#fp-box'), r = lido, av = [];
      const nomeArq = SEM(r.cabecalho.colaborador), nomeCol = SEM(s.colaborador_name);
      if (r.cabecalho.colaborador && nomeArq !== nomeCol && !nomeCol.includes(nomeArq.split(' ')[0])) av.push(`O nome no PDF ("${E(r.cabecalho.colaborador)}") não parece bater com o colaborador desta solicitação ("${E(s.colaborador_name)}").`);
      const falhas = r.validacao.falhas.map(f => E(f));
      const grupos = r.validacao.grupos.filter(g => g.qtd).map(g => `${g.qtd} ${g.status.toLowerCase()}${g.qtd > 1 ? 's' : ''} (${MONEY(g.total)})`).join(' · ');
      const mostraAv = [...av, ...r.avisos.map(E)];
      box.innerHTML = `
        ${falhas.length ? `<div class="alert-item late" style="margin:12px 0">🚫 ${falhas.join('<br>🚫 ')}<br>Não grave antes de entender a diferença — confira se é o PDF completo.</div>` : `<div class="alert-item ok" style="margin:12px 0">✅ Somas conferem com o resumo do PDF: ${grupos}.</div>`}
        ${mostraAv.length ? `<div class="alert-item warn" style="margin:8px 0">⚠️ ${mostraAv.join('<br>⚠️ ')}</div>` : ''}
        ${soFaltaPdf() ? '<div class="alert-item info" style="margin:8px 0">📄 As despesas deste PDF já estão nesta viagem. Falta só guardar o arquivo.</div>' : ''}
        <div class="table-wrap"><table class="tbl-flash tbl-fpdf">
          <colgroup><col class="c-id"><col class="c-dt"><col><col class="c-vl"><col class="c-ct"><col class="c-st"><col class="c-cp"><col class="c-im"></colgroup>
          <thead><tr><th>ID Flash</th><th>Data</th><th>Estabelecimento</th><th class="num">Valor</th><th>Categoria</th><th>Status Flash</th><th class="num">Pág. no PDF</th><th class="c-inc">Importar</th></tr></thead>
          <tbody>${linhas.map((l, i) => `<tr>
            <td>${E(l.id)}</td><td>${brDate(l.data)}</td>
            <td>${E(l.estabelecimento)}${l.comentario ? `<small class="fl-aviso" style="color:var(--muted)">${E(l.comentario)}</small>` : ''}${l.situacao ? `<small class="fl-aviso">${E(l.situacao)}</small>` : ''}</td>
            <td class="num">${MONEY(l.valor)}</td>
            <td><select class="fl-cat fp-cat" data-i="${i}"${l.categoria ? '' : ' data-pendente'}><option value="">— Escolha —</option>${Object.entries(DESP_CAT_LABEL).map(([v, t]) => `<option value="${v}" ${l.categoria === v ? 'selected' : ''}>${t}</option>`).join('')}</select></td>
            <td>${E(l.status)}${l.status === 'Finalizada' ? ' → aprovada' : l.status === 'Reprovada' ? ' → desconto' : ''}</td>
            <td class="num">${l.paginas.length > 1 ? l.paginas[0] + '–' + l.paginas[l.paginas.length - 1] : l.paginas[0] || '—'}</td>
            <td class="c-inc"><input type="checkbox" class="fp-inc" data-i="${i}" ${l.incluir ? 'checked' : ''}${l.status === 'Cancelada' ? ' disabled' : ''}></td></tr>`).join('')}</tbody>
        </table></div>
        <div style="font-size:12.5px; color:var(--muted); margin-top:8px">Finalizadas viram despesas aprovadas; Reprovadas entram como pendência a descontar na próxima OT; Abertas e Canceladas ficam de fora (Abertas ainda dependem de aprovação no Flash).</div>
        <button class="btn primary" id="fp-confirm" type="button" style="margin-top:14px">${rotulo()}</button>
        <div id="fp-prog" style="margin-top:8px; font-size:13px; color:var(--muted)"></div>`;
      box.querySelectorAll('.fp-cat').forEach(sel => sel.onchange = () => {
        const l = linhas[Number(sel.dataset.i)]; l.categoria = sel.value;
        if (sel.value) sel.removeAttribute('data-pendente'); else sel.setAttribute('data-pendente', '');
      });
      box.querySelectorAll('.fp-inc').forEach(c => c.onchange = () => { linhas[Number(c.dataset.i)].incluir = c.checked; $('#fp-confirm').textContent = rotulo(); });
      $('#fp-confirm').onclick = gravar;
    };

    async function gravar() {
      const btn = $('#fp-confirm'); if (btn.disabled) return;
      const rot = btn.textContent; btn.disabled = true;
      const liberar = () => { btn.disabled = false; btn.textContent = rot; $('#fp-prog').textContent = ''; };
      const sel = soGuardar ? [] : aLancar(), soArquivo = soGuardar || soFaltaPdf();
      const aprov = sel.filter(l => l.status === 'Finalizada'), repr = sel.filter(l => l.status === 'Reprovada');
      if (aprov.some(l => !l.categoria)) { liberar(); return toast('Escolha a categoria das despesas marcadas antes de importar.'); }
      if (!sel.length && !soArquivo) { liberar(); return toast('Nada selecionado para importar.'); }
      let novas = 0, vinculadas = 0, jaTinham = 0; const erros = [];
      for (let i = 0; i < aprov.length; i++) {
        const l = aprov[i]; btn.textContent = `Importando ${i + 1} de ${aprov.length}…`;
        try {
          let id, existente = null;
          if (l.existenteId) { existente = l.existenteId; id = l.existenteId; await api(`/api/viaticos/despesas/${id}/flash`, { method: 'PATCH', body: { flash_exp_id: l.id, flash_status: l.status } }); vinculadas++; }
          else {
            const resp = await api(`/api/viaticos/solicitacoes/${s.id}/despesas`, { method: 'POST', body: { categoria: l.categoria, data: l.data, valor: l.valor, descricao: l.estabelecimento + (l.comentario ? ' — ' + l.comentario : ''), flash_exp_id: l.id, flash_status: l.status } });
            if (resp && resp.duplicada) { jaTinham++; continue; }
            id = resp.id; novas++;
          }
        } catch (e) {
          // Banco sem a migração: todas falhariam do mesmo jeito; para na 1ª e explica, em vez de 9 erros iguais.
          if (/migra/i.test(e.message)) { liberar(); return toast(e.message); }
          erros.push(`${l.id}: ${e.message}`);
        }
      }
      let reg = 0, regJa = 0;
      for (const l of repr) {
        try {
          const resp = await api(`/api/viaticos/solicitacoes/${s.id}/reprovadas`, { method: 'POST', body: { data: l.data, valor: l.valor, descricao: l.estabelecimento, categoria: l.categoriaFlash, import_batch: lote, import_linha: Number(l.id.replace(/\D/g, '')) } });
          if (resp && resp.duplicada) regJa++; else reg++;
        } catch (e) { erros.push(`${l.id}: ${e.message}`); }
      }
      // Também na reimportação: é assim que se completa a viagem cujas despesas entraram e o arquivo não.
      let bytes = 0, pdfJa = false, pdfErro = '';
      if (soArquivo || novas || vinculadas || jaTinham || reg || regJa) {
        try { bytes = await guardarPdf(); pdfJa = !bytes; } catch (e) { pdfErro = e.message; }
      }
      if (soArquivo && pdfErro) { liberar(); return toast('O PDF não ficou guardado: ' + pdfErro); }
      const p = [];
      if (pdfErro) p.push(`⚠️ O PDF não ficou guardado (${pdfErro}) — use "Guardar o PDF" na viagem`);   // primeiro, para não se perder no meio dos totais
      if (novas) p.push(`${novas} despesa(s) importada(s) como aprovada(s)`);
      if (vinculadas) p.push(`${vinculadas} já lançada(s) vinculada(s) ao Flash`);
      if (jaTinham) p.push(`${jaTinham} já importada(s) antes`);
      if (bytes) p.push(`PDF guardado na viagem (${KB(bytes)})`);
      if (pdfJa) p.push('PDF já estava guardado');
      if (reg) p.push(`${reg} reprovada(s) registrada(s) para desconto`);
      if (regJa) p.push(`${regJa} reprovada(s) já registrada(s)`);
      if (erros.length) p.push(`${erros.length} com erro (${erros.join('; ')})`);
      toast(p.join(' · ') + '.');
      viewSolicitacao(s.id);
    }

    $('#fp-file').onchange = async () => {
      const f = $('#fp-file').files[0]; if (!f) return; arq = f;
      const box = $('#fp-box'); box.innerHTML = '<div class="empty">Lendo o PDF…</div>';
      try {
        const out = await lerArquivo(f, t => { box.innerHTML = `<div class="empty">${E(t)}</div>`; });
        pdf = out.pdf; lido = out.resultado;
        // Trava: só sobe o PDF do colaborador e da OT desta comprovação. O nome vem de DENTRO do PDF; a OT só existe no nome do arquivo.
        const bloqueios = [];
        const toks = x => SEM(x).split(' ').filter(Boolean), a = toks(lido.cabecalho.colaborador), b = toks(s.colaborador_name);
        if (!a.length) bloqueios.push('Não consegui ler o nome do colaborador dentro do PDF.');
        else if (!(a.every(t => b.includes(t)) || b.every(t => a.includes(t)))) bloqueios.push(`O PDF é de "${lido.cabecalho.colaborador}", mas esta comprovação é de "${s.colaborador_name}".`);
        const otArq = (typeof parseFlashFilename === 'function' ? parseFlashFilename(f.name).ot : null), otSol = String(s.ordem_trabalho || '').match(/\d+/);
        if (!otArq) bloqueios.push('O nome do arquivo não traz o número da OT (ex.: "Nome - OT 203.pdf"). Renomeie o arquivo para poder importar.');
        else if (!otSol || Number(otArq) !== Number(otSol[0])) bloqueios.push(`O arquivo é da OT ${otArq}, mas esta comprovação é da OT ${s.ordem_trabalho || '(sem número)'}.`);
        if (bloqueios.length) { pdf = null; lido = null; linhas = []; box.innerHTML = `<div class="alert-item late" style="margin:12px 0">🚫 ${bloqueios.map(E).join('<br>🚫 ')}<br><br>Importação bloqueada: o PDF precisa ser do mesmo colaborador e da mesma OT.</div>`; return toast(bloqueios[0]); }
        if (!lido.despesas.length) throw new Error('Não encontrei despesas neste PDF. Confira se é o PDF "Prestação de conta" do Flash.');
        lote = await flashHashArquivo(f);
        guardado = await conferirGuardado().catch(() => null);
        // O que já está lançado: mesmo ID do Flash (não duplica) ou mesma data e valor sem ID (vincula, em vez de lançar de novo).
        let ja = []; try { ja = await api(`/api/viaticos/solicitacoes/${s.id}/despesas`); } catch (e) { if (soGuardar) throw e; /* na importação, segue sem a conferência */ }
        const pool = ja.filter(d => !d.flash_exp_id).slice();
        linhas = lido.despesas.map(d => {
          const l = { ...d, incluir: !soGuardar && (d.status === 'Finalizada' || d.status === 'Reprovada'), situacao: '' };
          const igual = ja.find(x => x.flash_exp_id === d.id);
          if (igual) { l.incluir = false; l.jaImportada = true; l.situacao = 'já importada antes — não será importada de novo'; return l; }
          if (d.status === 'Finalizada') {
            const k = pool.findIndex(x => String(x.data).slice(0, 10) === d.data && Math.abs(Number(x.valor) - d.valor) < 0.005);
            if (k >= 0) { l.existenteId = pool[k].id; pool.splice(k, 1); l.situacao = 'já lançada (mesma data e valor) — será vinculada ao Flash, sem duplicar'; }
          }
          return l;
        });
        if (soGuardar) desenharSoGuardar(); else desenhar();
      } catch (e) { box.innerHTML = `<div class="alert-item late" style="margin:12px 0">⚠️ ${E(e.message)}</div>`; toast(e.message); }
    };
  }
  window.viaFlashPdfModal = viaFlashPdfModal;
})();
