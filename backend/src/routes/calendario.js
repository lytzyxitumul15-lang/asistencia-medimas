const express = require('express');
const { Op } = require('sequelize');
const { z } = require('zod');
const { requireAuth, requireActivo, requireRol } = require('../middlewares/auth');
const { sequelize, Usuario, Solicitud, Asueto } = require('../models');
const { registrarBitacora } = require('../services/bitacora');
const { recalcularJornada } = require('../services/jornadas');
const { hoyGuatemala, horaLocalADate } = require('../services/fechas');
const { sumarDias } = require('../services/solicitudes');

const router = express.Router();
router.use(requireAuth, requireActivo, requireRol('admin'));

const DIA_MS = 24 * 60 * 60 * 1000;
const FECHA = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const MAX_DIAS = 31;

function validaFecha(f) {
  const [y, m, d] = f.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

// Recalcula las jornadas de ese día para todos los empleados activos (solo hoy o días pasados;
// los futuros los calcula el cierre diario).
async function recalcularDia(empresa_id, fecha, transaction) {
  if (fecha > hoyGuatemala()) return;
  const usuarios = await Usuario.findAll({
    where: { empresa_id, rol: 'empleado', estado: 'activo' },
    transaction,
  });
  for (const u of usuarios) {
    const desde = u.aprobado_en || u.createdAt;
    if (desde && horaLocalADate(fecha, '00:00').getTime() + DIA_MS <= new Date(desde).getTime()) continue;
    await recalcularJornada(u, fecha, { transaction });
  }
}

// Asuetos y solicitudes aprobadas de un mes ('AAAA-MM')
router.get('/', async (req, res) => {
  const mes = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).safeParse(req.query.mes);
  if (!mes.success) return res.status(400).json({ error: 'Mes inválido' });
  const [y, m] = mes.data.split('-').map(Number);
  const desde = `${mes.data}-01`;
  const hasta = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  const empresa_id = req.user.empresa_id;

  const [asuetos, solicitudes] = await Promise.all([
    Asueto.findAll({
      where: { empresa_id, fecha: { [Op.between]: [desde, hasta] } },
      order: [['fecha', 'ASC']],
      raw: true,
    }),
    Solicitud.findAll({
      where: {
        empresa_id,
        estado: 'aprobada',
        tipo: { [Op.in]: ['permiso', 'vacaciones', 'comision', 'cambio_turno', 'cambio_dia'] },
        [Op.or]: [
          { fecha_desde: { [Op.lte]: hasta }, fecha_hasta: { [Op.gte]: desde } },
          { tipo: 'cambio_dia', fecha_descanso: { [Op.between]: [desde, hasta] } },
        ],
      },
      include: [{ model: Usuario, as: 'empleado', attributes: ['id', 'nombre'] }],
      order: [['fecha_desde', 'ASC'], ['id', 'ASC']],
    }),
  ]);

  res.json({
    mes: mes.data,
    asuetos: asuetos.map((a) => ({ id: a.id, fecha: a.fecha, nombre: a.nombre })),
    solicitudes: solicitudes.map((s) => ({
      id: Number(s.id),
      tipo: s.tipo,
      empleado: s.empleado ? s.empleado.nombre : null,
      fecha_desde: s.fecha_desde,
      fecha_hasta: s.fecha_hasta,
      fecha_descanso: s.fecha_descanso,
      hora_desde: s.hora_desde,
      hora_hasta: s.hora_hasta,
    })),
  });
});

const crearSchema = z.object({
  fecha: FECHA,
  fecha_hasta: FECHA.optional(),
  nombre: z.string().trim().min(1, 'Escribe el nombre del asueto').max(120),
});

router.post('/asuetos', async (req, res) => {
  const p = crearSchema.safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: p.error.issues[0].message });
  const { fecha, nombre } = p.data;
  const hasta = p.data.fecha_hasta || fecha;
  if (!validaFecha(fecha) || !validaFecha(hasta)) return res.status(400).json({ error: 'Fecha inválida' });
  if (hasta < fecha) return res.status(400).json({ error: 'La fecha final no puede ser antes de la inicial' });

  const dias = [];
  for (let d = fecha; d <= hasta && dias.length <= MAX_DIAS; d = sumarDias(d, 1)) dias.push(d);
  if (dias.length > MAX_DIAS) return res.status(400).json({ error: `Máximo ${MAX_DIAS} días seguidos` });

  const empresa_id = req.user.empresa_id;
  try {
    const creados = await sequelize.transaction(async (t) => {
      const existentes = await Asueto.findAll({
        where: { empresa_id, fecha: { [Op.in]: dias } },
        attributes: ['fecha'],
        raw: true,
        transaction: t,
      });
      const ya = new Set(existentes.map((e) => e.fecha));
      const nuevos = dias.filter((d) => !ya.has(d));
      if (!nuevos.length) {
        const err = new Error('Ya hay un asueto en esa fecha');
        err.status = 409;
        throw err;
      }
      for (const d of nuevos) {
        await Asueto.create({ empresa_id, fecha: d, nombre, creado_por: req.user.id }, { transaction: t });
        await recalcularDia(empresa_id, d, t);
      }
      await registrarBitacora(
        {
          empresa_id, actor_id: req.user.id, accion: 'asueto_agregado', entidad: 'asueto', entidad_id: null,
          detalle: { nombre, fechas: nuevos }, ip: req.ip,
        },
        { transaction: t }
      );
      return nuevos;
    });
    res.status(201).json({ ok: true, fechas: creados });
  } catch (e) {
    if (e.status) return res.status(e.status).json({ error: e.message });
    throw e;
  }
});

router.delete('/asuetos/:id', async (req, res) => {
  const id = z.coerce.number().int().positive().safeParse(req.params.id);
  if (!id.success) return res.status(400).json({ error: 'Identificador inválido' });
  const empresa_id = req.user.empresa_id;
  const ok = await sequelize.transaction(async (t) => {
    const a = await Asueto.findOne({ where: { id: id.data, empresa_id }, transaction: t });
    if (!a) return false;
    const { fecha, nombre } = a;
    await a.destroy({ transaction: t });
    await recalcularDia(empresa_id, fecha, t);
    await registrarBitacora(
      {
        empresa_id, actor_id: req.user.id, accion: 'asueto_eliminado', entidad: 'asueto', entidad_id: id.data,
        detalle: { nombre, fecha }, ip: req.ip,
      },
      { transaction: t }
    );
    return true;
  });
  if (!ok) return res.status(404).json({ error: 'Asueto no encontrado' });
  res.json({ ok: true });
});

module.exports = router;
