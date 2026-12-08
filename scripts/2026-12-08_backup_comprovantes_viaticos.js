// Propósito: gerar o ZIP de backup dos comprovantes anexados às despesas de viáticos (por Colaborador / OT), com índice CSV e SHA-256 por arquivo.
// Entradas: ERP aberto e logado como administrador em https://proagro-erp.vercel.app/ (usa a API do próprio ERP e o JSZip já carregado na página).
// Saídas: arquivo Backup_comprovantes_viaticos_AAAA-MM-DD.zip baixado pelo navegador (pasta Colaborador/OT xxx/data_categoria_valor_anexo-ID_nome).
// Como executar: colar cada bloco no console do navegador (F12) na página do ERP — primeiro o BLOCO 1 (mapa, leva alguns minutos; acompanhe window.__st), depois o BLOCO 2
//   (arquivos + ZIP; acompanhe window.__z). Ajuste a lista `orfaos` do BLOCO 2 com os IDs de anexos cujas despesas já foram excluídas (consulta SQL no fim deste arquivo).
//   Depois confira o ZIP com scripts/2026-12-08_verifica_zip_backup_comprovantes.ps1.

/* ===== BLOCO 1 — mapa dos anexos por despesa/solicitação ===== */
window.__st = { fase: 'iniciando', feitas: 0, total: 0, erros: [] }; window.__man = [];
(async () => {
  const get = async u => { const r = await fetch(u, { credentials: 'include' }); if (!r.ok) throw new Error(u + ' ' + r.status); return r.json(); };
  try {
    const sols = await get('/api/viaticos/solicitacoes');
    const comAnexo = sols.filter(s => Number(s.anexos_count) > 0);
    window.__st.total = comAnexo.length;
    const vistas = new Set();
    for (const s of comAnexo) {
      try {
        const desp = await get(`/api/viaticos/solicitacoes/${s.id}/despesas`);
        for (const d of desp) {
          if (vistas.has(d.id)) continue; vistas.add(d.id);
          const ax = await get(`/api/attachments/viatico/${d.id}`);
          for (const a of ax) window.__man.push({ att: a.id, kind: a.kind, nome: a.file_name, mime: a.mime_type, bytes: a.byte_size, desp: d.id, data: d.data, cat: d.categoria, valor: d.valor, sol: s.id, ot: s.ordem_trabalho, colab: s.colaborador_name });
        }
      } catch (e) { window.__st.erros.push(s.id + ': ' + e.message); }
      window.__st.feitas++;
    }
    window.__st.fase = 'pronto';
  } catch (e) { window.__st.fase = 'erro: ' + e.message; }
})();

/* ===== BLOCO 2 — baixa cada arquivo, monta o ZIP e dispara o download ===== */
window.__z = { fase: 'iniciando', feitos: 0, total: 0, erros: [] };
(async () => {
  const limpa = s => String(s || 'sem nome').normalize('NFC').replace(/[\\/:*?"<>|\r\n\t]+/g, '_').replace(/\s+/g, ' ').trim().slice(0, 80);
  const sha = async buf => [...new Uint8Array(await crypto.subtle.digest('SHA-256', buf))].map(b => b.toString(16).padStart(2, '0')).join('');
  const orfaos = [802, 898, 899, 900, 901, 902, 903, 904, 905, 907]; // anexos de despesas já excluídas (sem OT/colaborador)
  const man = window.__man.map(a => ({ ...a, orfao: false }));
  orfaos.forEach(id => man.push({ att: id, orfao: true }));
  window.__z.total = man.length;
  const zip = new JSZip(); const indice = [['id_anexo', 'id_despesa', 'colaborador', 'OT', 'data_despesa', 'categoria', 'valor', 'arquivo_original', 'bytes', 'sha256', 'caminho_no_zip']];
  const usados = new Set();
  const um = async a => {
    for (let t = 0; t < 3; t++) {
      try {
        const r = await fetch(`/api/attachments/file/${a.att}`, { credentials: 'include' });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const j = await r.json();
        const bin = Uint8Array.from(atob(j.data), c => c.charCodeAt(0));
        const h = await sha(bin);
        let pasta, base;
        if (a.orfao) { pasta = '_sem_despesa_vinculada'; base = `anexo-${a.att}_${limpa(j.file_name)}`; }
        else { pasta = `${limpa(a.colab)}/OT ${limpa(a.ot)}`; base = `${String(a.data).slice(0, 10)}_${limpa(a.cat)}_R$${Number(a.valor).toFixed(2)}_anexo-${a.att}_${limpa(j.file_name)}`; }
        let caminho = `${pasta}/${base}`; while (usados.has(caminho)) caminho += '_dup'; usados.add(caminho);
        zip.file(caminho, bin, { binary: true, compression: 'STORE' });
        indice.push([a.att, a.desp || '', a.colab || '(despesa excluída)', a.ot || '', a.data ? String(a.data).slice(0, 10) : '', a.cat || '', a.valor ?? '', j.file_name, bin.length, h, caminho]);
        return;
      } catch (e) { if (t === 2) window.__z.erros.push(a.att + ': ' + e.message); }
    }
  };
  const fila = [...man];
  await Promise.all(Array.from({ length: 4 }, async () => { while (fila.length) { await um(fila.shift()); window.__z.feitos++; } }));
  indice.sort((x, y) => (x[0] === 'id_anexo' ? -1 : y[0] === 'id_anexo' ? 1 : Number(x[0]) - Number(y[0])));
  zip.file('LEIA-ME_indice_dos_arquivos.csv', '﻿' + indice.map(l => l.map(c => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\r\n'));
  zip.file('LEIA-ME.txt', `Backup dos comprovantes de viáticos anexados a cada despesa (ERP Proagro), gerado em ${new Date().toLocaleString('pt-BR')}.\r\nOrganização: Colaborador / OT / data_categoria_valor_anexo-ID_nome original.\r\nA pasta _sem_despesa_vinculada traz anexos cujas despesas já tinham sido excluídas do ERP.\r\nO arquivo LEIA-ME_indice_dos_arquivos.csv lista cada arquivo com o SHA-256 para conferência.\r\nTotal de arquivos: ${indice.length - 1}.`);
  const blob = await zip.generateAsync({ type: 'blob', compression: 'STORE' });
  window.__z.blob = blob; window.__z.indice = indice; window.__z.fase = 'pronto';
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `Backup_comprovantes_viaticos_${new Date().toISOString().slice(0, 10)}.zip`; document.body.appendChild(a); a.click(); a.remove();
})().catch(e => { window.__z.fase = 'erro: ' + e.message; });

/* ===== SQL de apoio (somente leitura): quais anexos de despesas existem e se têm despesa =====
SELECT a.kind, (d.id IS NULL) AS despesa_inexistente, count(*) AS qtd, round(sum(a.byte_size)/1048576.0,1) AS mb, string_agg(a.id::text, ',' ORDER BY a.id) AS ids
FROM erp_attachments a LEFT JOIN erp_viaticos_despesas d ON d.id=a.entity_id WHERE a.entity_type='viatico' GROUP BY 1,2;
*/
