// Propósito: GET /api/viaticos/config levava ~32 s porque, com a ANP fora do ar, tentava baixar a planilha (até 12 tentativas de 15 s) A CADA chamada
//            (a falha não grava "atualizado_em", então o cache seguia vencido). Agora: (1) após uma falha, só tenta de novo depois de 6 h (usa updated_at);
//            (2) a rota espera no máximo 4 s pela atualização e responde com o último preço conhecido. O botão manual (forçar) não muda.
// Entradas: api/index.js. Saídas: o mesmo arquivo alterado. Execução: node scripts/2026-12-11_viaticos_config_anp_rapido.js (raiz do repo)
const fs = require('fs');
const f = 'api/index.js';
let s = fs.readFileSync(f, 'utf8'); const crlf = s.includes('\r\n'); s = s.replace(/\r\n/g, '\n');
const troca = (a, b) => { if (!s.includes(a)) throw new Error('trecho não encontrado: ' + a.slice(0, 60)); s = s.replace(a, () => b); };
troca("  if (!forcar && !stale) return cfg;\n",
  "  if (!forcar && !stale) return cfg;\n" +
  "  // última tentativa automática falhou há pouco: não insiste (cada tentativa pode levar dezenas de segundos com a ANP fora do ar)\n" +
  "  if (!forcar && cfg.combustivel_anp_erro && cfg.updated_at && Date.now() - new Date(cfg.updated_at).getTime() < ANP_RETENTAR_APOS_FALHA_H * 3600000) return cfg;\n");
troca("const ANP_REFRESH_DIAS = 3;", "const ANP_RETENTAR_APOS_FALHA_H = 6; // após falha automática, só tenta de novo depois disso\nconst ANP_REFRESH_DIAS = 3;");
troca("  const cfg = await atualizarPrecoANPSeNecessario(false);\n  res.json({\n    preco_combustivel_litro",
  "  // espera no máx. 4 s pela atualização da ANP; passou disso, responde com o último valor conhecido (a tela de viáticos não pode travar por causa do site da ANP)\n" +
  "  const cfg = (await Promise.race([atualizarPrecoANPSeNecessario(false).catch(() => null), new Promise(r => setTimeout(() => r(null), 4000))]))\n" +
  "    || (await query('SELECT * FROM erp_viaticos_config WHERE id=1'))[0] || {};\n  res.json({\n    preco_combustivel_litro");
fs.writeFileSync(f, crlf ? s.replace(/\n/g, '\r\n') : s);
console.log('ok');
