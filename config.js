require('dotenv').config();
const path = require('path');

const dataDir = process.env.DATA_DIR || path.join(__dirname, 'data');

const config = {
  port: Number(process.env.PORT) || 3000,
  // Dirección pública (la que va en los links y QR). En Railway: https://tudominio.com
  baseUrl: (process.env.BASE_URL || 'http://localhost:3000').replace(/\/$/, ''),
  produccion: process.env.NODE_ENV === 'production',
  // Dominio para los links de cada negocio como subdominio: xtremechiwas.reviewme.mx
  // Vacío = links con el formato de siempre: BASE_URL/r/xtremechiwas
  dominioNegocios: (process.env.DOMINIO_NEGOCIOS || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^\.+|[./]+$/g, ''),
  // Subdominios que nunca se le dan a un negocio (quedan para el panel y otros usos)
  subdominiosReservados: ['www', 'panel', 'app', 'admin', 'api', 'mail', 'correo', 'avisos', 'soporte', 'ayuda', 'static', 'cdn', 'blog'],
  zonaHoraria: process.env.ZONA_HORARIA || 'America/Mexico_City',

  dataDir,
  dbPath: process.env.DB_PATH || path.join(dataDir, 'reviewme.db'),
  uploadsDir: path.join(dataDir, 'uploads'), // logos y banners (públicos)
  privadoDir: path.join(dataDir, 'privado'), // fotos de quejas (solo en el panel)

  // Cuenta con permisos para crear cuentas de clientes y cambiar planes
  superadminEmail: (process.env.SUPERADMIN_EMAIL || '').trim().toLowerCase(),
  // Si es "true", cualquiera puede crear cuenta en /registro. Si no, solo el superadmin crea cuentas.
  registroAbierto: process.env.REGISTRO_ABIERTO === 'true',

  // Marca: ReviewMe es el producto y StarTap la empresa ("ReviewMe by StarTap")
  marca: {
    producto: process.env.MARCA_PRODUCTO || 'ReviewMe',
    empresa: process.env.MARCA_EMPRESA || 'StarTap',
  },

  // Suscripciones: fecha de vencimiento por cuenta (el cobro es fuera del sistema)
  suscripcion: {
    diasIniciales: Number(process.env.DIAS_INICIALES) || 30, // días pagados al crear una cuenta
    diasGracia: process.env.DIAS_GRACIA !== undefined && process.env.DIAS_GRACIA !== '' ? Number(process.env.DIAS_GRACIA) : 3,
    diasAviso: 5, // se avisa al dueño estos días antes de que venza
    diasAvisoAnual: 15, // en planes anuales se avisa con más tiempo
    diasAvisoTrimestral: 7,
    contacto: process.env.CONTACTO_PAGOS || '', // cómo pagar/contactarte (WhatsApp, correo...). Vacío = SUPERADMIN_EMAIL
  },

  // Protección contra fuerza bruta en el inicio de sesión
  fuerzaBruta: {
    fallosCuenta: Number(process.env.FB_FALLOS_CUENTA) || 5, // fallos seguidos antes de bloquear una cuenta
    fallosIp: Number(process.env.FB_FALLOS_IP) || 20, // fallos desde una misma IP antes de bloquearla
    ventanaMin: 60, // los fallos se cuentan dentro de esta ventana (minutos)
    bloqueoMin: 15, // primer bloqueo (minutos); cada bloqueo nuevo dura el doble
    bloqueoMaxMin: 24 * 60, // nunca más de 24 horas
  },

  // Calificación mínima que se manda directo a Google
  minEstrellasGoogle: Number(process.env.MIN_ESTRELLAS_GOOGLE) || 4,

  planes: {
    basico: { nombre: 'Básico', negocios: 1 },
    profesional: { nombre: 'Profesional', negocios: Number(process.env.PLAN_PROFESIONAL_NEGOCIOS) || 5 },
    agencias: { nombre: 'Agencias', negocios: Infinity },
  },

  smtp: {
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT) || 465,
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.SMTP_FROM || process.env.SMTP_USER || 'ReviewMe by StarTap <avisos@localhost>',
  },

  // API de Resend (recomendada en Railway: el plan Hobby bloquea SMTP)
  resend: {
    apiKey: process.env.RESEND_API_KEY || '',
    from: process.env.RESEND_FROM || 'ReviewMe by StarTap <onboarding@resend.dev>',
  },

  // Datos del responsable para el aviso de privacidad
  privacidad: {
    responsable: process.env.PRIVACIDAD_RESPONSABLE || '[Nombre o razón social del responsable]',
    domicilio: process.env.PRIVACIDAD_DOMICILIO || '[Domicilio del responsable]',
    correo: process.env.PRIVACIDAD_CORREO || '[correo de contacto para datos personales]',
  },
};

// Soporte: a dónde llegan los mensajes de los clientes (además de guardarse en el panel de admin)
config.soporte = {
  email: (process.env.SOPORTE_EMAIL || (config.dominioNegocios ? `soporte@${config.dominioNegocios}` : '')).trim().toLowerCase(),
  whatsapp: (process.env.SOPORTE_WHATSAPP || '').trim(),
  // Cuenta de Gmail donde lees soporte: el botón «Responder en Gmail» abre esa cuenta (no la personal)
  gmail: (process.env.SOPORTE_GMAIL || 'startap.soporte@gmail.com').trim().toLowerCase(),
};

config.marca.completa = config.marca.empresa ? `${config.marca.producto} by ${config.marca.empresa}` : config.marca.producto;

module.exports = config;
