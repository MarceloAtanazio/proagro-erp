// Viáticos › cadastro do colaborador › Veículo próprio: "Importar CRLV e validar".
// Propósito: ler o CRLV (PDF digital) no navegador, mostrar numa caixa de conferência o que foi lido, comparar com o cadastro,
//   calcular até quando o licenciamento vale (estado + final da placa; regras em public/licenciamento.js) e, aprovado, preencher
//   placa/modelo/ano/validade, anexar o PDF e deixar o registro da aprovação nas observações do veículo.
// Entradas: window.viaCrlvImportar({ colab, aplicar }) chamado pelo botão do formulário (app.js). Saídas: chama aplicar(dados).
// Depende de: public/licenciamento.js, public/licenciamento-calendario.js, pdf.js (carregado do CDN só no primeiro uso).
(function () {
  'use strict';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const br = d => (d ? String(d).slice(0, 10).split('-').reverse().join('/') : '—');
  const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/';

  function carregaPdfJs() {
    if (window.pdfjsLib) return Promise.resolve();
    return new Promise((ok, falha) => {
      const s = document.createElement('script'); s.src = PDFJS + 'pdf.min.js';
      s.onload = () => { window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.js'; ok(); };
      s.onerror = () => falha(new Error('Não consegui carregar o leitor de PDF. Verifique a conexão e tente de novo.'));
      document.head.appendChild(s);
    });
  }
  async function textoDoPdf(file) {
    await carregaPdfJs();
    const pdf = await window.pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
    let txt = '';
    for (let p = 1; p <= Math.min(pdf.numPages, 3); p++) {
      const c = await (await pdf.getPage(p)).getTextContent();
      txt += c.items.map(i => i.str).join(' ') + ' ';
    }
    return txt;
  }

  function estilo() {
    if (document.getElementById('crlv-estilo')) return;
    const st = document.createElement('style'); st.id = 'crlv-estilo';
    st.textContent = `.crlv-ov{position:fixed;inset:0;background:rgba(10,25,18,.55);z-index:400;display:flex;align-items:flex-start;justify-content:center;padding:4vh 16px;overflow-y:auto}
.crlv-box{background:var(--card,#fff);color:var(--ink,#1c2620);border-radius:16px;width:min(880px,100%);box-shadow:0 30px 80px -20px rgba(0,0,0,.5)}
.crlv-box header{padding:18px 24px;border-bottom:1px solid var(--line,#e3e8e4);display:flex;justify-content:space-between;align-items:center}
.crlv-box header h3{margin:0;font-size:17px}.crlv-box .crlv-c{padding:18px 24px;display:grid;gap:16px}
.crlv-box footer{padding:14px 24px;border-top:1px solid var(--line,#e3e8e4);display:flex;gap:10px;justify-content:flex-end}
.crlv-sec{border:1px solid var(--line,#e3e8e4);border-radius:12px;padding:14px 16px}.crlv-sec h4{margin:0 0 10px;font-size:11.5px;letter-spacing:.08em;text-transform:uppercase;color:var(--muted,#6b7a71)}
.crlv-g{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px}.crlv-g label{font-size:12px;color:var(--muted,#6b7a71);display:block;margin-bottom:3px}
.crlv-g input,.crlv-g select{width:100%;padding:8px 10px;border:1px solid var(--line,#d5dcd7);border-radius:8px;background:transparent;color:inherit;font:inherit}
.crlv-t{width:100%;border-collapse:collapse;font-size:13.5px}.crlv-t td{padding:6px 4px;border-bottom:1px solid var(--line,#eef1ee)}.crlv-t td:first-child{color:var(--muted,#6b7a71);width:34%}
.crlv-av{margin:8px 0 0;padding-left:18px;font-size:13px;color:var(--ink-2,#44524a)}.crlv-res{display:flex;gap:12px;align-items:center;flex-wrap:wrap;font-size:14px}
.crlv-box .tag{padding:3px 10px;border-radius:99px;font-weight:600;font-size:12.5px}.crlv-box .tag.ok{background:#e4f4e8;color:#14693a}.crlv-box .tag.warn{background:#fdf1d8;color:#8a5a00}.crlv-box .tag.late{background:#fbe4e1;color:#a3281d}.crlv-box .tag.off{background:#eceeed;color:#55605a}
.crlv-box details{font-size:12px;color:var(--muted,#6b7a71)}.crlv-box pre{white-space:pre-wrap;max-height:160px;overflow:auto;margin:6px 0 0}`;
    document.head.appendChild(st);
  }

  const TAG = { regular: ['ok', 'Regular'], vencendo: ['warn', 'Vencendo'], vencido: ['late', 'Vencido'], indeterminado: ['off', 'Não foi possível concluir'] };

  async function importar({ colab, aplicar }) {
    const L = window.licenciamento;
    if (!L) return alert('Módulo de licenciamento não carregado.');
    const input = document.createElement('input'); input.type = 'file'; input.accept = '.pdf,image/*';
    input.onchange = async () => {
      const file = input.files[0]; if (!file) return;
      if (file.size > 3 * 1024 * 1024) return window.toast && window.toast('Arquivo acima do limite de 3 MB.');
      let texto = '', aviso = '';
      if (/pdf$/i.test(file.type) || /\.pdf$/i.test(file.name)) {
        try { texto = await textoDoPdf(file); } catch (e) { aviso = e.message; }
        if (!aviso && texto.replace(/\s/g, '').length < 40) aviso = 'Este PDF não tem texto selecionável (parece digitalizado). Preencha os dados abaixo a partir do documento.';
      } else aviso = 'Foto ou imagem: a leitura automática só funciona em PDF digital (CRLV-e). Preencha os dados abaixo a partir da imagem.';
      abre({ colab, aplicar, file, texto, aviso, lido: L.extraiCRLV(texto) });
    };
    input.click();
  }

  function abre({ colab, aplicar, file, texto, aviso, lido }) {
    estilo();
    const L = window.licenciamento, hoje = new Date().toLocaleDateString('en-CA');
    const ov = document.createElement('div'); ov.className = 'crlv-ov';
    const cad = { placa: colab.veiculo_placa || '', modelo: colab.veiculo_modelo || '', ano: colab.veiculo_ano || '' };
    ov.innerHTML = `<div class="crlv-box" role="dialog" aria-label="Conferir CRLV">
      <header><h3>Conferir CRLV — ${esc(colab.name)}</h3><button class="btn sm" type="button" id="cv-x">Fechar</button></header>
      <div class="crlv-c">
        ${aviso ? `<div class="rh-nota aviso" style="margin:0">${esc(aviso)}</div>` : ''}
        <div class="crlv-sec"><h4>1 · Dados lidos do documento (corrija se precisar)</h4>
          <div class="crlv-g">
            <div><label>Placa</label><input id="cv-placa" value="${esc(lido.placa)}" maxlength="8" style="text-transform:uppercase"></div>
            <div><label>Estado de registro (UF)</label><select id="cv-uf"><option value="">—</option>${L.UFS.map(u => `<option ${u === lido.uf ? 'selected' : ''}>${u}</option>`).join('')}</select></div>
            <div><label>Exercício (ano do CRLV)</label><input id="cv-ex" value="${esc(lido.exercicio)}" maxlength="4" inputmode="numeric"></div>
            <div><label>Ano modelo</label><input id="cv-ano" value="${esc(lido.anoMod || lido.anoFab)}" maxlength="4" inputmode="numeric"></div>
            <div style="grid-column:1/-1"><label>Marca / modelo</label><input id="cv-modelo" value="${esc(lido.modelo)}"></div>
          </div>
          <p class="hint" style="margin:8px 0 0">RENAVAM: ${esc(lido.renavam || 'não lido')} · Município: ${esc(lido.municipio || 'não lido')}${lido.nome ? ' · Proprietário: ' + esc(lido.nome) : ''}</p>
          ${texto ? `<details style="margin-top:6px"><summary>Ver o texto lido do PDF</summary><pre>${esc(texto)}</pre></details>` : ''}
        </div>
        <div class="crlv-sec"><h4>2 · Comparação com o cadastro</h4><table class="crlv-t" id="cv-cmp"></table></div>
        <div class="crlv-sec"><h4>3 · Validade do licenciamento</h4><div id="cv-val"></div></div>
      </div>
      <footer><button class="btn" type="button" id="cv-cancel">Cancelar</button><button class="btn primary" type="button" id="cv-ok">Aprovar e preencher o cadastro</button></footer></div>`;
    document.body.appendChild(ov);
    const $ = s => ov.querySelector(s), fecha = () => ov.remove();
    $('#cv-x').onclick = $('#cv-cancel').onclick = fecha;

    let estado = null;
    const redesenha = () => {
      const placa = $('#cv-placa').value, uf = $('#cv-uf').value, ex = $('#cv-ex').value, ano = $('#cv-ano').value, modelo = $('#cv-modelo').value;
      const manualEl = $('#cv-manual');
      const r = L.avalia({ uf, exercicio: ex, placa, hoje, prazoManual: manualEl && manualEl.value ? manualEl.value : null });
      estado = { r, placa: L.placaLimpa(placa), uf, ex, ano, modelo };
      const linha = (nome, a, b, ok) => `<tr><td>${nome}</td><td>${esc(a || '—')}</td><td>${esc(b || '—')}</td><td>${ok === null ? '' : ok ? '✅ confere' : '⚠️ diferente'}</td></tr>`;
      const cmpPlaca = cad.placa ? norm(cad.placa) === norm(placa) : null, cmpModelo = cad.modelo ? norm(cad.modelo) === norm(modelo) : null, cmpAno = cad.ano ? String(cad.ano) === String(ano) : null;
      $('#cv-cmp').innerHTML = `<tr><td></td><td><b>Cadastro</b></td><td><b>CRLV</b></td><td></td></tr>` +
        linha('Placa', cad.placa, placa.toUpperCase(), cmpPlaca) + linha('Modelo', cad.modelo, modelo, cmpModelo) + linha('Ano', cad.ano, ano, cmpAno);
      const [cls, rot] = TAG[r.situacao];
      const semCal = !r.prazoProximo && r.final && r.exercicio && r.uf;
      $('#cv-val').innerHTML = `<div class="crlv-res"><span class="tag ${cls}">${rot}</span><span>${esc(r.resumo)}</span></div>
        <table class="crlv-t" style="margin-top:10px">
          <tr><td>Final da placa</td><td>${esc(r.final || '—')}</td></tr>
          <tr><td>Estado de registro</td><td>${esc(r.uf || '—')}</td></tr>
          <tr><td>Exercício do CRLV</td><td>${esc(r.exercicio || '—')}</td></tr>
          <tr><td>Prazo limite do licenciamento ${r.exercicio ? r.exercicio + 1 : ''}</td><td>${r.prazoProximo ? `<b>${br(r.prazoProximo.data)}</b> ${r.prazoProximo.fonte && /^http/.test(r.prazoProximo.fonte) ? `· <a href="${esc(r.prazoProximo.fonte)}" target="_blank" rel="noopener">fonte oficial</a>` : `· ${esc(r.prazoProximo.fonte)}`} · confiança ${esc(r.prazoProximo.confianca)}` : 'não cadastrado'}</td></tr>
          ${semCal ? `<tr><td>Informar o prazo oficial</td><td><input type="date" id="cv-manual" value="${esc(manualEl ? manualEl.value : '')}" style="padding:6px 8px;border:1px solid var(--line,#d5dcd7);border-radius:8px;background:transparent;color:inherit"></td></tr>` : ''}
          <tr><td>Validade a registrar no cadastro</td><td><b>${br(r.validade)}</b>${r.validadeConfirmada ? '' : ' (mínimo garantido)'}</td></tr>
        </table>
        ${r.avisos.length ? `<ul class="crlv-av">${r.avisos.map(a => `<li>${esc(a)}</li>`).join('')}</ul>` : ''}`;
      const m = $('#cv-manual'); if (m) m.onchange = redesenha;
      $('#cv-ok').disabled = !r.validade;
    };
    ['#cv-placa', '#cv-uf', '#cv-ex', '#cv-ano', '#cv-modelo'].forEach(s => { $(s).oninput = redesenha; $(s).onchange = redesenha; });
    redesenha();

    $('#cv-ok').onclick = async () => {
      const { r, placa, uf, ex, ano, modelo } = estado;
      if (!placa || !r.validade) return;
      const quem = (typeof USER !== 'undefined' && USER.name) || 'usuário';
      const linhaObs = `CRLV ${ex} conferido e aprovado por ${quem} em ${br(hoje)}: ${uf}, final ${r.final}, ${r.resumo}`;
      $('#cv-ok').disabled = true; $('#cv-ok').textContent = 'Aplicando…';
      try { await aplicar({ placa, modelo, ano, validade: r.validade, obs: linhaObs, file }); fecha(); }
      catch (e) { $('#cv-ok').disabled = false; $('#cv-ok').textContent = 'Aprovar e preencher o cadastro'; if (window.toast) window.toast(e.message || 'Não foi possível aplicar.'); }
    };
  }

  window.viaCrlvImportar = importar;
  if (typeof module !== 'undefined' && module.exports) module.exports = { importar };
})();
