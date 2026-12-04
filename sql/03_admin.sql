-- Usuario administrador inicial.
-- Solo se crea si todavía no existe un usuario "admin".
-- Se guarda el hash (scrypt) de la contraseña, nunca la contraseña.
-- Para cambiarla: módulo Usuarios, o  npm run crear-usuario -- admin administrador "Administrador"

USE pedal_libre;
GO

IF NOT EXISTS (SELECT 1 FROM dbo.usuarios WHERE usuario = 'admin')
INSERT INTO dbo.usuarios (usuario, nombre, rol, clave_hash)
VALUES ('admin', 'Administrador', 'administrador',
        'scrypt$16384$8$1$ZtNBKNhXytmv7UTFIQ8+OQ==$722K+06VlOgEq4Ii4dxWOXUO6i8xCAFtz3qZKcS6W/vV4mKOrdmutgo0CEr/J4oowTk88tYQICgxFlA33Piqrw==');
GO
