-- Marca a los usuarios que deben cambiar su contraseña al entrar.
-- Se activa cuando la contraseña es temporal: el admin de una instalación
-- nueva, un usuario recién creado o uno al que le restablecieron la clave.
-- Se puede ejecutar varias veces.

USE pedal_libre;
GO

IF COL_LENGTH('dbo.usuarios', 'debe_cambiar_clave') IS NULL
  ALTER TABLE dbo.usuarios
    ADD debe_cambiar_clave BIT NOT NULL
        CONSTRAINT DF_usuarios_debe_cambiar DEFAULT (0);
GO
