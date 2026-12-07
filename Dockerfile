# Imagen de la aplicación Pedal Libre: front + API (Node.js)
FROM node:24-slim

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PUERTO=3000

WORKDIR /app

# Dependencias primero (se cachean mientras package*.json no cambie).
# msnodesqlv8 es opcional: solo sirve para autenticación de Windows, no en Linux.
COPY server/package.json server/package-lock.json server/
RUN cd server && npm ci --omit=dev --omit=optional --ignore-scripts && npm cache clean --force

# Código: front, scripts SQL y servidor
COPY *.html ./
COPY css css
COPY js js
COPY sql sql
COPY server server

# Commit con que se construyó la imagen (se ve en la esquina de la UI).
# Va al final para no invalidar la caché de las dependencias.
ARG VERSION_COMMIT=""
ENV VERSION_COMMIT=$VERSION_COMMIT

USER node
WORKDIR /app/server
EXPOSE 3000

HEALTHCHECK --interval=15s --timeout=5s --start-period=60s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/salud').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

# Prepara la base (crea pedal_libre, tablas y admin si faltan) y enciende el servidor
CMD ["sh", "-c", "node scripts/preparar-bd.js && exec node server.js"]
