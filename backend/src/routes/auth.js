const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');
const { z } = require('zod');
const { UniqueConstraintError } = require('sequelize');
const { sequelize, Usuario, Empresa, Sede } = require('../models');
const { registrarBitacora } = require('../services/bitacora');
const avisos = require('../services/avisos');
const { requireAuth } = require('../middlewares/auth');

const router = express.Router();

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Demasiados intentos. Intenta de nuevo en unos minutos.' },
});

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().min(1).max(200),
  password: z.string().min(1).max(200),
});

// Hash falso para tardar lo mismo cuando el correo no existe
const HASH_FALSO = bcrypt.hashSync('contraseña-inexistente', 12);

router.post('/login', limiter, async (req, res) => {
  const datos = loginSchema.safeParse(req.body);
  if (!datos.success) {
    return res
      .status(400)
      .json({ error: 'Correo y contraseña son obligatorios' });
  }
  const { email, password } = datos.data;

  const user = await Usuario.scope('conPassword').findOne({ where: { email } });
  const coincide = await bcrypt.compare(
    password,
    user ? user.password_hash : HASH_FALSO
  );

  if (!user || !coincide || user.estado === 'inactivo') {
    return res.status(401).json({ error: 'Correo o contraseña incorrectos' });
  }

  const token = jwt.sign(
    { sub: user.id, empresa_id: user.empresa_id, rol: user.rol },
    process.env.JWT_SECRET,
    {
      // El empleado mantiene la sesión varios días para poder marcar sin señal al llegar;
      // el administrador, 12 horas. Si se desactiva una cuenta, el acceso se corta de inmediato.
      expiresIn:
        user.rol === 'admin'
          ? process.env.JWT_EXPIRES_IN || '12h'
          : process.env.JWT_EMPLEADO_EXPIRES_IN || process.env.JWT_EXPIRES_IN || '12h',
    }
  );

  res.json({
    token,
    usuario: {
      id: user.id,
      nombre: user.nombre,
      rol: user.rol,
      estado: user.estado,
      debe_cambiar_password: user.debe_cambiar_password,
    },
  });
});

router.get('/me', requireAuth, (req, res) => {
  const u = req.user;
  res.json({
    usuario: {
      id: u.id,
      nombre: u.nombre,
      email: u.email,
      rol: u.rol,
      estado: u.estado,
      sede_id: u.sede_id,
      debe_cambiar_password: u.debe_cambiar_password,
    },
  });
});

const cambioLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Demasiados intentos. Intenta de nuevo en unos minutos.' },
});

const cambioSchema = z.object({
  actual: z.string().min(1).max(200),
  nueva: z.string().min(12).max(72),
});

// Cambio de contraseña propio. Los errores son 400 (no 401) para no cerrar la sesión en el cliente.
router.post('/cambiar-password', requireAuth, cambioLimiter, async (req, res) => {
  const datos = cambioSchema.safeParse(req.body);
  if (!datos.success) {
    return res.status(400).json({ error: 'La contraseña nueva debe tener entre 12 y 72 caracteres' });
  }
  const { actual, nueva } = datos.data;
  const u = await Usuario.scope('conPassword').findByPk(req.user.id);
  if (!(await bcrypt.compare(actual, u.password_hash))) {
    return res.status(400).json({ error: 'La contraseña actual no es correcta' });
  }
  if (actual === nueva) {
    return res.status(400).json({ error: 'La contraseña nueva debe ser distinta a la actual' });
  }
  const password_hash = await bcrypt.hash(nueva, 12);
  await sequelize.transaction(async (t) => {
    await u.update({ password_hash, debe_cambiar_password: false }, { transaction: t });
    await registrarBitacora(
      {
        empresa_id: u.empresa_id, actor_id: u.id, accion: 'password_cambiada',
        entidad: 'usuario', entidad_id: u.id, detalle: {}, ip: req.ip,
      },
      { transaction: t }
    );
  });
  res.json({ ok: true });
});

const registroLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Demasiados intentos de registro. Intenta más tarde.' },
});

const registroSchema = z.object({
  nombre: z.string().trim().min(2).max(150),
  email: z.string().trim().toLowerCase().max(200).pipe(z.email()),
  password: z.string().min(12).max(72),
  codigo_empresa: z.string().trim().toUpperCase().min(1).max(40),
});

router.post('/registro', registroLimiter, async (req, res) => {
  const datos = registroSchema.safeParse(req.body);
  if (!datos.success) {
    return res.status(400).json({
      error:
        'Revisa los datos: nombre, correo válido y contraseña de 12 a 72 caracteres',
    });
  }
  const { nombre, email, password, codigo_empresa } = datos.data;

  const empresa = await Empresa.findOne({
    where: { configuracion: { codigo_registro: codigo_empresa } },
  });
  if (!empresa) {
    return res.status(403).json({ error: 'Código de empresa incorrecto' });
  }

  const sede = await Sede.findOne({
    where: { empresa_id: empresa.id },
    order: [['id', 'ASC']],
  });
  if (!sede) {
    return res
      .status(409)
      .json({ error: 'La empresa aún no tiene sede configurada' });
  }

  const password_hash = await bcrypt.hash(password, 12);
  let nuevo;
  try {
    nuevo = await Usuario.create({
      empresa_id: empresa.id,
      sede_id: sede.id,
      nombre,
      email,
      password_hash,
      rol: 'empleado',
      estado: 'pendiente',
      debe_cambiar_password: false,
    });
  } catch (e) {
    if (e instanceof UniqueConstraintError) {
      return res.status(409).json({ error: 'Ese correo ya está registrado' });
    }
    throw e;
  }

  avisos.cuentaNueva(nuevo);
  res.status(201).json({
    ok: true,
    mensaje:
      'Solicitud enviada. El administrador debe aprobar tu cuenta antes de que puedas marcar.',
  });
});

module.exports = router;