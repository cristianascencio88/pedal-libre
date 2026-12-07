-- Conecta usuarios con mecánicos y guarda quién registró cada orden.
--   usuarios.id_mecanico   -> qué mecánico es este usuario (NULL si no repara: admin, mostrador)
--   ordenes.registrada_por -> qué usuario registró la orden (NULL en las órdenes viejas)
--   mecanicos.activo       -> retirar a un mecánico sin borrarlo de la historia
-- Se puede ejecutar varias veces: solo crea lo que falta.

USE pedal_libre;
GO

-- 1. Enlace usuario -> mecánico (opcional)
IF COL_LENGTH('dbo.usuarios', 'id_mecanico') IS NULL
  ALTER TABLE dbo.usuarios
    ADD id_mecanico INT NULL
        CONSTRAINT FK_usuarios_mecanicos REFERENCES dbo.mecanicos (id_mecanico);
GO

-- 2. Un mecánico solo puede estar enlazado a un usuario
IF NOT EXISTS (SELECT 1 FROM sys.indexes
               WHERE name = 'UX_usuarios_mecanico' AND object_id = OBJECT_ID('dbo.usuarios'))
  CREATE UNIQUE NONCLUSTERED INDEX UX_usuarios_mecanico
    ON dbo.usuarios (id_mecanico)
    WHERE id_mecanico IS NOT NULL;
GO

-- 3. Quién registró la orden
IF COL_LENGTH('dbo.ordenes', 'registrada_por') IS NULL
  ALTER TABLE dbo.ordenes
    ADD registrada_por INT NULL
        CONSTRAINT FK_ordenes_usuarios REFERENCES dbo.usuarios (id_usuario);
GO

-- 4. Mecánico activo o retirado
IF COL_LENGTH('dbo.mecanicos', 'activo') IS NULL
  ALTER TABLE dbo.mecanicos
    ADD activo BIT NOT NULL
        CONSTRAINT DF_mecanicos_activo DEFAULT (1);
GO