// Carta oferta em PDF (RH › card do candidato › etapa Carta Oferta).
// Propósito: montar o PDF da carta com layout próprio (cabeçalho com logo, cartão-resumo da posição, seções numeradas, subtítulos, listas com marcador
//   e rótulo em negrito, quadro de remuneração, bloco de assinaturas). Os textos dos parâmetros da vaga chegam como texto livre; aqui eles são
//   interpretados: bloco de uma linha curta sem ponto = subtítulo; linha terminada em ":" = chamada; bloco de várias linhas = lista; "Rótulo: texto" = rótulo em negrito.
// Entradas: window.cartaOferta.gerar({ jsPDF, logo, empresa, d, nome }) com d = campos da carta (ver RH_CARTA_CAMPOS em app.js + inicio/cidade/data). Saída: o documento jsPDF.
// Como usar/testar: carregado pelo index.html; node scripts/2026-12-23_testa_carta_oferta_pdf.js gera um PDF de amostra.
(function () {
  'use strict';
  const VERDE = [0, 120, 63], VERDE_ESC = [10, 82, 48], VERDE_CLARO = [234, 245, 236], CINZA = [112, 124, 117], TINTA = [28, 36, 31], FIO = [208, 218, 211];
  const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const dataExt = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ''); return m ? `${Number(m[3])} de ${MESES[Number(m[2]) - 1]} de ${m[1]}` : ''; };

  // ---- interpretação do texto livre ----
  const limpaMarcador = s => s.replace(/^\s*(?:[-•*·–]|\d+[.)])\s+/, '').trim();
  function runsDe(linha, comRotulo) {
    const m = comRotulo && /^([^.:;]{2,70}):\s+(\S.*)$/.exec(linha);
    return m ? [{ t: m[1] + ':', b: true }, { t: ' ' + m[2], b: false }] : [{ t: linha, b: false }];
  }
  function blocos(texto) {
    const grupos = String(texto || '').replace(/\r/g, '').split(/\n\s*\n/).map(g => g.split('\n').map(x => x.trim()).filter(Boolean)).filter(g => g.length);
    const out = [];
    grupos.forEach((g, i) => {
      const ultimo = i === grupos.length - 1;
      if (g.length > 1) { g.forEach(l => out.push({ k: 'li', runs: runsDe(limpaMarcador(l), true) })); return; }
      const l = g[0];
      if (/^\s*[-•*·–]\s+/.test(l)) out.push({ k: 'li', runs: runsDe(limpaMarcador(l), true) });
      else if (/:$/.test(l)) out.push({ k: 'lead', runs: [{ t: l, b: true }] });
      else if (l.length <= 64 && !/[.!?;]$/.test(l)) out.push({ k: 'sub', runs: [{ t: l, b: true }] });
      else if (ultimo && i > 0 && l.length <= 100) out.push({ k: 'tag', runs: [{ t: l, b: true }] });
      else out.push({ k: 'p', runs: [{ t: l, b: false }] });
    });
    return out;
  }

  function gerar({ jsPDF, logo, empresa, d, nome }) {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();
    const M = 20, L = W - M * 2, TOPO = 30, BASE = 20, CORPO = 10, LH = 5;
    let y = TOPO;
    const cor = c => doc.setTextColor(...c);
    const fonte = (b, tam) => { doc.setFont('helvetica', b ? 'bold' : 'normal'); doc.setFontSize(tam); };

    const cabecalho = () => {
      const lw = 24, lh = lw * (139 / 600);
      try { doc.addImage(logo, 'PNG', M, 12, lw, lh, 'logo-proagro', 'FAST'); } catch (_) { /* sem logo, segue */ }
      fonte(true, 8); cor(CINZA); doc.text('CARTA OFERTA', W - M, 12 + lh, { align: 'right' });
      doc.setDrawColor(...VERDE); doc.setLineWidth(0.5); doc.line(M, 12 + lh + 3.5, W - M, 12 + lh + 3.5);
      y = TOPO;
    };
    const novaPagina = () => { doc.addPage(); cabecalho(); };
    const cabe = h => { if (y + h > H - BASE) novaPagina(); };
    cabecalho();

    // palavras com negrito, quebra em linhas e desenho (esquerda, ou justificado nos parágrafos)
    const palavras = runs => { const o = []; runs.forEach(r => String(r.t).split(/(\s+)/).forEach(t => { if (!t) return; if (/^\s+$/.test(t)) { if (o.length) o[o.length - 1].e = true; } else o.push({ t, b: r.b, e: false }); })); return o; };
    const larg = (p, tam) => { fonte(p.b, tam); return doc.getTextWidth(p.t); };
    const quebra = (ps, tam, max) => { fonte(false, tam); const esp = doc.getTextWidth(' '); const ls = []; let at = [], u = 0;
      ps.forEach(p => { const w = larg(p, tam), c = w + (at.length && at[at.length - 1].e ? esp : 0); if (at.length && u + c > max) { ls.push(at); at = [p]; u = w; } else { at.push(p); u += c; } });
      if (at.length) ls.push(at); return { ls, esp }; };
    const linha = (ps, x0, tam, esp, max, justifica) => { const ws = ps.map(p => larg(p, tam)); const soma = ws.reduce((a, b) => a + b, 0);
      const vaos = ps.slice(0, -1).filter(p => p.e).length; const gap = justifica && vaos ? (max - soma) / vaos : esp; let x = x0;
      ps.forEach((p, i) => { fonte(p.b, tam); doc.text(p.t, x, y); x += ws[i] + (p.e ? gap : 0); }); };
    // desenha um parágrafo de `runs` em [x, x+max], avançando y; devolve nada
    const paragrafo = (runs, { x = M, max = L, tam = CORPO, justifica = false, centro = false, cr = TINTA } = {}) => {
      const { ls, esp } = quebra(palavras(runs), tam, max); cor(cr);
      ls.forEach((l, i) => { cabe(LH); if (centro) { const w = l.reduce((s, p) => s + larg(p, tam) + (p.e ? esp : 0), 0); linha(l, x + (max - w) / 2, tam, esp, max, false); } else linha(l, x, tam, esp, max, justifica && i < ls.length - 1); y += LH; });
    };
    const alturaDe = (runs, tam, max) => quebra(palavras(runs), tam, max).ls.length * LH;

    const secao = (num, titulo) => { cabe(24); y += 4;
      doc.setFillColor(...VERDE); doc.rect(M, y - 4.2, 1.6, 6, 'F');
      fonte(true, 11); cor(VERDE_ESC); doc.text(`${num}. ${titulo.toUpperCase()}`, M + 4, y);
      doc.setDrawColor(...FIO); doc.setLineWidth(0.3); doc.line(M, y + 2.4, W - M, y + 2.4); y += 8; };

    const renderBlocos = lista => lista.forEach((b, i) => {
      if (b.k === 'sub') { cabe(LH * 3); y += 2.2; paragrafo(b.runs, { tam: 10.5, cr: VERDE }); y += 0.6; }
      else if (b.k === 'lead') { cabe(LH * 3); y += 1; paragrafo(b.runs, {}); y += 0.6; }
      else if (b.k === 'li') { const x = M + 5, mx = L - 5; const h = alturaDe(b.runs, CORPO, mx); cabe(Math.min(h, LH * 3));
        doc.setFillColor(...VERDE); doc.circle(M + 1.6, y - 1.3, 0.65, 'F'); paragrafo(b.runs, { x, max: mx }); y += 1.1; }
      else if (b.k === 'tag') { cabe(LH * 3); y += 3; paragrafo(b.runs, { centro: true, tam: 10.5, cr: VERDE_ESC }); y += 1; }
      else { cabe(LH * 2); paragrafo(b.runs, { justifica: true }); y += 2; }
    });

    // ---- abertura ----
    fonte(true, 22); cor(VERDE_ESC); doc.text('Carta Oferta', M, y + 6); y += 12;
    fonte(false, 9.5); cor(CINZA); doc.text([d.cidade, dataExt(d.data)].filter(Boolean).join(', '), M, y); y += 9;
    fonte(true, CORPO + 1); cor(TINTA); doc.text(`Prezado(a) ${nome},`, M, y); y += 7;
    paragrafo([{ t: `É com grande satisfação que a ${empresa} formaliza o convite para que você integre o nosso time na posição de `, b: false }, { t: d.cargo_titulo, b: true },
      { t: (d.departamento ? `, no departamento de ${d.departamento}` : '') + ', nas condições descritas a seguir.', b: false }], { justifica: true });
    y += 3;

    // ---- cartão-resumo da posição ----
    const itens = [['Cargo', d.cargo_titulo], ['Departamento', d.departamento], ['Tipo de vínculo', d.tipo_vinculo], ['Jornada e local', d.jornada],
      ['Início previsto', dataExt(d.inicio)], ['Período de experiência', d.periodo_experiencia]].filter(x => x[1]);
    if (itens.length) {
      const cw = (L - 12) / 2; const linhas = []; for (let i = 0; i < itens.length; i += 2) linhas.push(itens.slice(i, i + 2));
      const alturas = linhas.map(par => Math.max(...par.map(([, v]) => 4 + alturaDe([{ t: v, b: true }], 10, cw))) + 3);
      const total = alturas.reduce((a, b) => a + b, 0) + 4;
      cabe(total + 8); doc.setFillColor(...VERDE_CLARO); doc.roundedRect(M, y, L, total, 2.5, 2.5, 'F');
      doc.setFillColor(...VERDE); doc.rect(M, y + 2, 1.2, total - 4, 'F');
      let yy = y + 5;
      linhas.forEach((par, i) => { par.forEach(([r, v], c) => { const x = M + 6 + c * (cw + 6); fonte(false, 7.5); cor(CINZA); doc.text(r.toUpperCase(), x, yy);
          const sv = y; y = yy + 4.4; paragrafo([{ t: v, b: true }], { x, max: cw, tam: 10 }); y = sv; }); yy += alturas[i]; });
      y += total + 3;
    }

    // ---- seções ----
    let n = 1;
    if (d.sobre_empresa) { secao(n++, 'Sobre a empresa'); renderBlocos(blocos(d.sobre_empresa)); }
    if (d.atribuicoes) { secao(n++, 'Atribuições e responsabilidades'); renderBlocos(blocos(d.atribuicoes)); }
    if (d.remuneracao_fixa || d.remuneracao_variavel) {
      secao(n++, 'Remuneração');
      const linhasRem = [['Remuneração fixa', d.remuneracao_fixa], ['Remuneração variável / adicionais', d.remuneracao_variavel]].filter(x => x[1]);
      linhasRem.forEach(([r, v], i) => {
        cabe(alturaDe([{ t: v, b: true }], CORPO, L - 62) + 10);
        fonte(false, 9.5); cor(CINZA); doc.text(r, M + 2, y);
        const sv = y; paragrafo([{ t: v, b: true }], { x: M + 60, max: L - 62 }); y = Math.max(y, sv + LH);
        if (i < linhasRem.length - 1) { y = y - LH + 5; doc.setDrawColor(...FIO); doc.setLineWidth(0.2); doc.line(M, y, W - M, y); y += 7.5; }   // fio e respiro antes da próxima linha
      });
      y += 1;
    }
    if (d.beneficios) { secao(n++, 'Benefícios'); renderBlocos(blocos(d.beneficios)); }
    if (d.observacoes) { secao(n++, 'Observações'); renderBlocos(blocos(d.observacoes)); }

    // ---- validade e aceite ----
    cabe(70); y += 5;
    const dias = Number(d.validade_dias);
    paragrafo([{ t: `Esta proposta é válida por ${dias > 0 ? dias + ' dia' + (dias > 1 ? 's' : '') : 'prazo a combinar'} a contar da data desta carta e está condicionada à apresentação da documentação admissional e à aprovação no exame médico admissional. Estando de acordo, pedimos que assine e devolva uma cópia.`, b: false }], { justifica: true });
    y += 2; paragrafo([{ t: 'Será um prazer ter você conosco.', b: true }]); y += 14;

    // ---- assinaturas (duas colunas) ----
    cabe(34); const cw = (L - 14) / 2, x2 = M + cw + 14;
    doc.setDrawColor(...TINTA); doc.setLineWidth(0.3); doc.line(M, y, M + cw, y); doc.line(x2, y, x2 + cw, y);
    fonte(true, 10); cor(TINTA);
    if (d.assinante_nome) doc.text(d.assinante_nome, M, y + 5);
    doc.text(nome, x2, y + 5);
    fonte(false, 9); cor(CINZA);
    doc.text(d.assinante_cargo || 'Pela empresa', M, y + 9.5); doc.text('Candidato(a) — De acordo', x2, y + 9.5);
    doc.text('PROAGRO SEGUROS BRASIL', M, y + 14); doc.text('Data: ____ / ____ / ________', x2, y + 14);

    // rodapé
    const total = doc.internal.getNumberOfPages();
    for (let i = 1; i <= total; i++) { doc.setPage(i); fonte(false, 8); cor(CINZA);
      doc.text(empresa, M, H - 10); doc.text(`${i} de ${total}`, W - M, H - 10, { align: 'right' }); }
    return doc;
  }
  const api = { gerar, blocos, dataExt };
  if (typeof window !== 'undefined') window.cartaOferta = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
