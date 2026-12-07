# Versiones de Pedal Libre

La versión que está corriendo se ve en la esquina inferior derecha de la app
(por ejemplo `v1.0.0 · 65cc7e1`): el número de versión y el commit de git.

## Cómo se numera (MAYOR.MENOR.PARCHE)

| Sube | Cuándo | Ejemplo |
|---|---|---|
| **PARCHE** | Se arregla algo sin agregar funciones | 1.0.0 → 1.0.1 |
| **MENOR** | Se agrega algo nuevo y lo anterior sigue funcionando | 1.0.1 → 1.1.0 |
| **MAYOR** | Un cambio que obliga a hacer algo distinto (p. ej. migrar datos a mano) | 1.1.0 → 2.0.0 |

## Cómo sacar una versión nueva

1. En la rama feature, dentro de `server/`:
   `npm.cmd version minor --no-git-tag-version` (o `patch` / `major`).
   Cambia el número en `package.json` y `package-lock.json`.
2. Anota abajo, arriba de todo, qué trae la versión.
3. Commit, PR y merge a dev como siempre.
4. Opcional, ya en dev: marca el commit con una etiqueta, `git tag v1.1.0` y `git push origin v1.1.0`.

El commit se agrega solo: en Windows lo lee de git; en Docker lo pasa `deploy.sh`
o el pipeline de GitHub Actions al construir la imagen.

---

## 1.0.0 · 2026-12-07

Primera versión numerada. Incluye todo lo construido hasta hoy:

- Registro de órdenes, pedidos y facturas, reportes.
- Usuarios con roles **Mecánico** (solo registro de órdenes) y **Administrador** (todo).
- Contraseña temporal aleatoria para el admin en cada despliegue y cambio obligatorio en el primer login.
- Gestión de usuarios y restablecimiento de contraseñas de los mecánicos.
- Catálogos de mecánicos e ítems de servicio, con carga de ítems por CSV (solo administrador).
- Contenedores Docker (app + SQL Server) y `deploy.sh`.
- Versión visible en la esquina de la UI.
