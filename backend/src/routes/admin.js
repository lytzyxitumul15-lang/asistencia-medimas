const express = require('express');
const { z } = require('zod');
const {
  requireAuth,
  requireActivo,
  requireRol,
} = require('../middlewares/auth');
const {
  sequelize, Usuario, Sede, Turno, AsignacionTurno, Marcaje, Bitacora,
} = require('../models');
const { verificarCadena } = require('../services/hashChain');
const { verificarCadenaBitacora } = require('../services/hashBitacora');
const { ErrorNegocio } = require('../services/marcajes');
const { registrarBitacora } = require('../services/bitacora');
const { hoyGuatemala } = require('../services/fechas');
const { recalcularJornada } = require('../services/jornadas');
const { Op } = require('sequelize');

const router = express.Router();
router.use(requireAuth, requireActivo, requireRol('admin'));

const ESTADOS = ['pendiente', 'activo', 'inactivo'];
const idSchema = z.coerce.number().int().positive();

router.get('/usuarios', async (req, res) => {
  const { estado } = req.query;
  if (estado !== undefined && !ESTADOS.includes(estado)) {
    return res.status(400).json({ error: 'Estado inválido' });
  }
  const usuarios = await Usuario.findAll({
    where: { empresa_id: req.user.empresa_id, ...(estado ? { estado } : {}) },
    attributes: ['id', 'nombre', 'email', 'rol', 'estado', 'sede_id', 'createdAt'],
    order: [['id', 'ASC']],
  });

  // Turno vigente hoy de cada usuario
  const hoy = hoyGuatemala();
  const asignaciones = await AsignacionTurno.findAll({
    where: {
      usuario_id: { [Op.in]: usuarios.map((u) => u.id) },
      vigente_desde: { [Op.lte]: hoy },
      [Op.or]: [{ vigente_hasta: null }, { vigente_hasta: { [Op.gte]: hoy } }],
    },
    include: [{ model: Turno, required: true }],
    order: [['vigente_desde', 'DESC'], ['id', 'DESC']],
  });
  const turnoDe = new Map();
  for (const a of asignaciones) {
    if (!turnoDe.has(a.usuario_id)) {
      turnoDe.set(a.usuario_id, {
        id: a.Turno.id, nombre: a.Turno.nombre, dias_semana: a.Turno.dias_semana, desde: a.vigente_desde,
      });
    }
  }
  res.json({
    usuarios: usuarios.map((u) => ({ ...u.toJSON(), turno: turnoDe.get(u.id) || null })),
  });
});

// Turnos disponibles para asignar
router.get('/turnos', async (req, res) => {
  const turnos = await Turno.findAll({
    where: { empresa_id: req.user.empresa_id, activo: true },
    attributes: ['id', 'nombre', 'sede_id', 'hora_entrada', 'hora_salida', 'dias_semana', 'tolerancia_min'],
    order: [['id', 'ASC']],
    raw: true,
  });
  res.json({
    hoy: hoyGuatemala(),
    turnos: turnos.map((t) => ({ ...t, hora_entrada: String(t.hora_entrada).slice(0, 5), hora_salida: String(t.hora_salida).slice(0, 5) })),
  });
});

const cambioTurnoSchema = z.object({
  turno_id: z.number().int().positive(),
  vigente_desde: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

// Cambio permanente de turno: solo turno y fecha de inicio. El turno anterior termina el día antes.
router.post('/usuarios/:id/turno', async (req, res) => {
  const id = idSchema.safeParse(req.params.id);
  const body = cambioTurnoSchema.safeParse(req.body ?? {});
  if (!id.success || !body.success) return res.status(400).json({ error: 'Datos inválidos' });
  const { turno_id, vigente_desde } = body.data;
  const hoy = hoyGuatemala();
  if (vigente_desde < hoy) {
    return res.status(422).json({ error: 'El cambio solo puede empezar hoy o en una fecha futura. Los días ya cerrados conservan su turno.' });
  }
  const admin = req.user;
  try {
    await sequelize.transaction(async (t) => {
      const u = await Usuario.findOne({
        where: { id: id.data, empresa_id: admin.empresa_id, rol: 'empleado', estado: 'activo' },
        transaction: t,
        lock: t.LOCK.UPDATE,
      });
      if (!u) throw new ErrorNegocio('usuario_inexistente', 'No existe un empleado activo con ese id', 404);
      const turno = await Turno.findOne({
        where: { id: turno_id, empresa_id: admin.empresa_id, activo: true },
        transaction: t,
      });
      if (!turno || (turno.sede_id && turno.sede_id !== u.sede_id)) {
        throw new ErrorNegocio('turno_invalido', 'El turno no existe o no pertenece a la sede del empleado', 422);
      }
      const futuras = await AsignacionTurno.count({
        where: { usuario_id: u.id, vigente_desde: { [Op.gte]: vigente_desde } },
        transaction: t,
      });
      if (futuras > 0) {
        throw new ErrorNegocio('cambio_programado', 'Ya hay un cambio de turno programado desde esa fecha o después', 409);
      }
      const abiertas = await AsignacionTurno.findAll({
        where: {
          usuario_id: u.id,
          vigente_desde: { [Op.lt]: vigente_desde },
          [Op.or]: [{ vigente_hasta: null }, { vigente_hasta: { [Op.gte]: vigente_desde } }],
        },
        transaction: t,
      });
      if (abiertas.some((a) => a.turno_id === turno.id && a.vigente_hasta === null)) {
        throw new ErrorNegocio('mismo_turno', 'El empleado ya tiene ese turno', 409);
      }
      const anterior = new Date(Date.parse(`${vigente_desde}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);
      for (const a of abiertas) await a.update({ vigente_hasta: anterior }, { transaction: t });
      await AsignacionTurno.create(
        { usuario_id: u.id, turno_id: turno.id, vigente_desde },
        { transaction: t }
      );
      await registrarBitacora(
        {
          empresa_id: admin.empresa_id,
          actor_id: admin.id,
          accion: 'turno_cambiado',
          entidad: 'usuario',
          entidad_id: u.id,
          detalle: { turno_id: turno.id, vigente_desde, turnos_cerrados: abiertas.map((a) => a.turno_id) },
          ip: req.ip,
        },
        { transaction: t }
      );
      if (vigente_desde === hoy) await recalcularJornada(u, hoy, { transaction: t });
    });
    res.json({ ok: true });
  } catch (e) {
    if (e instanceof ErrorNegocio) return res.status(e.estado || 400).json({ error: e.message, codigo: e.codigo });
    throw e;
  }
});

const aprobarSchema = z.object({
  sede_id: z.number().int().positive().optional(),
  turno_id: z.number().int().positive().nullable().optional(),
  vigente_desde: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

router.post('/usuarios/:id/aprobar', async (req, res) => {
  const id = idSchema.safeParse(req.params.id);
  const body = aprobarSchema.safeParse(req.body ?? {});
  if (!id.success || !body.success) {
    return res.status(400).json({ error: 'Datos inválidos' });
  }
  const admin = req.user;
  const { sede_id, turno_id, vigente_desde } = body.data;

  const aprobado = await sequelize.transaction(async (t) => {
    const u = await Usuario.findOne({
      where: { id: id.data, empresa_id: admin.empresa_id },
      transaction: t,
      lock: t.LOCK.UPDATE,
    });
    if (!u) {
      throw new ErrorNegocio('usuario_inexistente', 'No existe ese usuario', 404);
    }
    if (u.estado !== 'pendiente') {
      throw new ErrorNegocio(
        'estado_invalido',
        'Solo se pueden aprobar cuentas pendientes',
        409,
        { estado_actual: u.estado }
      );
    }

    const sede = await Sede.findOne({
      where: { id: sede_id ?? u.sede_id, empresa_id: admin.empresa_id },
      transaction: t,
    });
    if (!sede) {
      throw new ErrorNegocio('sede_invalida', 'La sede no existe', 422);
    }

    let turno = null;
    if (turno_id) {
      turno = await Turno.findOne({
        where: { id: turno_id, empresa_id: admin.empresa_id, activo: true },
        transaction: t,
      });
      if (!turno || (turno.sede_id && turno.sede_id !== sede.id)) {
        throw new ErrorNegocio(
          'turno_invalido',
          'El turno no existe o no pertenece a la sede',
          422
        );
      }
    }

    const desde = vigente_desde ?? hoyGuatemala();
    await u.update(
      {
        estado: 'activo',
        sede_id: sede.id,
        aprobado_por: admin.id,
        aprobado_en: new Date(),
      },
      { transaction: t }
    );
    if (turno) {
      await AsignacionTurno.create(
        { usuario_id: u.id, turno_id: turno.id, vigente_desde: desde },
        { transaction: t }
      );
    }
    await registrarBitacora(
      {
        empresa_id: admin.empresa_id,
        actor_id: admin.id,
        accion: 'usuario_aprobado',
        entidad: 'usuario',
        entidad_id: u.id,
        detalle: {
          sede_id: sede.id,
          turno_id: turno ? turno.id : null,
          vigente_desde: turno ? desde : null,
        },
        ip: req.ip,
      },
      { transaction: t }
    );
    return u;
  });

  res.json({
    ok: true,
    usuario: {
      id: aprobado.id,
      nombre: aprobado.nombre,
      email: aprobado.email,
      estado: aprobado.estado,
      sede_id: aprobado.sede_id,
    },
  });
});

const rechazarSchema = z.object({
  motivo: z.string().trim().max(300).optional(),
});

router.post('/usuarios/:id/rechazar', async (req, res) => {
  const id = idSchema.safeParse(req.params.id);
  const body = rechazarSchema.safeParse(req.body ?? {});
  if (!id.success || !body.success) {
    return res.status(400).json({ error: 'Datos inválidos' });
  }
  const admin = req.user;

  const rechazado = await sequelize.transaction(async (t) => {
    const u = await Usuario.findOne({
      where: { id: id.data, empresa_id: admin.empresa_id },
      transaction: t,
      lock: t.LOCK.UPDATE,
    });
    if (!u) {
      throw new ErrorNegocio('usuario_inexistente', 'No existe ese usuario', 404);
    }
    if (u.estado !== 'pendiente') {
      throw new ErrorNegocio(
        'estado_invalido',
        'Solo se pueden rechazar cuentas pendientes',
        409,
        { estado_actual: u.estado }
      );
    }
    await u.update({ estado: 'inactivo' }, { transaction: t });
    await registrarBitacora(
      {
        empresa_id: admin.empresa_id,
        actor_id: admin.id,
        accion: 'usuario_rechazado',
        entidad: 'usuario',
        entidad_id: u.id,
        detalle: { motivo: body.data.motivo ?? null },
        ip: req.ip,
      },
      { transaction: t }
    );
    return u;
  });

  res.json({ ok: true, usuario: { id: rechazado.id, estado: rechazado.estado } });
});

router.get('/auditoria/verificar', async (req, res) => {
  const empresa_id = req.user.empresa_id;
  const [marcajes, bitacora] = await Promise.all([
    Marcaje.findAll({ where: { empresa_id }, order: [['id', 'ASC']], raw: true }),
    Bitacora.findAll({ where: { empresa_id }, order: [['id', 'ASC']], raw: true }),
  ]);
  const rm = verificarCadena(marcajes);
  const rb = verificarCadenaBitacora(bitacora);
  res.json({
    ok: rm.ok && rb.ok,
    marcajes: { registros: marcajes.length, ...rm },
    bitacora: { registros: bitacora.length, ...rb },
    verificado_en: new Date().toISOString(),
  });
});

module.exports = router;