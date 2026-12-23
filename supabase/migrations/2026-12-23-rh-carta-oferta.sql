-- Carta oferta parametrizada por vaga (RH › Vagas › Carta oferta): textos e condições que entram na carta emitida no card da etapa "Carta Oferta".
-- Estrutura (jsonb, chaves opcionais): sobre_empresa, cargo_titulo, departamento, atribuicoes, tipo_vinculo, jornada, remuneracao_fixa,
-- remuneracao_variavel, periodo_experiencia, beneficios, validade_dias, assinante_nome, assinante_cargo, observacoes.
-- Mudança aditiva e reversível (DROP COLUMN); sem impacto nos dados existentes.
ALTER TABLE erp_rh_vagas ADD COLUMN IF NOT EXISTS carta_oferta jsonb;
