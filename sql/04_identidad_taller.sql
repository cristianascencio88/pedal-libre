-- Identidad del taller: un id único (GUID) por cada instalación de Pedal Libre.
-- Sirve para que el ETL distinga los datos de cada taller en el warehouse
-- (la orden 9105 puede existir en dos talleres distintos).
-- La tabla tiene UNA SOLA FILA y el id nunca se edita. Ver docs/decisiones.md.
-- Se puede ejecutar varias veces.

USE pedal_libre;
GO

-- 1) La tabla: solo se crea si todavía no existe
IF OBJECT_ID('dbo.taller', 'U') IS NULL
  CREATE TABLE dbo.taller (
    fila      TINYINT          NOT NULL
              CONSTRAINT DF_taller_fila DEFAULT (1)
              CONSTRAINT PK_taller PRIMARY KEY
              CONSTRAINT CK_taller_una_fila CHECK (fila = 1),
    id_taller UNIQUEIDENTIFIER NOT NULL
              CONSTRAINT DF_taller_id DEFAULT (NEWID()),
    nombre    VARCHAR(100)     NOT NULL,
    ciudad    VARCHAR(60)      NULL,
    creado_en DATETIME2(0)     NOT NULL
              CONSTRAINT DF_taller_creado DEFAULT (SYSDATETIME())
  );
GO

-- 2) La única fila: solo se inserta si la tabla está vacía.
--    fila, id_taller y creado_en se llenan solos con sus DEFAULT.
IF NOT EXISTS (SELECT 1 FROM dbo.taller)
  INSERT INTO dbo.taller (nombre) VALUES ('Pedal Libre');
GO