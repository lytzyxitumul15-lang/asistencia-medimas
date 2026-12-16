const express = require('express');
const { z } = require('zod');
const {
  requireAuth,
  requireActivo,
  requireRol,
} = require('../middlewares/auth');
const { Jornada, Usuario, Sede } = require('../models');
const { distanciasPorDia, cercaDelBorde } = require('../services/distancias');
const { hoyGuatemala } = require('../services/fechas');

const router = express.Router();
router.use(requireAuth, requireActivo);

const DIA_MS = 86400000;
const fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const ESTADOS = [
  'a_tiempo', 'tardanza', 'tardanza_grave', 'salida_anticipada', 'ausente',
  'incompleto', 'pendiente', 'en_curso', 'libre', 'sin_actividad', 'no_laborable', 'asueto',
  'permiso', 'comision', 'descanso', 'vacaciones',
];

const ATRIBUTOS = [
  'fecha', 'estado', 'hora_entrada', 'hora_salida', 'minutos_retraso',
  'minutos_salida_anticipada', 'minutos_fuera', 'minutos_comision', 'minutos_trabajados',
  'cerrada', 'turno_id',
];

// Valida el rango: fechas reales, desde <= hasta y un máximo de días.
// Sin parámetros, devuelve el día de hoy.
function resolverRango(desdeIn, hastaIn, maxDias) {
  const hoy = hoyGuatemala();
  const desde = desdeIn ?? hastaIn ?? hoy;
  const hasta = hastaIn ?? desdeIn ?? hoy;
  const d = Date.parse(`${desde}T00:00:00Z`);
  const h = Date.parse(`${hasta}T00:00:00Z`);
  if (Number.isNaN(d) || Number.isNaN(h)) return { error: 'Fecha inválida' };
  if (new Date(d).toISOString().slice(0, 10) !== desde ||
      new Date(h).toISOString().slice(0, 10) !== hasta) {
    return { error: 'Fecha inválida' };
  }
  if (d > h) return { error: 'La fecha "desde" no puede ser posterior a "hasta"' };
  if ((h - d) / DIA_MS + 1 > maxDias) {
    return { error: `El rango máximo es de ${maxDias} días` };
  }
  return { desde, hasta };
}

const miasSchema = z.object({ desde: fecha.optional(), hasta: fecha.optional() });

router.get('/mias', async (req, res) => {
  const parsed = miasSchema.safeParse(req.query);
  if (!parsed.success) return res.status(400).json({ error: 'Parámetros inválidos' });
  const r = resolverRango(parsed.data.desde, parsed.data.hasta, 93);
  if (r.error) return res.status(400).json({ error: r.error });

  const { Op } = require('sequelize');
  const jornadas = await Jornada.findAll({
    where: { usuario_id: req.user.id, fecha: { [Op.between]: [r.desde, r.hasta] } },
    attributes: ATRIBUTOS,
    order: [['fecha', 'DESC']],
  });
  res.json({ desde: r.desde, hasta: r.hasta, jornadas });
});

const adminSchema = z.object({
  desde: fecha.optional(),
  hasta: fecha.optional(),
  usuario_id: z.coerce.number().int().positive().optional(),
  sede_id: z.coerce.number().int().positive().optional(),
  estado: z.enum(ESTADOS).optional(),
});

router.get('/', requireRol('admin'), async (req, res) => {
  const parsed = adminSchema.safeParse(req.query);
  if (!parsed.success) return res.status(400).json({ error: 'Parámetros inválidos' });
  const { usuario_id, sede_id, estado } = parsed.data;
  const r = resolverRango(parsed.data.desde, parsed.data.hasta, 366);
  if (r.error) return res.status(400).json({ error: r.error });

  const { Op } = require('sequelize');
  const jornadas = await Jornada.findAll({
    where: {
      empresa_id: req.user.empresa_id,
      fecha: { [Op.between]: [r.desde, r.hasta] },
      ...(usuario_id ? { usuario_id } : {}),
      ...(estado ? { estado } : {}),
    },
    attributes: ['usuario_id', ...ATRIBUTOS],
    include: [{
      model: Usuario,
      attributes: ['nombre', 'email', 'sede_id'],
      required: true,
      ...(sede_id ? { where: { sede_id } } : {}),
    }],
    order: [['fecha', 'DESC'], ['usuario_id', 'ASC']],
    limit: 2000,
  });

  // Distancia a la sede al entrar y al salir, para ver quién marca pegado al límite
  const ids = [...new Set(jornadas.map((j) => j.usuario_id))];
  const [dist, sedes] = await Promise.all([
    distanciasPorDia(ids, r.desde, r.hasta),
    Sede.findAll({ where: { empresa_id: req.user.empresa_id }, attributes: ['id', 'radio_m'], raw: true }),
  ]);
  const radioPorSede = new Map(sedes.map((s) => [s.id, s.radio_m]));

  res.json({
    desde: r.desde,
    hasta: r.hasta,
    total: jornadas.length,
    jornadas: jornadas.map((j) => {
      const { Usuario: u, ...resto } = j.toJSON();
      const d = dist.get(`${j.usuario_id}|${j.fecha}`) || { entrada: null, salida: null };
      const radio = radioPorSede.get(u?.sede_id) ?? null;
      return {
        ...resto,
        nombre: u?.nombre ?? null,
        email: u?.email ?? null,
        distancia_entrada: d.entrada,
        distancia_salida: d.salida,
        radio_m: radio,
        cerca_del_borde: cercaDelBorde(d.entrada, radio) || cercaDelBorde(d.salida, radio),
      };
    }),
  });
});

module.exports = router;
