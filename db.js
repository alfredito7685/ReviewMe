// Usa el SQLite que ya trae Node.js (node:sqlite), así no hay que compilar nada.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { DatabaseSync } = require('node:sqlite');
const config = require('./config');

for (const dir of [path.dirname(config.dbPath), config.uploadsDir, config.privadoDir]) fs.mkdirSync(dir, { recursive: true });

const db = new DatabaseSync(config.dbPath);
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

db.exec(`
  CREATE TABLE IF NOT EXISTS usuarios (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nombre TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    pass_hash TEXT NOT NULL,
    plan TEXT NOT NULL DEFAULT 'basico',
    creado_en TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS sesiones (
    token_hash TEXT PRIMARY KEY,
    usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    csrf TEXT NOT NULL,
    expira TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS negocios (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    slug TEXT NOT NULL UNIQUE,
    nombre TEXT NOT NULL,
    correo TEXT NOT NULL,
    google_url TEXT NOT NULL,
    logo TEXT, banner TEXT,
    color_principal TEXT NOT NULL DEFAULT '#2563eb',
    color_secundario TEXT NOT NULL DEFAULT '#f97316',
    color_fondo TEXT NOT NULL DEFAULT '#d6d3d1',
    color_tarjeta TEXT NOT NULL DEFAULT '#ffffff',
    color_estrellas TEXT NOT NULL DEFAULT '#f4f4f5',
    tipo_encuesta TEXT NOT NULL DEFAULT 'sencilla' CHECK (tipo_encuesta IN ('sencilla','restaurante')),
    sucursales TEXT NOT NULL DEFAULT '[]',
    creado_en TEXT NOT NULL DEFAULT (datetime('now'))
  );
  -- Visitas a la encuesta: solo un contador por negocio, día y origen (sin datos de las personas)
  CREATE TABLE IF NOT EXISTS visitas (
    negocio_id INTEGER NOT NULL REFERENCES negocios(id) ON DELETE CASCADE,
    dia TEXT NOT NULL,
    origen TEXT NOT NULL CHECK (origen IN ('qr','nfc','link')),
    n INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (negocio_id, dia, origen)
  );
  CREATE TABLE IF NOT EXISTS calificaciones (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    negocio_id INTEGER NOT NULL REFERENCES negocios(id) ON DELETE CASCADE,
    estrellas INTEGER NOT NULL CHECK (estrellas BETWEEN 1 AND 5),
    destino TEXT NOT NULL CHECK (destino IN ('google','queja')),
    token TEXT NOT NULL UNIQUE,
    creada_en TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS quejas (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    negocio_id INTEGER NOT NULL REFERENCES negocios(id) ON DELETE CASCADE,
    calificacion_id INTEGER UNIQUE REFERENCES calificaciones(id) ON DELETE SET NULL,
    estrellas INTEGER NOT NULL,
    tipo TEXT NOT NULL,
    nombre TEXT, correo TEXT, telefono TEXT,
    urgente INTEGER NOT NULL DEFAULT 0,
    foto TEXT,
    datos TEXT NOT NULL,
    estado TEXT NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente','atendida')),
    alerta_enviada INTEGER NOT NULL DEFAULT 0,
    creada_en TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS intentos (
    clave TEXT PRIMARY KEY,
    fallos INTEGER NOT NULL DEFAULT 0,
    bloqueos INTEGER NOT NULL DEFAULT 0,
    bloqueado_hasta INTEGER NOT NULL DEFAULT 0,
    actualizado INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS soporte (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    tipo TEXT NOT NULL,
    mensaje TEXT NOT NULL,
    estado TEXT NOT NULL DEFAULT 'nuevo' CHECK (estado IN ('nuevo','respondido')),
    creado_en TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_calif_negocio ON calificaciones(negocio_id);
  CREATE INDEX IF NOT EXISTS idx_quejas_negocio ON quejas(negocio_id, id);
`);

// Migraciones sencillas para bases creadas con versiones anteriores
const columnas = db.prepare('PRAGMA table_info(quejas)').all().map((c) => c.name);
if (!columnas.includes('alerta_error')) db.exec('ALTER TABLE quejas ADD COLUMN alerta_error TEXT');
if (!columnas.includes('alerta_intentos')) db.exec('ALTER TABLE quejas ADD COLUMN alerta_intentos INTEGER NOT NULL DEFAULT 0');
const colUsuarios = db.prepare('PRAGMA table_info(usuarios)').all().map((c) => c.name);
// pagado_hasta: último día pagado (AAAA-MM-DD). NULL = sin vencimiento.
for (const col of ['pagado_hasta', 'aviso_vence', 'aviso_suspension', 'ultimo_acceso']) {
  if (!colUsuarios.includes(col)) db.exec(`ALTER TABLE usuarios ADD COLUMN ${col} TEXT`);
}
// ciclo de cobro: 'mensual' o 'anual' (al registrar un pago se suma 1 mes o 1 año)
// Soporte de pagos: periodo y plan que pide el cliente
// Local o sucursal de cada negocio (ej. "Av. Universidad"), para distinguir varios negocios de la misma marca
if (!db.prepare('PRAGMA table_info(negocios)').all().some((c) => c.name === 'local')) db.exec('ALTER TABLE negocios ADD COLUMN local TEXT');
const colSoporte = db.prepare('PRAGMA table_info(soporte)').all().map((c) => c.name);
for (const col of ['periodo', 'plan', 'respuesta', 'respondido_en', 'motivo', 'cuando']) if (!colSoporte.includes(col)) db.exec(`ALTER TABLE soporte ADD COLUMN ${col} TEXT`);
// suspendido: suspensión manual del admin (independiente del pago)
if (!colUsuarios.includes('suspendido')) db.exec('ALTER TABLE usuarios ADD COLUMN suspendido INTEGER NOT NULL DEFAULT 0');
// Correo fijo para quejas que pone el admin (ej. el del gerente general). NULL = el correo de la cuenta.
if (!colUsuarios.includes('correo_quejas')) db.exec('ALTER TABLE usuarios ADD COLUMN correo_quejas TEXT');
// Quejas: el primer correo siempre es el fijo de la cuenta, más 1 opcional (antes se podían poner 3 cualquiera)
{
  const { armar } = require('./lib/correos');
  const upd = db.prepare('UPDATE negocios SET correo = ? WHERE id = ?');
  for (const n of db.prepare('SELECT n.id, n.correo, COALESCE(u.correo_quejas, u.email) AS email FROM negocios n JOIN usuarios u ON u.id = n.usuario_id').all()) {
    const nuevo = armar(n.email, n.correo);
    if (nuevo !== n.correo) upd.run(nuevo, n.id);
  }
}
if (!colUsuarios.includes('ciclo')) db.exec("ALTER TABLE usuarios ADD COLUMN ciclo TEXT NOT NULL DEFAULT 'mensual'");

const q = (sql) => db.prepare(sql);
const CICLOS_OK = ['mensual', 'trimestral', 'anual'];
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

function slugify(texto) {
  return String(texto).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50) || 'negocio';
}

function leerNegocio(n) {
  if (!n) return null;
  return { ...n, sucursales: JSON.parse(n.sucursales || '[]') };
}
function leerQueja(x) {
  return x ? { ...x, datos: JSON.parse(x.datos) } : null;
}

const COLUMNAS_NEGOCIO = ['nombre', 'local', 'correo', 'google_url', 'logo', 'banner', 'color_principal', 'color_secundario',
  'color_fondo', 'color_tarjeta', 'color_estrellas', 'tipo_encuesta', 'sucursales'];

module.exports = {
  // ----- Usuarios -----
  crearUsuario({ nombre, email, passHash, plan = 'basico', pagadoHasta = null, ciclo = 'mensual' }) {
    return Number(q('INSERT INTO usuarios (nombre, email, pass_hash, plan, pagado_hasta, ciclo) VALUES (?, ?, ?, ?, ?, ?)')
      .run(nombre, email.toLowerCase(), passHash, plan, pagadoHasta, CICLOS_OK.includes(ciclo) ? ciclo : 'mensual').lastInsertRowid);
  },
  fijarSuspendido: (id, si) => {
    q('UPDATE usuarios SET suspendido = ? WHERE id = ?').run(si ? 1 : 0, id);
    if (si) q('DELETE FROM sesiones WHERE usuario_id = ?').run(id); // lo saca del panel en ese momento
  },
  // Borra la cuenta y TODO lo suyo (negocios, calificaciones, quejas, sesiones). Devuelve los archivos a borrar.
  borrarUsuario(id) {
    const negocios = q('SELECT id, logo, banner FROM negocios WHERE usuario_id = ?').all(id);
    const archivos = negocios.flatMap((n) => [n.logo, n.banner].filter(Boolean).map((f) => ({ nombre: f, privado: false })));
    for (const n of negocios) {
      q('SELECT foto FROM quejas WHERE negocio_id = ? AND foto IS NOT NULL').all(n.id).forEach((x) => archivos.push({ nombre: x.foto, privado: true }));
    }
    q('DELETE FROM usuarios WHERE id = ?').run(id);
    return archivos;
  },
  // Cambia el correo fijo de quejas de una cuenta y lo aplica a todos sus negocios (conserva el adicional de cada uno)
  fijarCorreoQuejas(id, correo) {
    const correos = require('./lib/correos');
    const u = q('SELECT * FROM usuarios WHERE id = ?').get(id);
    const anterior = correos.fijoDe(u);
    const valor = correo && correo !== u.email ? correo : null;
    const nuevo = correos.fijoDe({ ...u, correo_quejas: valor });
    db.exec('BEGIN');
    try {
      q('UPDATE usuarios SET correo_quejas = ? WHERE id = ?').run(valor, id);
      for (const n of q('SELECT id, correo FROM negocios WHERE usuario_id = ?').all(id)) {
        q('UPDATE negocios SET correo = ? WHERE id = ?').run(correos.armar(nuevo, correos.extraDe(n.correo, anterior)), n.id);
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  },
  // Pone en 0 visitas, calificaciones y quejas de todos los negocios de una cuenta. Devuelve las fotos a borrar.
  reiniciarEstadisticas(usuarioId) {
    const ids = q('SELECT id FROM negocios WHERE usuario_id = ?').all(usuarioId).map((n) => n.id);
    const fotos = [];
    const cuenta = { visitas: 0, calificaciones: 0, quejas: 0 };
    db.exec('BEGIN');
    try {
      for (const id of ids) {
        q('SELECT foto FROM quejas WHERE negocio_id = ? AND foto IS NOT NULL').all(id).forEach((x) => fotos.push({ nombre: x.foto, privado: true }));
        cuenta.quejas += Number(q('DELETE FROM quejas WHERE negocio_id = ?').run(id).changes);
        cuenta.calificaciones += Number(q('DELETE FROM calificaciones WHERE negocio_id = ?').run(id).changes);
        cuenta.visitas += Number(q('DELETE FROM visitas WHERE negocio_id = ?').run(id).changes);
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
    return { fotos, cuenta, negocios: ids.length };
  },
  fijarCiclo: (id, ciclo) => q('UPDATE usuarios SET ciclo = ? WHERE id = ?').run(CICLOS_OK.includes(ciclo) ? ciclo : 'mensual', id),
  // Suscripción: último día pagado (o null = sin vencimiento). Al cambiarla se reinician los avisos.
  fijarPagadoHasta: (id, fecha) => q('UPDATE usuarios SET pagado_hasta = ?, aviso_vence = NULL, aviso_suspension = NULL WHERE id = ?').run(fecha, id),
  marcarAviso: (id, tipo, valor) => q(`UPDATE usuarios SET ${tipo === 'vence' ? 'aviso_vence' : 'aviso_suspension'} = ? WHERE id = ?`).run(valor, id),
  usuariosConVencimiento: () => q('SELECT * FROM usuarios WHERE pagado_hasta IS NOT NULL').all(),
  usuarioPorEmail: (email) => q('SELECT * FROM usuarios WHERE email = ?').get(String(email).toLowerCase()),
  usuarioPorId: (id) => q('SELECT * FROM usuarios WHERE id = ?').get(id),
  contarUsuarios: () => q('SELECT COUNT(*) AS n FROM usuarios').get().n,
  // Con datos de uso para el panel de admin: negocios, calificaciones y quejas pendientes
  listarUsuarios: () => q(`SELECT u.*,
      (SELECT COUNT(*) FROM negocios WHERE usuario_id = u.id) AS negocios,
      (SELECT COUNT(*) FROM calificaciones c JOIN negocios n ON n.id = c.negocio_id WHERE n.usuario_id = u.id) AS calificaciones,
      (SELECT COUNT(*) FROM calificaciones c JOIN negocios n ON n.id = c.negocio_id WHERE n.usuario_id = u.id AND c.creada_en >= datetime('now', '-30 days')) AS calificaciones_30d,
      (SELECT COUNT(*) FROM quejas x JOIN negocios n ON n.id = x.negocio_id WHERE n.usuario_id = u.id AND x.estado = 'pendiente') AS pendientes
    FROM usuarios u ORDER BY u.id DESC`).all(),
  cambiarPlan: (id, plan) => q('UPDATE usuarios SET plan = ? WHERE id = ?').run(plan, id),
  cambiarPassword: (id, passHash) => {
    q('UPDATE usuarios SET pass_hash = ? WHERE id = ?').run(passHash, id);
    q('DELETE FROM sesiones WHERE usuario_id = ?').run(id);
  },

  // ----- Soporte: mensajes de los clientes para el admin -----
  crearMensajeSoporte: ({ usuarioId, tipo, mensaje, periodo = null, plan = null, motivo = null, cuando = null }) =>
    Number(q('INSERT INTO soporte (usuario_id, tipo, mensaje, periodo, plan, motivo, cuando) VALUES (?, ?, ?, ?, ?, ?, ?)').run(usuarioId, tipo, mensaje, periodo, plan, motivo, cuando).lastInsertRowid),
  mensajesSoporteDe: (usuarioId) => q('SELECT * FROM soporte WHERE usuario_id = ? ORDER BY id DESC LIMIT 50').all(usuarioId),
  mensajesSoporte: () => q(`SELECT s.*, u.nombre, u.email, u.plan AS plan_actual, u.ciclo AS ciclo_actual FROM soporte s JOIN usuarios u ON u.id = s.usuario_id
    ORDER BY (s.estado = 'nuevo') DESC, s.id DESC LIMIT 300`).all(),
  contarSoporteNuevos: () => q("SELECT COUNT(*) AS n FROM soporte WHERE estado = 'nuevo'").get().n,
  responderSoporte: (id, respuesta) => q("UPDATE soporte SET respuesta = ?, respondido_en = datetime('now'), estado = 'respondido' WHERE id = ?").run(respuesta, id),
  mensajeSoporte: (id) => q('SELECT s.*, u.nombre, u.email FROM soporte s JOIN usuarios u ON u.id = s.usuario_id WHERE s.id = ?').get(id),
  marcarSoporte: (id, estado) => q('UPDATE soporte SET estado = ? WHERE id = ?').run(estado === 'respondido' ? 'respondido' : 'nuevo', id),

  // ----- Sesiones (en la cookie va el token; aquí solo su hash) -----
  crearSesion(usuarioId) {
    const token = crypto.randomBytes(32).toString('hex');
    const csrf = crypto.randomBytes(24).toString('hex');
    const expira = new Date(Date.now() + 30 * 864e5).toISOString();
    q('INSERT INTO sesiones (token_hash, usuario_id, csrf, expira) VALUES (?, ?, ?, ?)').run(sha(token), usuarioId, csrf, expira);
    q("UPDATE usuarios SET ultimo_acceso = datetime('now') WHERE id = ?").run(usuarioId);
    q("DELETE FROM sesiones WHERE expira < ?").run(new Date().toISOString());
    return token;
  },
  sesion(token) {
    if (!token) return null;
    const s = q('SELECT * FROM sesiones WHERE token_hash = ?').get(sha(token));
    if (!s || s.expira < new Date().toISOString()) return null;
    return s;
  },
  borrarSesion: (token) => token && q('DELETE FROM sesiones WHERE token_hash = ?').run(sha(token)),

  // ----- Negocios -----
  crearNegocio(usuarioId, datos) {
    let base = slugify(`${datos.nombre} ${datos.local || ''}`.trim()), slug = base, i = 2;
    while (config.subdominiosReservados.includes(slug) || q('SELECT 1 FROM negocios WHERE slug = ?').get(slug)) slug = `${base}-${i++}`;
    const cols = COLUMNAS_NEGOCIO.filter((c) => datos[c] !== undefined);
    const vals = cols.map((c) => (c === 'sucursales' ? JSON.stringify(datos[c]) : datos[c]));
    const id = q(`INSERT INTO negocios (usuario_id, slug, ${cols.join(', ')}) VALUES (?, ?, ${cols.map(() => '?').join(', ')})`)
      .run(usuarioId, slug, ...vals).lastInsertRowid;
    return Number(id);
  },
  // Cambia el link de un negocio recién duplicado (aún sin visitas ni calificaciones, así que nadie tiene el QR viejo)
  renombrarSlug(id, texto) {
    const actual = q('SELECT slug FROM negocios WHERE id = ?').get(id)?.slug;
    let base = slugify(texto), slug = base, i = 2;
    if (!base || slug === actual) return actual;
    while (config.subdominiosReservados.includes(slug) || q('SELECT 1 FROM negocios WHERE slug = ? AND id != ?').get(slug, id)) slug = `${base}-${i++}`;
    q('UPDATE negocios SET slug = ? WHERE id = ?').run(slug, id);
    return slug;
  },
  // Logos y banners de todos los negocios (para reducir al arrancar las imágenes que se subieron antes)
  imagenesNegocios: () => q('SELECT logo, banner FROM negocios WHERE logo IS NOT NULL OR banner IS NOT NULL').all(),
  sinUso: (id) => !q('SELECT 1 FROM calificaciones WHERE negocio_id = ? LIMIT 1').get(id) && !q('SELECT 1 FROM visitas WHERE negocio_id = ? LIMIT 1').get(id),
  actualizarNegocio(id, datos) {
    const cols = COLUMNAS_NEGOCIO.filter((c) => datos[c] !== undefined);
    if (!cols.length) return;
    const vals = cols.map((c) => (c === 'sucursales' ? JSON.stringify(datos[c]) : datos[c]));
    q(`UPDATE negocios SET ${cols.map((c) => c + ' = ?').join(', ')} WHERE id = ?`).run(...vals, id);
  },
  negocioPorSlug: (slug) => leerNegocio(q('SELECT * FROM negocios WHERE slug = ?').get(String(slug))),
  negocioPorId: (id) => leerNegocio(q('SELECT * FROM negocios WHERE id = ?').get(id)),
  negociosDeUsuario: (usuarioId) => q(`SELECT n.*,
      (SELECT COUNT(*) FROM calificaciones c WHERE c.negocio_id = n.id) AS calificaciones,
      (SELECT ROUND(AVG(estrellas), 1) FROM calificaciones c WHERE c.negocio_id = n.id) AS promedio,
      (SELECT COUNT(*) FROM quejas x WHERE x.negocio_id = n.id AND x.estado = 'pendiente') AS pendientes
    FROM negocios n WHERE usuario_id = ? ORDER BY n.id`).all(usuarioId).map(leerNegocio),
  contarNegocios: (usuarioId) => q('SELECT COUNT(*) AS n FROM negocios WHERE usuario_id = ?').get(usuarioId).n,
  borrarNegocio: (id) => q('DELETE FROM negocios WHERE id = ?').run(id),

  // ----- Calificaciones -----
  registrarCalificacion(negocioId, estrellas, destino) {
    const token = crypto.randomBytes(16).toString('hex');
    q('INSERT INTO calificaciones (negocio_id, estrellas, destino, token) VALUES (?, ?, ?, ?)').run(negocioId, estrellas, destino, token);
    return token;
  },
  registrarVisita: (negocioId, origen) => q(`INSERT INTO visitas (negocio_id, dia, origen, n) VALUES (?, date('now', '-6 hours'), ?, 1)
    ON CONFLICT (negocio_id, dia, origen) DO UPDATE SET n = n + 1`).run(negocioId, origen),
  // Estadísticas de la encuesta en los últimos N días. usuarioId = solo los negocios de esa cuenta; sin él, los de todos los clientes.
  estadisticas({ usuarioId = null, negocioId = null, dias = 30 } = {}) {
    const filtro = negocioId ? 'negocio_id = ?' : usuarioId ? 'negocio_id IN (SELECT id FROM negocios WHERE usuario_id = ?)'
      : 'negocio_id IN (SELECT n.id FROM negocios n JOIN usuarios u ON u.id = n.usuario_id WHERE u.email != ?)';
    const args = negocioId ? [negocioId] : usuarioId ? [usuarioId] : [config.superadminEmail || ''];
    const desde = `-${dias} days`;
    const vis = { qr: 0, nfc: 0, link: 0 };
    q(`SELECT origen, SUM(n) AS n FROM visitas WHERE ${filtro} AND dia >= date('now', '-6 hours', ?) GROUP BY origen`).all(...args, desde)
      .forEach((f) => (vis[f.origen] = f.n));
    const c = q(`SELECT COUNT(*) AS total, ROUND(AVG(estrellas), 1) AS promedio, SUM(destino = 'google') AS google, SUM(destino = 'queja') AS bajas
      FROM calificaciones WHERE ${filtro} AND creada_en >= datetime('now', ?)`).get(...args, desde);
    const quejas = q(`SELECT COUNT(*) AS n FROM quejas WHERE ${filtro} AND creada_en >= datetime('now', ?)`).get(...args, desde).n;
    const pendientes = q(`SELECT COUNT(*) AS n FROM quejas WHERE ${filtro} AND estado = 'pendiente'`).get(...args).n;
    // Hora y día con más calificaciones (hora de Chihuahua/CDMX, UTC-6)
    const hora = q(`SELECT CAST(strftime('%H', creada_en, '-6 hours') AS INTEGER) AS h, COUNT(*) AS n FROM calificaciones
      WHERE ${filtro} AND creada_en >= datetime('now', ?) GROUP BY h ORDER BY n DESC LIMIT 1`).get(...args, desde);
    const dia = q(`SELECT CAST(strftime('%w', creada_en, '-6 hours') AS INTEGER) AS d, COUNT(*) AS n FROM calificaciones
      WHERE ${filtro} AND creada_en >= datetime('now', ?) GROUP BY d ORDER BY n DESC LIMIT 1`).get(...args, desde);
    const visitas = vis.qr + vis.nfc + vis.link;
    return { dias, visitas, origen: vis, calificaciones: c.total, promedio: c.promedio || 0, google: c.google || 0, bajas: c.bajas || 0,
      quejas, pendientes, horaPico: hora ? hora.h : null, diaPico: dia ? dia.d : null };
  },
  calificacionPorToken: (negocioId, token) => q(`SELECT c.*, (SELECT id FROM quejas WHERE calificacion_id = c.id) AS queja_id
    FROM calificaciones c WHERE c.negocio_id = ? AND c.token = ?`).get(negocioId, String(token || '')),
  resumen(negocioId) {
    const r = q(`SELECT COUNT(*) AS total, ROUND(AVG(estrellas), 2) AS promedio,
      SUM(destino = 'google') AS google FROM calificaciones WHERE negocio_id = ?`).get(negocioId);
    const dist = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    q('SELECT estrellas, COUNT(*) AS n FROM calificaciones WHERE negocio_id = ? GROUP BY estrellas').all(negocioId)
      .forEach((f) => (dist[f.estrellas] = f.n));
    const qj = q(`SELECT COUNT(*) AS total, SUM(estado = 'pendiente') AS pendientes, SUM(urgente = 1 AND estado = 'pendiente') AS urgentes
      FROM quejas WHERE negocio_id = ?`).get(negocioId);
    return { total: r.total, promedio: r.promedio || 0, google: r.google || 0, dist,
      quejas: qj.total, pendientes: qj.pendientes || 0, urgentes: qj.urgentes || 0 };
  },

  // ----- Quejas -----
  crearQueja({ negocioId, calificacionId, estrellas, tipo, datos, urgente, foto }) {
    return Number(q(`INSERT INTO quejas (negocio_id, calificacion_id, estrellas, tipo, nombre, correo, telefono, urgente, foto, datos)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(negocioId, calificacionId, estrellas, tipo, datos.nombre || null,
      datos.correo || null, datos.telefono || null, urgente ? 1 : 0, foto || null, JSON.stringify(datos)).lastInsertRowid);
  },
  marcarAlerta: (id) => q('UPDATE quejas SET alerta_enviada = 1, alerta_error = NULL WHERE id = ?').run(id),
  errorAlerta: (id, msg) => q('UPDATE quejas SET alerta_error = ?, alerta_intentos = alerta_intentos + 1 WHERE id = ?').run(String(msg).slice(0, 300), id),
  // Avisos que no se pudieron enviar
  quejasSinAviso: (negocioId) => q('SELECT * FROM quejas WHERE negocio_id = ? AND alerta_enviada = 0 ORDER BY id').all(negocioId).map(leerQueja),
  // Para el reintento automático: recientes y con pocos intentos
  quejasParaReintentar: (maxIntentos, dias) => q(`SELECT * FROM quejas WHERE alerta_enviada = 0 AND alerta_intentos < ?
    AND creada_en >= datetime('now', ?) ORDER BY id LIMIT 50`).all(maxIntentos, `-${dias} days`).map(leerQueja),
  listarQuejas: (negocioId, limite = 500) => q('SELECT * FROM quejas WHERE negocio_id = ? ORDER BY id DESC LIMIT ?')
    .all(negocioId, limite).map(leerQueja),
  quejaPorId: (id) => leerQueja(q('SELECT * FROM quejas WHERE id = ?').get(id)),
  cambiarEstadoQueja: (id, estado) => q('UPDATE quejas SET estado = ? WHERE id = ?').run(estado, id),

  // ----- Intentos fallidos de inicio de sesión (contra fuerza bruta) -----
  intento: (clave) => q('SELECT * FROM intentos WHERE clave = ?').get(clave),
  guardarIntento: ({ clave, fallos, bloqueos, bloqueado_hasta }) => q(`INSERT INTO intentos (clave, fallos, bloqueos, bloqueado_hasta, actualizado)
    VALUES (?, ?, ?, ?, ?) ON CONFLICT(clave) DO UPDATE SET fallos = excluded.fallos, bloqueos = excluded.bloqueos,
    bloqueado_hasta = excluded.bloqueado_hasta, actualizado = excluded.actualizado`).run(clave, fallos, bloqueos, bloqueado_hasta, Date.now()),
  borrarIntento: (clave) => q('DELETE FROM intentos WHERE clave = ?').run(clave),
  limpiarIntentos: (antesDe) => q('DELETE FROM intentos WHERE actualizado < ? AND bloqueado_hasta < ?').run(antesDe, Date.now()),

  slugify,
  cerrar: () => db.close(),
};
