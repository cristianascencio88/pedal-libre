# Instalar Pedal Libre en otra máquina (Docker)

Esta guía deja el sistema funcionando en un equipo nuevo con **dos contenedores**:

| Contenedor | Qué es |
|---|---|
| `pedal-libre-db` | SQL Server 2025 Express con la base `pedal_libre` |
| `pedal-libre-app` | La aplicación (pantallas + API) en http://localhost:3000 |

La base de datos arranca **vacía**: tiene todas las tablas, reglas y el trigger de stock,
pero sin clientes, mecánicos, repuestos ni órdenes. El único usuario es **`admin`**.

---

## 1. Requisitos

- Windows 10/11 (64 bits), macOS o Linux.
- Mínimo **4 GB de RAM** libres (SQL Server pide 2 GB).
- **Git** y **Docker Desktop**.

En Windows, desde PowerShell **como administrador**:

```powershell
winget install Git.Git
winget install Docker.DockerDesktop
wsl --install --no-distribution
```

**Reinicia Windows**, abre Docker Desktop y espera a que diga *Engine running*.

Comprueba en una terminal nueva:

```powershell
git --version
docker --version
docker compose version
```

> Si Docker dice que la virtualización está desactivada, actívala en la BIOS/UEFI
> (opción *SVM* en AMD o *Intel VT-x* en Intel).

## 2. Clonar el repositorio (rama `dev`)

```powershell
cd $HOME\Documents
git clone --branch dev https://github.com/cristianascencio88/pedal-libre.git pedal-libre
cd pedal-libre
```

## 3. Crear el archivo `.env`

El archivo `.env` guarda las claves y **no está en el repositorio**: hay que crearlo en cada máquina.

```powershell
Copy-Item .env.example .env
notepad .env
```

Cambia estos dos valores:

| Variable | Qué poner |
|---|---|
| `MSSQL_SA_PASSWORD` | Clave del usuario `sa` de SQL Server. Mínimo 8 caracteres con mayúsculas, minúsculas, números y un símbolo (ej.: `Taller-Pedal-2026!`). |
| `JWT_SECRETO` | Un texto largo y aleatorio. Genéralo con: `[guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N')` |

> Si la clave de `sa` no cumple la complejidad, SQL Server no arranca.

## 4. Encender los contenedores

```powershell
docker compose up -d --build
```

La primera vez tarda unos minutos (descarga SQL Server y construye la aplicación).
Revisa el estado:

```powershell
docker compose ps
```

Espera a que los dos digan `healthy`. Para ver qué está haciendo la aplicación:

```powershell
docker compose logs -f app
```

Debes ver algo así:

```
[ok] Base de datos disponible.
[ok] 00_esquema.sql
[ok] 01_usuarios.sql
[ok] 02_celular_bigint.sql
[ok] 03_cambio_clave.sql

[admin] Instalación nueva: se creó el usuario "admin".
[admin-temporal] usuario=admin clave=Xy7kP2mQa9Rt
[admin] Es una contraseña TEMPORAL: el sistema pedirá cambiarla en el primer login.

[ok] Conectado a SQL Server: db / pedal_libre (login SQL)
[ok] Pedal Libre en http://localhost:3000
```

## 5. Entrar

Abre **http://localhost:3000**

- Usuario: **`admin`**
- Contraseña: la **temporal aleatoria** que generó esta instalación. Está en la línea
  `[admin-temporal]` del registro de la app (paso 4):

  ```powershell
  docker compose logs app | Select-String admin-temporal
  ```

  Si desplegaste con `scripts/deploy.sh` (Ubuntu / AWS), el script la muestra en un recuadro al terminar.

Al entrar, el sistema **obliga a cambiarla** antes de mostrar cualquier módulo.
Cada instalación nueva genera una contraseña distinta; volver a desplegar sobre la misma base **no** la cambia.

## 6. Cargar los datos iniciales

Como la base arranca vacía, antes de registrar órdenes hay que cargar **mecánicos** y **repuestos/servicios**.
Se hace desde la app, entrando como **administrador** (estos módulos no los ve el mecánico):

1. **Mecánicos** → escribe nombre y apellido → *Agregar mecánico*.
2. **Ítems de servicio** → agrégalos uno a uno, o súbelos todos desde un **CSV**:
   - Pulsa *Descargar plantilla*, llénala en Excel y guárdala como **CSV UTF-8**.
   - Primera fila: `nombre;referencia;descripcion;tipo;precio_unitario;cantidad_stock`
   - `tipo`: `Repuestos` o `Mano de Obra`. `precio_unitario`: pesos enteros.
     `cantidad_stock`: obligatoria en repuestos, **vacía** en mano de obra.
   - Si una fila tiene un error no se carga ninguna, y la app dice en qué línea está.

Ejemplo de CSV:

```
nombre;referencia;descripcion;tipo;precio_unitario;cantidad_stock
Neumático rin 29;R-01;Neumático rin 29;Repuestos;18000;10
Mano de obra general;MO-01;Revisión y montaje;Mano de Obra;25000;
```

Un mecánico o un ítem que ya aparece en órdenes no se puede eliminar (las facturas lo necesitan).

Luego crea los usuarios mecánicos desde el módulo **Usuarios**. Su contraseña inicial es temporal:
cada mecánico la cambia en su primer login.

## 7. Uso diario

| Acción | Comando |
|---|---|
| Apagar | `docker compose stop` |
| Encender | `docker compose start` |
| Ver registros | `docker compose logs -f app` |
| Actualizar a la última versión de `dev` | `git pull` y luego `docker compose up -d --build` |
| Copia de seguridad de la base | ver abajo |

Los datos viven en el volumen `pedal-libre-datos`: **no se pierden** al apagar, reiniciar o reconstruir.

> ⚠️ `docker compose down -v` **borra el volumen y todos los datos**. No uses `-v` salvo que quieras empezar de cero.

### Copia de seguridad

```powershell
docker exec pedal-libre-db mkdir -p /var/opt/mssql/backup
docker exec pedal-libre-db /opt/mssql-tools18/bin/sqlcmd -C -S localhost -U sa -P "<clave sa>" `
  -Q "BACKUP DATABASE pedal_libre TO DISK = '/var/opt/mssql/backup/pedal_libre.bak' WITH INIT"
docker cp pedal-libre-db:/var/opt/mssql/backup/pedal_libre.bak .
```

## 8. Problemas comunes

| Síntoma | Solución |
|---|---|
| `Falta MSSQL_SA_PASSWORD en .env` | No creaste el `.env` (paso 3). |
| `pedal-libre-db` se reinicia sin parar | La clave de `sa` no cumple la complejidad, o hay menos de 2 GB de RAM. Revisa `docker compose logs db`. |
| `port is already allocated` en el 3000 | Cambia `PUERTO=3001` en `.env` y entra por http://localhost:3001 |
| Se olvidó la contraseña de `admin` | `docker compose exec app node scripts/crear-usuario.js admin administrador "Administrador"` → muestra una contraseña temporal nueva que deberá cambiar al entrar. |
| Un mecánico olvidó su contraseña | Módulo **Usuarios** → *Contraseñas de los mecánicos* → *Generar contraseña temporal*. |
| Abrir desde otros equipos de la red | Entra con `http://<IP-de-este-equipo>:3000` y permite el puerto 3000 en el firewall de Windows. |
