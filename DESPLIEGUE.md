# Despliegue automático en AWS

Cada vez que haces `push` a **dev** o **uat**:

```
git push
   │
   ▼
GitHub Actions ── construye la imagen ──► ghcr.io/cristianascencio88/pedal-libre:dev
   │                                                  │
   └── le avisa al servidor de AWS (SSM) ──► baja la imagen nueva y reinicia
```

El servidor no construye nada: solo baja la imagen ya lista. Las claves (`.env`)
y los datos (volumen de SQL Server) se quedan en el servidor y nunca viajan en la imagen.

| Archivo | Para qué |
|---|---|
| `.github/workflows/publicar.yml` | Publica la imagen y avisa a AWS |
| `docker-compose.prod.yml` | Igual que `docker-compose.yml`, pero usa la imagen publicada |
| `scripts/deploy.sh` | Instala y actualiza. Con `MODO=imagen` baja la imagen en vez de construirla |

La configuración se hace **una sola vez**, en cuatro partes.

---

## 1. Publicar la imagen (GitHub)

1. Haz `push` a **dev**. En la pestaña **Actions** del repo verás **Publicar y desplegar**.
   El trabajo *Desplegar en AWS* aparece omitido: aún no lo activas.
2. La primera vez, el paquete queda **privado**. Hazlo público para que el servidor lo baje sin clave:
   tu perfil de GitHub → **Packages** → **pedal-libre** → **Package settings** →
   **Change visibility** → **Public**.
3. Pruébalo desde cualquier máquina con Docker:
   ```bash
   docker pull ghcr.io/cristianascencio88/pedal-libre:dev
   ```

## 2. Crear el servidor (AWS)

### 2.1 Permiso para que AWS pueda manejar el servidor
**IAM → Roles → Create role**
- *Trusted entity*: **AWS service → EC2**
- *Permissions*: **AmazonSSMManagedInstanceCore**
- *Nombre*: `pedal-libre-ec2`

### 2.2 Lanzar la instancia
**EC2 → Launch instance**

| Opción | Valor | Por qué |
|---|---|---|
| Name | `pedal-libre-dev` | |
| AMI | **Ubuntu Server 24.04 LTS, 64-bit (x86)** | SQL Server no funciona en ARM (Graviton) |
| Instance type | **t3.medium** (4 GB) | La capa gratuita (1 GB) no alcanza para SQL Server |
| Key pair | Crea una y guarda el `.pem` | Por si necesitas SSH |
| Security group | **TCP 3000** con origen **My IP** | Solo tú abres la app. No hace falta abrir el 22: se entra con Session Manager |
| Storage | 20 GB | Las imágenes de Docker pesan |
| Advanced → IAM instance profile | `pedal-libre-ec2` | Sin esto, GitHub no puede actualizarlo |
| Tags | `App` = `pedal-libre` y `Entorno` = `dev` | Así GitHub sabe a qué servidor avisar |

En **Advanced details → User data** pega esto (se ejecuta solo la primera vez que enciende):

```bash
#!/bin/bash
export HOME=/root
curl -fsSL https://raw.githubusercontent.com/cristianascencio88/pedal-libre/dev/scripts/deploy.sh -o /tmp/deploy.sh
MODO=imagen DIR=/opt/pedal-libre bash /tmp/deploy.sh dev
```

### 2.3 Primer encendido
Espera unos 10 minutos y abre `http://IP_PUBLICA:3000`.

Para ver el avance o la **contraseña temporal del admin**:
**EC2 → la instancia → Connect → Session Manager → Connect**, y en esa terminal:

```bash
sudo tail -n 60 /var/log/cloud-init-output.log
```

## 3. Conectar GitHub con AWS

### 3.1 Usuario de AWS para GitHub
**IAM → Users → Create user** → nombre `github-pedal-libre`, sin acceso a la consola.
Luego **Add permissions → Create inline policy → JSON**:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["ec2:DescribeInstances", "ssm:GetCommandInvocation"],
      "Resource": "*"
    },
    {
      "Effect": "Allow",
      "Action": "ssm:SendCommand",
      "Resource": "arn:aws:ssm:*::document/AWS-RunShellScript"
    },
    {
      "Effect": "Allow",
      "Action": "ssm:SendCommand",
      "Resource": "arn:aws:ec2:*:*:instance/*",
      "Condition": { "StringEquals": { "aws:ResourceTag/App": "pedal-libre" } }
    }
  ]
}
```

Solo puede ver servidores y mandar comandos a los que tengan la etiqueta `App=pedal-libre`.

Después: **Security credentials → Create access key → Third-party service**. Copia las dos claves.
Se muestran una sola vez y **nunca** se escriben en el código.

### 3.2 Guardarlas en GitHub
Repo → **Settings → Secrets and variables → Actions**

| Pestaña | Nombre | Valor |
|---|---|---|
| Secrets | `AWS_ACCESS_KEY_ID` | La primera clave |
| Secrets | `AWS_SECRET_ACCESS_KEY` | La segunda clave |
| Variables | `AWS_REGION` | La región de tu instancia, por ejemplo `us-east-1` |
| Variables | `DESPLIEGUE_AWS` | `true` |

## 4. Probar

Haz un cambio pequeño, `push` a dev y mira la pestaña **Actions**:
1. **Publicar imagen** construye y sube `:dev`.
2. **Desplegar en AWS** actualiza el servidor y muestra el resultado.

Recarga `http://IP_PUBLICA:3000`: debe verse tu cambio.

---

## Un servidor para uat
Igual que el de dev, pero con la etiqueta `Entorno` = `uat` y en el *user data* `deploy.sh uat`.
Los cambios llegan a uat con un **pull request de dev a uat**.

Para exigir una aprobación antes de desplegar en uat:
**Settings → Environments → uat → Required reviewers**.

## Costos
Una t3.medium cuesta unos **US$0,04 por hora** (cerca de US$30 al mes encendida siempre).
Cuando no la uses: **Instance state → Stop** (no *Terminate*, que la borra con sus datos).
Al encenderla, la IP pública cambia.

## Problemas comunes

| Síntoma | Causa probable |
|---|---|
| *Desplegar en AWS* aparece omitido | Falta la variable `DESPLIEGUE_AWS` = `true` |
| "No hay servidores encendidos..." | La instancia está apagada o le faltan las etiquetas `App` y `Entorno` |
| El comando de SSM falla o no llega | La instancia no tiene el rol `pedal-libre-ec2` |
| "No pude bajar la imagen" | El paquete sigue privado, o aún no se publicó para esa rama |
| La app no abre en el navegador | El security group no permite el puerto 3000 desde tu IP |
