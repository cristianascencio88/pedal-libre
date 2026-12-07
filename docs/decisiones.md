# Decisiones de diseño

Registro de decisiones ya tomadas, con su porqué, para que las personas (y las
sesiones de Claude) que lleguen después no las deshagan sin querer. Si una decisión
cambia, se anota aquí la nueva y por qué, en vez de borrar la anterior.

---

## 1. Identidad de cada taller (`dbo.taller`) · diciembre 2026

### Contexto

Cada despliegue de Pedal Libre tiene **su propia base de datos** (single-tenant):
dentro de una base todo pertenece a un solo taller.

A futuro habrá un pipeline de ingeniería de datos: un ETL que extrae los datos de
cada taller y los carga en un warehouse con modelo estrella. Con varios talleres,
la orden `9105` puede existir en dos bases distintas, así que cada taller necesita
un id propio para distinguir sus filas.

### Decisiones

1. **El id es un GUID** (`UNIQUEIDENTIFIER` generado con `NEWID()`), no un número
   correlativo. Un correlativo exigiría una "oficina central" que reparta los números;
   un GUID se genera solo en cualquier máquina y en la práctica no se repite.

2. **El id vive en la base de datos, no en el `.env`.** Si se restaura un backup en
   otro servidor, el id viaja con los datos. Si estuviera en el `.env`, el taller
   "cambiaría de identidad" al mover la base.

3. **Tabla de una sola fila.** La llave primaria es la columna `fila`, con
   `DEFAULT 1` y `CHECK (fila = 1)`: la llave impide repetir el 1 y el CHECK impide
   cualquier otro valor, así que es imposible insertar una segunda fila.

4. **Sin llaves foráneas ni `id_taller` en las demás tablas.** Dentro de una base
   siempre sería el mismo valor: pura redundancia. La relación se arma en el ETL:
   el extractor lee `id_taller` y lo pega a cada fila **al extraer**. En el warehouse
   la llave de una orden será `(id_taller, id_orden)`.

5. **El id nunca se edita.** Nombre y ciudad sí, solo el administrador.
   La API rechaza cualquier intento de enviar `id_taller`.

### Dónde está

| Pieza | Archivo |
|---|---|
| Tabla y fila inicial (idempotente) | `sql/04_identidad_taller.sql` |
| `GET /api/taller` (todos) y `PATCH /api/taller` (administrador) | `server/src/rutas/taller.js` |
| Nombre en la factura | `js/facturas.js` |
| Formulario "Datos del taller" | módulo Usuarios (`index.html`, `js/usuarios.js`) |
| Pruebas | `server/test/api.test.js` → "Identidad del taller" |

### Consecuencias

- Al restaurar un backup, el taller conserva su id. **No copies una base para montar
  un taller nuevo**: los dos quedarían con el mismo id. Un taller nuevo debe nacer de
  una base vacía (`deploy.sh` o `npm run setup`).
- `ciudad` empieza en `NULL` ("sin dato"): el script corre igual en todas las
  instalaciones y no debe inventar una ciudad. El administrador la llena desde la app.
