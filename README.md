# ReviewMe

Embudo de reseñas para negocios, según la propuesta "ReviewMe: propuesta para tu negocio".

- Cada negocio tiene su link (`/r/nombre-del-negocio`) y su QR, con su logo, banner y colores.
- **4 o 5 estrellas:** el cliente va directo al perfil de Google del negocio, sin encuesta.
- **1 a 3 estrellas:** el cliente llena un formulario de queja que le llega al dueño por correo. Puede ser el **sencillo** (opinión, correo y teléfono) o la **encuesta de restaurantes de 4 pasos** (visita, qué falló, detalles con foto, solución y contacto).
- Si alguien dice que se sintió mal después de comer, el correo llega marcado como **URGENTE**.
- Panel con login: crear y editar negocios, estadísticas, bandeja de quejas (pendiente/atendida), QR en PNG y CSV.
- Planes: Básico (1 negocio), Profesional (`PLAN_PROFESIONAL_NEGOCIOS`) y Agencias (ilimitados). El superadmin crea las cuentas y cambia planes en `/admin`.

## Probarlo en tu compu

Necesitas Node.js 22.13 o más nuevo.

```bash
npm install
copy .env.example .env        # en Mac/Linux: cp .env.example .env
# en .env pon tu correo en SUPERADMIN_EMAIL
npm start
```

1. Abre http://localhost:3000/registro y crea la primera cuenta **con el mismo correo de SUPERADMIN_EMAIL**. (Después de la primera, el registro se cierra si `REGISTRO_ABIERTO=false`.)
2. En **Mis negocios → Crear negocio** sube el logo, pega la URL de Google y elige el formulario.
3. Abre el link del negocio y prueba con distintas calificaciones.

Si no configuras el correo, las alertas se imprimen en la terminal.

## Pruebas automáticas

```bash
npm test
```

## Subirlo a internet (Railway)

1. Sube el proyecto a un repositorio **privado** de GitHub (el `.gitignore` ya deja fuera `.env`, `data/` y `node_modules/`).
2. En https://railway.com → **New Project → Deploy from GitHub repo** → elige el repositorio.
3. En el servicio: **Settings → Volumes → Add volume** con *mount path* `/data`. Ahí viven la base de datos, los logos y las fotos.
4. En **Variables** pega todo lo de tu `.env`, con estos cambios:
   - `NODE_ENV=production`
   - `DATA_DIR=/data`
   - `BASE_URL=https://tu-dominio` (o la dirección `*.up.railway.app` mientras conectas el dominio)
   - No pongas `PORT`; Railway lo asigna solo.
   - **Correo:** Railway Hobby bloquea el SMTP (Gmail no funciona ahí). Pon `RESEND_API_KEY` (y `RESEND_FROM`) y quita las `SMTP_*`.
5. **Settings → Networking → Custom domain** para conectar tu dominio (te da un registro CNAME para ponerlo en tu proveedor de dominio).
6. Entra a `https://tu-dominio/registro` y crea la cuenta del superadmin.

**Subdominio por negocio (opcional):** para que cada negocio tenga su link como `xtremechiwas.reviewme.mx`:
1. En Railway → Settings → Networking → **Custom Domain**, agrega `*.reviewme.mx` (dominio comodín). Te da 2 CNAME y 1 TXT para tu DNS.
2. Variables: `DOMINIO_NEGOCIOS=reviewme.mx` y `BASE_URL=https://panel.reviewme.mx` (el panel vive en un subdominio reservado).
3. Los links y QR del panel cambian solos al nuevo formato. Los links viejos `/r/nombre` siguen funcionando.

**Respaldos:** todo está en el volumen `/data`. Descarga una copia de vez en cuando (Railway tiene respaldos de volumen en **Settings → Backups**).

## Suscripciones (vencimiento automático)

- Cada cuenta de cliente tiene **"Pagado hasta"** (último día pagado). Al crearla en `/admin` se propone hoy + `DIAS_INICIALES` (30).
- Cuando te paguen, en `/admin` dale **"+1 mes"**: si estaba al corriente se suma desde su vencimiento; si ya estaba suspendida, desde hoy. También puedes fijar una fecha a mano o dejarla vacía (sin vencimiento).
- **5 días antes** de vencer: aviso en su panel y un correo al dueño.
- **Al vencer:** `DIAS_GRACIA` días (3) de gracia con aviso en rojo; todo sigue funcionando.
- **Después:** se suspende sola. El panel muestra "Tu cuenta está suspendida" con tu contacto (`CONTACTO_PAGOS`), y el link/QR de sus negocios muestra "No disponible por el momento" (sin mencionar pagos). Te llega un correo a ti y otro al dueño.
- **Nada se borra:** al registrar el pago se reactiva al instante. Tu cuenta de superadmin nunca vence.

## Seguridad del inicio de sesión (fuerza bruta)

- **Por cuenta:** 5 contraseñas malas seguidas bloquean esa cuenta 15 minutos; cada bloqueo nuevo dura el doble (máximo 24 h). Mientras está bloqueada, ni la contraseña correcta entra.
- **Por IP:** 20 fallos en una hora (aunque sean a cuentas distintas) bloquean esa IP con la misma escala.
- Se guarda en la base de datos: los bloqueos siguen aunque el servidor se reinicie o se despliegue.
- El mensaje y el tiempo de respuesta son iguales exista o no el correo.
- "Mi cuenta" (cambiar contraseña) cuenta los fallos igual.
- Se puede ajustar con `FB_FALLOS_CUENTA` y `FB_FALLOS_IP`. En los logs de Railway aparece `[seguridad] Bloqueado ...` cada vez que se bloquea algo.

## Correos

- **En Railway:** usa la API de [Resend](https://resend.com): `RESEND_API_KEY=re_...`. El plan Hobby de Railway bloquea los puertos SMTP, así que Gmail no sirve ahí.
  - Sin dominio verificado, Resend solo envía al correo con el que creaste tu cuenta de Resend, desde `ReviewMe <onboarding@resend.dev>`. Sirve para pruebas.
  - Ya con tu dominio verificado en Resend: `RESEND_FROM=ReviewMe <avisos@tudominio.mx>` y ya puede enviar a cualquier dueño.
- **En tu compu:** puedes usar Gmail por SMTP con una contraseña de aplicación (tiene límite diario y es más fácil que caiga en spam). Si hay `RESEND_API_KEY`, se usa Resend en lugar de SMTP.

## Estructura

```
server.js            arranca el servidor
app.js               arma las rutas
config.js            lee el .env
db.js                base de datos SQLite (usuarios, negocios, calificaciones, quejas)
mailer.js            correos de alerta
lib/                 auth (login, sesiones, CSRF), uploads (imágenes), encuesta (preguntas y validación)
routes/publico.js    embudo público /r/:slug y aviso de privacidad
routes/panel.js      panel del dueño /panel
routes/cuenta.js     entrar, registro, salir y superadmin /admin
views/               HTML de las páginas
public/              estilos y JavaScript del navegador
test/                pruebas automáticas
```
