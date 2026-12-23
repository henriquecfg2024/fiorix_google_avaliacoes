-- =============================================================================
-- FIORIX Connector — Permissões Estritamente SOMENTE LEITURA (Notas Devolutivas)
-- Banco alvo: WEBRI em SRVSQL (10.0.0.25)
-- Login alvo: [fiorix_connector]
--
-- Finalidade: Permitir a leitura somente leitura (READ UNCOMMITTED,
-- WITH (NOLOCK), LOCK_TIMEOUT 2000) das Notas Devolutivas emitidas no WebRI
-- para aprendizado contínuo anonimizado (LGPD) no Acervo 7º RI do FIORIX.
--
-- Zero permissões de INSERT/UPDATE/DELETE/EXECUTE.
-- =============================================================================

USE [WEBRI];
GO

GRANT SELECT ON [dbo].[tblWRIAndamentos] TO [fiorix_connector];
GRANT SELECT ON [dbo].[tblWRIVersoesDevolucao] TO [fiorix_connector];
GO

-- Rollback (caso deseje revogar):
-- USE [WEBRI];
-- GO
-- REVOKE SELECT ON [dbo].[tblWRIVersoesDevolucao] FROM [fiorix_connector];
-- REVOKE SELECT ON [dbo].[tblWRIAndamentos] FROM [fiorix_connector];
-- GO
