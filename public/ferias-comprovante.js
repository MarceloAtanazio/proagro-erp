/* RH > Férias > "Importar comprovantes (Flash)".
   O Flash não tem relatório geral de férias, só o "Comprovante de programação de férias" individual (1 PDF por pessoa e por programação). Este módulo lê o TEXTO desse PDF
   e devolve os dados estruturados; a conferência (cruzar com o ERP) e a gravação ficam no servidor. Tudo é lido no próprio navegador (pdf.js do jsDelivr, o mesmo da
   importação da prestação de contas), e nada sai do computador antes de o usuário confirmar.
   feriasComprovanteLer(linhas) é PURA e testada em Node: scripts/2026-12-11_verifica_ferias_comprovante.js.
   Entrada: array de strings (linhas de texto do PDF, em qualquer ordem de colunas). Saída: { ok, dados, avisos }. */
(function () {
  'use strict';
  const dentro = (typeof window !== 'undefined');
  const iso = br => { const m = String(br || '').match(/(\d{2})\/(\d{2})\/(\d{4})/); return m ? `${m[3]}-${m[2]}-${m[1]}` : null; };
  const simNao = s => (/^sim/i.test(String(s || '').trim()) ? true : /^n[ãa]o/i.test(String(s || '').trim()) ? false : null);
  const DT = '(\\d{2}\\/\\d{2}\\/\\d{4})';

  function feriasComprovanteLer(linhas) {
    const avisos = [];
    // texto corrido, com espaços normalizados: o rótulo e o valor podem vir na mesma linha (pdftotext) ou em linhas/colunas diferentes (pdf.js)
    const t = (linhas || []).join(' ').replace(/\s+/g, ' ').trim();
    const pega = (re, i = 1) => { const m = t.match(re); return m ? m[i].trim() : ''; };

    if (!/Comprovante de programa[çc][ãa]o de f[ée]rias/i.test(t)) {
      return { ok: false, dados: null, avisos: ['Este PDF não parece ser um "Comprovante de programação de férias" do Flash.'] };
    }
    const dados = {
      nome: pega(/Nome:\s*(.+?)\s+Empregador:/i),
      empregador: pega(/Empregador:\s*(.+?)\s+(?:CPF:|CNPJ:)/i),
      cpf: pega(/CPF:\s*([\d.\-]{11,14})/i),
      cnpj: pega(/CNPJ:\s*([\d./\-]{14,18})/i),
      admissao: iso(pega(new RegExp('Data de admiss[ãa]o:\\s*' + DT, 'i'))),
      cargo: pega(/Cargo:\s*(.+?)\s+(?:Endere[çc]o:|Per[ií]odo de f[ée]rias:)/i),
      inicio: null, fim: null, dias: null, aquisitivoInicio: null, aquisitivoFim: null,
      abono: null, adiantamento13: null, geradoEm: iso(pega(new RegExp('Documento gerado em\\s*' + DT, 'i')))
    };
    const mF = t.match(new RegExp('Per[ií]odo de f[ée]rias:\\s*' + DT + '\\s+at[ée]\\s+' + DT, 'i'));
    if (mF) { dados.inicio = iso(mF[1]); dados.fim = iso(mF[2]); }
    const mA = t.match(new RegExp('Per[ií]odo aquisitivo:\\s*' + DT + '\\s+at[ée]\\s+' + DT, 'i'));
    if (mA) { dados.aquisitivoInicio = iso(mA[1]); dados.aquisitivoFim = iso(mA[2]); }
    const mD = t.match(/Quantidade de dias em f[ée]rias:\s*(\d+)/i);
    if (mD) dados.dias = Number(mD[1]);
    dados.abono = simNao(pega(/Abono pecuni[áa]rio[^:]*:\s*(Sim|N[ãa]o)/i));
    dados.adiantamento13 = simNao(pega(/Adiantamento do d[ée]cimo terceiro:\s*(Sim|N[ãa]o)/i));

    const falta = [];
    if (!dados.nome) falta.push('nome'); if (!dados.cpf) falta.push('CPF');
    if (!dados.inicio || !dados.fim) falta.push('período de férias'); if (dados.dias == null) falta.push('quantidade de dias');
    if (!dados.aquisitivoInicio) falta.push('período aquisitivo'); if (dados.abono == null) falta.push('abono pecuniário');
    if (dados.adiantamento13 == null) falta.push('adiantamento do 13º');
    if (falta.length) avisos.push('Não consegui ler: ' + falta.join(', ') + '.');
    // coerência interna: dias do PDF x datas
    if (dados.inicio && dados.fim && dados.dias != null) {
      const n = Math.round((Date.parse(dados.fim + 'T00:00:00Z') - Date.parse(dados.inicio + 'T00:00:00Z')) / 86400000) + 1;
      if (n !== dados.dias) avisos.push(`O PDF diz ${dados.dias} dia(s), mas as datas somam ${n}.`);
    }
    return { ok: !falta.length, dados, avisos };
  }

  /* ---- leitura do PDF no navegador (pdf.js), reaproveitando o carregador da importação do Flash quando existir ---- */
  async function feriasComprovanteLerArquivo(arquivo) {
    if (!dentro) throw new Error('Leitura de PDF só no navegador.');
    const carregador = window.flashPdfCarregarLib;   // definido em via-flash-pdf.js
    let lib;
    if (typeof carregador === 'function') lib = await carregador();
    else {
      const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js', PDFJS_W = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js';
      const script = src => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Não consegui carregar o leitor de PDF (sem internet?).')); document.head.appendChild(s); });
      if (!window.pdfjsLib) await script(PDFJS);
      if (!window.pdfjsWorker) await script(PDFJS_W);
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_W;
      lib = window.pdfjsLib;
    }
    const buf = await arquivo.arrayBuffer();
    const pdf = await lib.getDocument({ data: buf.slice(0) }).promise;
    const linhas = [];
    for (let p = 1; p <= pdf.numPages; p++) {
      const tc = await (await pdf.getPage(p)).getTextContent();
      linhas.push(tc.items.map(i => i.str).join(' '));
    }
    return feriasComprovanteLer(linhas);
  }

  const api = { feriasComprovanteLer, feriasComprovanteLerArquivo };
  if (dentro) Object.assign(window, api);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
