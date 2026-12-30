-- Horário oficial da auditoria continua sendo o recebimento pelo servidor.
ALTER TABLE auditoria ADD COLUMN evento_offline_id uuid;
ALTER TABLE auditoria ADD COLUMN dispositivo_offline text;
ALTER TABLE auditoria ADD COLUMN ocorrido_dispositivo_em timestamptz;
ALTER TABLE auditoria ADD CONSTRAINT uq_auditoria_evento_offline
    UNIQUE (empresa_id, usuario_id, dispositivo_offline, evento_offline_id);
