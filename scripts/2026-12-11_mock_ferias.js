// Propósito: servidor local de teste da aba RH > Férias (mock da API usando as regras reais de src/ferias-regras.js). Não toca em produção.
// Entradas: argumento = pasta public. Saídas: servidor em http://localhost:8766 (abrir /#rh e a aba Férias).
// Como executar: node scripts/2026-12-11_mock_ferias.js public
const http = require('http'), fs = require('fs'), path = require('path');
const R = require('../src/ferias-regras.js');
const root = process.argv[2], hoje = '2026-12-11';
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.ico': 'image/x-icon', '.svg': 'image/svg+xml' };
const vinc = [
  { id: 1, colaborador_id: 10, colaborador_nome: 'Fulano de Tal', admissao: '2026-03-09', salario: 30000, periculosidade_pct: 0, gestor_id: null, departamento: 'Diretoria', cpf: '529.982.247-25' },
  { id: 2, colaborador_id: 11, colaborador_nome: 'Ana Souza', admissao: '2024-02-01', salario: 8000, periculosidade_pct: 0, gestor_id: 7, departamento: 'Operações', cpf: '111.111.111-11' },
  { id: 3, colaborador_id: 12, colaborador_nome: 'Bruno Lima', admissao: '2023-05-10', salario: 7000, periculosidade_pct: 30, gestor_id: 7, departamento: 'Operações', cpf: '222.222.222-22' },
  { id: 4, colaborador_id: 7, colaborador_nome: 'Leticia Fonseca', admissao: '2022-01-10', salario: 12000, periculosidade_pct: 0, gestor_id: null, departamento: 'Operações', cpf: '333.333.333-33' }];
let pid = 0, gid = 100; const periodos = [], gozos = [];
const somaAno = (i, n) => { const [a, m, d] = i.split('-').map(Number); return new Date(Date.UTC(a + n, m - 1, d)).toISOString().slice(0, 10); };
vinc.forEach(v => { let ini = v.admissao; while (ini <= hoje) { const fim = R.soma(somaAno(ini, 1), -1); periodos.push({ id: ++pid, vinculo_id: v.id, colaborador_id: v.colaborador_id, periodo_inicio: ini, periodo_fim: fim, limite_gozo: somaAno(fim, 1), dias_direito: 30 }); ini = somaAno(ini, 1); } });
const per = (vid, ini) => periodos.find(p => p.vinculo_id === vid && p.periodo_inicio === ini);
const add = (vid, pini, ini, fim, abono, a13, extra) => gozos.push({ id: ++gid, periodo_id: per(vid, pini).id, inicio: ini, fim, dias: R.dif(ini, fim) + 1, abono_dias: abono, adiantamento_13: a13, origem: 'flash', comprovante_em: '2026-11-20', comprovante_anexo_id: null, pago_em: null, valor_pago: null, ...extra });
add(2, '2025-02-01', '2026-12-21', '2027-01-09', 10, true);          // Ana, dentro de 10 dias, pagamento a fazer
add(3, '2025-05-10', '2027-01-04', '2027-01-23', 10, false);         // Bruno, choque com a Ana (mesma equipe)
add(4, '2024-01-10', '2026-12-01', '2026-12-20', 10, false, { pago_em: '2026-11-27', origem: 'manual', comprovante_em: null }); // Leticia em férias hoje
const json = (r, o, c = 200) => { r.statusCode = c; r.setHeader('Content-Type', 'application/json'); r.end(JSON.stringify(o)); };
const painel = () => { const nome = { 7: 'Leticia Fonseca' }; return { ...R.montarPainel({ hoje, vinculos: vinc, periodos, gozos, verCusto: true, nomeGestor: nome }), ver_custo: true }; };
http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]);
  if (u.startsWith('/api/')) {
    let body = ''; q.on('data', d => body += d); q.on('end', () => {
      const b = body ? JSON.parse(body) : {};
      if (u === '/api/auth/me') return json(r, { user: { id: 1, name: 'Teste', email: 't@t', role: 'admin', permissions: {} } });
      if (u === '/api/rh/ferias') return json(r, painel());
      let m;
      if ((m = u.match(/^\/api\/rh\/colaboradores\/(\d+)\/ferias$/))) {
        const v = vinc.find(x => x.colaborador_id === +m[1]); const ps = periodos.filter(p => p.vinculo_id === v.id).reverse();
        return json(r, { ver_custo: true, periodos: ps.map(p => { const x = R.resumoPeriodo(p, gozos.filter(g => g.periodo_id === p.id), hoje); x.gozos = x.gozos.map(g => ({ ...g, estado: R.estadoGozo(g, hoje), pagar_ate: R.soma(g.inicio, -2), custo: R.custoDoGozo(g, v), alertas: R.alertasDoGozo(g, p, hoje) })); return x; }) });
      }
      if (u === '/api/rh/ferias/comprovantes/conferir') {
        return json(r, { itens: b.itens.map(d => { const v = vinc.find(x => x.cpf.replace(/\D/g, '') === d.cpf.replace(/\D/g, '')); if (!v) return R.conferirComprovante(d, [], hoje);
          return R.conferirComprovante(d, [{ vinculo: v, periodos: periodos.filter(p => p.vinculo_id === v.id), gozos: gozos.filter(g => periodos.find(p => p.id === g.periodo_id).vinculo_id === v.id) }], hoje); }) });
      }
      if (u === '/api/rh/ferias/comprovantes/aplicar') { console.log('APLICAR', b.acao, b.dados.nome, b.dados.inicio, 'arquivo?', !!b.arquivo_b64); return json(r, { ok: true, id: 999 }); }
      if (u.startsWith('/api/rh/') ) { console.log(q.method, u, body.slice(0, 200)); return json(r, u.includes('colaboradores') || u.includes('vagas') ? [] : {}); }
      return json(r, u.includes('company') ? {} : []);
    }); return;
  }
  const f = path.join(root, u === '/' ? 'index.html' : u);
  fs.readFile(f, (e, d) => { if (e) { r.statusCode = 404; return r.end('x'); } r.setHeader('Content-Type', mime[path.extname(f)] || 'application/octet-stream'); r.end(d); });
}).listen(8766, () => console.log('mock férias em 8766'));
