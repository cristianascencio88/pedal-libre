# Pedal Libre · Taller de bicicletas

Aplicación web local: un servidor Node.js (Express) sirve el front y la API,
y la API guarda todo en SQL Server (base `pedal_libre`).

```
Navegador ──► http://localhost:3000 ──► API Express ──► SQL Server (.\SQLEXPRESS / pedal_libre)
```

## Con Docker (recomendado para otra máquina)

Todo empaquetado: SQL Server + aplicación, con la base vacía y solo el usuario `admin`.
Guía paso a paso: **[INSTALACION.md](INSTALACION.md)**.

```powershell
Copy-Item .env.example .env   # y cambia las claves
docker compose up -d --build  # → http://localhost:3000
```

## Sin Docker (SQL Server instalado en Windows)

### Requisitos

- SQL Server con la base `pedal_libre` (ya existe en `.\SQLEXPRESS`).
- ODBC Driver 18 for SQL Server (ya instalado).
- Node.js 22 o superior: `winget install OpenJS.NodeJS.LTS`

### Primera vez

```powershell
cd server
npm install
npm run setup     # crea la tabla usuarios y los usuarios iniciales
```

`npm run setup` muestra **una sola vez** las contraseñas aleatorias de `admin` y `tecnico`. Guárdalas.

### Encender el servidor

- Doble clic en `iniciar-servidor.bat`, o
- `cd server` y `npm start` (o `npm run dev` para que se reinicie al guardar cambios).

Abre http://localhost:3000 e inicia sesión.

## Roles

| Rol | Módulos |
|---|---|
| `tecnico` | Registro de servicio (registrar órdenes) |
| `administrador` | Registro, Pedidos y facturas, Reportes y Usuarios |

Los permisos se aplican **en la API**, no solo en el menú: un técnico que llame
directamente a `/api/usuarios` o a `/api/ordenes/:id/aprobar` recibe 403, y
`/api/datos` solo le entrega catálogos y órdenes abiertas (sin precios cobrados ni historial).
La lista de módulos por rol está en `server/src/config.js` (`modulosPorRol`).

Si se pierde la contraseña del administrador:

```powershell
cd server
npm run crear-usuario -- admin administrador "Administrador"
```

## API

| Método y ruta | Rol | Qué hace |
|---|---|---|
| `POST /api/auth/login` | — | `{ usuario, clave }` → abre sesión (cookie httpOnly) |
| `POST /api/auth/logout` | — | Cierra la sesión |
| `GET /api/auth/yo` | cualquiera | Usuario actual y sus módulos |
| `GET /api/datos` | cualquiera | Tablas para el front (recortadas para el técnico) |
| `POST /api/ordenes` | cualquiera | Registra cliente/bici si hacen falta, la orden y su detalle |
| `PATCH /api/ordenes/:id/aprobar` | administrador | En diagnóstico → En reparación |
| `PATCH /api/ordenes/:id/entregar` | administrador | En reparación → Entregada |
| `GET /api/usuarios` | administrador | Lista de usuarios |
| `POST /api/usuarios` | administrador | `{ usuario, nombre, rol, clave }` |
| `PATCH /api/usuarios/:id` | administrador | `{ nombre?, rol?, activo?, clave? }` |
| `GET /api/salud` | — | Comprueba API y base de datos |

Reglas que respeta la API:

- El front **no envía precios**: el servidor copia `precio_unitario` a `precio_cobrado`.
- El stock lo descuenta el trigger `trg_detalle_stock`; la API solo verifica antes que alcance.
- Todo el registro de una orden va en una transacción: si algo falla, no queda nada a medias.
- Las llaves no son IDENTITY: la API calcula el siguiente id con bloqueo para evitar choques.

## Configuración (`server/.env`)

Copia `server/.env.example` a `server/.env`. Por defecto la conexión usa
**autenticación de Windows** (tu usuario de Windows debe tener acceso a la base).
Para abrir el sistema a otros equipos del taller, pon `HOST=0.0.0.0` y entra con la IP del equipo.

## Archivos

```
index.html              Aplicación (cuatro módulos)
login.html              Inicio de sesión
css/estilos.css         Diseño
js/api.js               Único archivo que habla con la API (fetch)
js/comun.js             Funciones compartidas y sesión
js/registro.js          Módulo 1 · registro de servicio
js/facturas.js          Módulo 2 · pedidos y facturas
js/reportes.js          Módulo 3 · reportes
js/usuarios.js          Módulo 4 · usuarios
js/app.js               Arranque, sesión y navegación por rol
js/login.js             Pantalla de login
sql/00_esquema.sql      Tablas, reglas y trigger (sin datos)
sql/01_usuarios.sql     Tabla usuarios
sql/02_celular_bigint.sql  clientes.celular de INT a BIGINT
sql/03_admin.sql        Usuario admin inicial
server/server.js        Servidor web + API
server/src/config.js    Configuración y módulos por rol
server/src/db.js        Conexión a SQL Server
server/src/seguridad.js Contraseñas (scrypt), sesión (JWT) y roles
server/src/rutas/       auth, datos, ordenes, usuarios
server/scripts/         setup y crear-usuario
iniciar-servidor.bat    Enciende todo con doble clic
Dockerfile              Imagen de la aplicación
docker-compose.yml      SQL Server + aplicación
.env.example            Claves para docker compose (copiar a .env)
INSTALACION.md          Guía para otra máquina
```
