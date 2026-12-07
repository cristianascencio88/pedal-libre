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
npm run setup     # crea las tablas y, si no hay administrador, el usuario admin
```

`npm run setup` muestra **una sola vez** la contraseña temporal aleatoria de `admin`
(línea `[admin-temporal]`). Al entrar, el sistema obliga a cambiarla.

### Encender el servidor

- Doble clic en `iniciar-servidor.bat`, o
- `cd server` y `npm start` (o `npm run dev` para que se reinicie al guardar cambios).

Abre http://localhost:3000 e inicia sesión.

## Roles

| Rol | Módulos |
|---|---|
| Mecánico (`tecnico` en la base) | Registro de servicio (registrar órdenes) |
| Administrador (`administrador`) | Registro, Pedidos y facturas, Reportes, Mecánicos, Ítems de servicio y Usuarios |

Los permisos se aplican **en la API**, no solo en el menú: un mecánico que llame
directamente a `/api/usuarios` o a `/api/ordenes/:id/aprobar` recibe 403, y
`/api/datos` solo le entrega catálogos y órdenes abiertas (sin precios cobrados ni historial).
La lista de módulos por rol está en `server/src/config.js` (`modulosPorRol`).

## Catálogos (solo administrador)

- **Mecánicos:** agregar, editar y eliminar. Un mecánico con órdenes no se elimina (`ordenes.id_mecanico`).
- **Ítems de servicio:** repuestos y mano de obra. Respeta las reglas de la base: tipo `Repuestos` o
  `Mano de Obra`, stock solo en repuestos y nunca negativo, referencia sin repetir. Un ítem usado en
  órdenes no se elimina ni cambia de tipo; cambiar su precio no altera el `precio_cobrado` de órdenes viejas.
- **Carga por CSV** (`POST /api/items/importar`): UTF-8, separado por `;` o `,`, encabezado
  `nombre;referencia;descripcion;tipo;precio_unitario;cantidad_stock`, máximo 1000 filas, todo o nada.

## Contraseñas

- **Instalación nueva:** se crea `admin` con una contraseña **aleatoria y temporal**. Con Docker aparece en
  `docker compose logs app`; con `scripts/deploy.sh` se muestra en un recuadro al terminar.
- **Contraseña temporal = cambio obligatorio.** Mientras no la cambie, el usuario solo ve la pantalla
  *Cambiar contraseña*: la API responde `403 DEBE_CAMBIAR_CLAVE` a todo lo demás.
- Son temporales: la del admin en una instalación nueva, la inicial de cada usuario creado y
  toda contraseña restablecida por el administrador.
- **Contraseñas de los mecánicos:** en el módulo Usuarios, el administrador genera una contraseña
  temporal para un mecánico. La anterior deja de servir y su sesión abierta queda bloqueada.
- Cada usuario cambia la suya con el botón **Contraseña** de la barra superior.
- Reglas: mínimo 8 caracteres, con letras y números.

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
| `GET /api/taller` | cualquiera | Identidad del taller → `{ id_taller, nombre, ciudad }` |
| `PATCH /api/taller` | administrador | `{ nombre?, ciudad? }`: el `id_taller` no se puede cambiar |
| `GET /api/datos` | cualquiera | Tablas para el front (recortadas para el mecánico) |
| `POST /api/ordenes` | cualquiera | Registra cliente/bici si hacen falta, la orden y su detalle |
| `PATCH /api/ordenes/:id/aprobar` | administrador | En diagnóstico → En reparación |
| `PATCH /api/ordenes/:id/entregar` | administrador | En reparación → Entregada |
| `GET /api/usuarios` | administrador | Lista de usuarios |
| `POST /api/usuarios` | administrador | `{ usuario, nombre, rol, clave }` |
| `PATCH /api/usuarios/:id` | administrador | `{ nombre?, rol?, activo?, clave? }` |
| `GET/POST /api/mecanicos`, `PATCH/DELETE /api/mecanicos/:id` | administrador | Catálogo de mecánicos |
| `GET/POST /api/items`, `PATCH/DELETE /api/items/:id` | administrador | Catálogo de ítems de servicio |
| `POST /api/items/importar` | administrador | `{ csv }`: carga masiva de ítems, todo o nada |
| `POST /api/usuarios/:id/restablecer-clave` | administrador | Genera una contraseña temporal → `{ usuario, clave_temporal }` |
| `POST /api/auth/cambiar-clave` | cualquiera | `{ clave_actual, clave_nueva }`: cambia la propia |
| `GET /api/salud` | — | Comprueba API y base de datos |
| `GET /api/version` | — | Versión que está corriendo → `{ numero, commit }` (se ve en la esquina de la UI) |

Reglas que respeta la API:

- El front **no envía precios**: el servidor copia `precio_unitario` a `precio_cobrado`.
- El stock lo descuenta el trigger `trg_detalle_stock`; la API solo verifica antes que alcance.
- Todo el registro de una orden va en una transacción: si algo falla, no queda nada a medias.
- Las llaves no son IDENTITY: la API calcula el siguiente id con bloqueo para evitar choques.

## Versiones

La esquina inferior derecha muestra la versión (`v1.0.0 · 65cc7e1`). Si después de
actualizar sigue saliendo la anterior, falta reiniciar el servidor. Cómo sacar una versión
nueva: [CHANGELOG.md](CHANGELOG.md).

## Identidad del taller

Cada instalación tiene un id propio (GUID) en la tabla `taller`, de una sola fila, que
nunca cambia: sirve para distinguir los datos de cada taller en un futuro warehouse.
Nombre y ciudad los edita el administrador en **Usuarios → Datos del taller**, y el
nombre sale en la factura. El porqué de cada decisión: [docs/decisiones.md](docs/decisiones.md).

## Pruebas

```powershell
cd server
npm test
```

Crean una base temporal `pedal_libre_test_*` en el SQL Server configurado, la preparan con el mismo
script del despliegue, prueban la API (contraseña aleatoria, cambio obligatorio, gestión de
contraseñas, roles y órdenes) y la borran al final. Nunca tocan la base `pedal_libre`.

## Configuración (`server/.env`)

Copia `server/.env.example` a `server/.env`. Por defecto la conexión usa
**autenticación de Windows** (tu usuario de Windows debe tener acceso a la base).
Para abrir el sistema a otros equipos del taller, pon `HOST=0.0.0.0` y entra con la IP del equipo.

## Archivos

```
index.html              Aplicación (cuatro módulos)
login.html              Inicio de sesión
cambiar-clave.html      Cambio de contraseña (obligatorio si es temporal)
css/estilos.css         Diseño
js/api.js               Único archivo que habla con la API (fetch)
js/comun.js             Funciones compartidas y sesión
js/registro.js          Módulo 1 · registro de servicio
js/facturas.js          Módulo 2 · pedidos y facturas
js/reportes.js          Módulo 3 · reportes
js/mecanicos.js         Catálogo de mecánicos (administrador)
js/items.js             Catálogo de ítems y carga CSV (administrador)
js/usuarios.js          Módulo 4 · usuarios
js/app.js               Arranque, sesión y navegación por rol
js/login.js             Pantalla de login
sql/00_esquema.sql      Tablas, reglas y trigger (sin datos)
sql/01_usuarios.sql     Tabla usuarios
sql/02_celular_bigint.sql  clientes.celular de INT a BIGINT
sql/03_cambio_clave.sql Marca de contraseña temporal (debe_cambiar_clave)
server/server.js        Servidor web + API
server/src/config.js    Configuración y módulos por rol
server/src/db.js        Conexión a SQL Server
server/src/seguridad.js Contraseñas (scrypt), sesión (JWT) y roles
server/src/rutas/       auth, datos, ordenes, usuarios, mecanicos, items
server/src/csv.js       Lector de CSV
server/scripts/         setup y crear-usuario
server/test/            Pruebas (npm test)
scripts/deploy.sh       Despliegue en Ubuntu/AWS; muestra la contraseña temporal del admin
iniciar-servidor.bat    Enciende todo con doble clic
Dockerfile              Imagen de la aplicación
docker-compose.yml      SQL Server + aplicación
.env.example            Claves para docker compose (copiar a .env)
INSTALACION.md          Guía para otra máquina
```
