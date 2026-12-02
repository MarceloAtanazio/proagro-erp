
## 2026-12-02 — Relatórios Gerenciais: Business Plan e meta de 8%
- Solicitante: Marcelo Argolo (ter a análise da meta do BP em todas as páginas).
- Ação: nos Relatórios Gerenciais (visual Novo), logo abaixo dos KPIs, entram dois cartões lidos de /api/budgets/:ano/bp: "Vendas previstas no Business Plan" (botão leva ao Orçamento Anual do ano) e "Custos e despesas sobre o BP" (total de custos e despesas do relatório, no mesmo período/regime dos KPIs, ÷ BP; medidor com marca da meta, folga até o teto, orçado em % do BP e projeção do ano quando o ano está em curso). Novo ponto de atenção quando fica acima da meta (ou até 10% acima).
- Arquivos: public/tema-relatorios.js, public/tema-relatorios.css, scripts/2026-12-02_relatorio_bp.js, scripts/2026-12-02_mock_relatorio_bp.js (mock de teste). Sem mudança de banco/API.
- Teste local com API simulada (BP dentro e acima da meta). Observação: o % usa todos os custos/despesas do DRE (inclui tributos, investimentos e financeiro negativo), pode divergir levemente do total de despesas do Orçamento Anual.
- Pendente: informar o BP de 2026/2027.
