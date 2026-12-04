-- Usuarios del sistema y su rol.
--   tecnico        -> solo el módulo de registro de órdenes
--   administrador  -> todos los módulos, incluidos reportes y usuarios
-- La contraseña nunca se guarda: solo su hash (scrypt), que genera la API.
-- Se puede ejecutar varias veces: solo crea lo que falta.

USE pedal_libre;
GO

IF OBJECT_ID('dbo.usuarios', 'U') IS NULL
BEGIN
  CREATE TABLE dbo.usuarios (
    id_usuario    INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_usuarios PRIMARY KEY,
    usuario       VARCHAR(30)  NOT NULL CONSTRAINT UQ_usuarios_usuario UNIQUE,
    nombre        VARCHAR(100) NOT NULL,
    rol           VARCHAR(15)  NOT NULL
                  CONSTRAINT CK_usuarios_rol CHECK (rol IN ('tecnico', 'administrador')),
    clave_hash    VARCHAR(200) NOT NULL,
    activo        BIT          NOT NULL CONSTRAINT DF_usuarios_activo DEFAULT (1),
    creado_en     DATETIME2(0) NOT NULL CONSTRAINT DF_usuarios_creado DEFAULT (SYSDATETIME()),
    ultimo_acceso DATETIME2(0) NULL
  );
END;
GO
