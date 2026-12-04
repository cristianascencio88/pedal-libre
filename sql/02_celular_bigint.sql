-- clientes.celular pasa de INT a BIGINT.
-- INT llega solo hasta 2147483647: un celular de 10 dígitos (3001234567) no cabe.
-- BIGINT admite hasta 18 dígitos completos y sigue siendo numérico.
-- El índice único IX_clientes impide cambiar el tipo, así que se quita y se vuelve a crear.
-- Se puede ejecutar varias veces: si ya es BIGINT no hace nada.

USE pedal_libre;
GO

IF EXISTS (
  SELECT 1 FROM sys.columns
  WHERE object_id = OBJECT_ID('dbo.clientes') AND name = 'celular'
    AND system_type_id = TYPE_ID('int')
)
BEGIN
  SET XACT_ABORT ON;
  BEGIN TRANSACTION;

  DROP INDEX IX_clientes ON dbo.clientes;
  ALTER TABLE dbo.clientes ALTER COLUMN celular BIGINT NOT NULL;
  CREATE UNIQUE NONCLUSTERED INDEX IX_clientes ON dbo.clientes (celular);

  COMMIT;
END;
GO
