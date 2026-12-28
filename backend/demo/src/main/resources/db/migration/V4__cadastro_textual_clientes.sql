ALTER TABLE clientes
    ADD COLUMN IF NOT EXISTS dados_tecnicos_cifrados TEXT,
    ADD COLUMN IF NOT EXISTS dados_tecnicos_atualizado_em TIMESTAMPTZ;