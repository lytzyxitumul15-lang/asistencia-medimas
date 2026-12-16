const express = require('express');
const { Op } = require('sequelize');
const { z } = require('zod');
const { requireAuth, requireActivo, requireRol } = require('../middlewares/auth');
const {
  sequelize, Usuario, Turno, Solicitud, SolicitudAdjunto, Marcaje,
} = require('../models');
const { ErrorSolicitud } = require('../services/errores');
const { aplicarCorreccion } = require('../services/correcciones');
const { NO_ANULADO } = require('../services/anulados');
const { horaLocalADate } = require('../services/fechas');
const { registrarBitacora } = require('../services/bitacora');
const { hoyGuatemala, diaSemanaGuatemala } = require('../services/fechas');
const { generarConstancia } = require('../services/constancia');
const { validarAdjunto } = require('../services/adjuntos');
const { turnoVigente, recalcularJornada } = require('../services/jornadas');
const { recalcularAfectadas, sumarDias } = require('../services/solicitudes');
const avisos = require('../services/avisos');

const router = express.Router();
router.use(requireAuth, requireActivo);
// Solo la creación admite cuerpos grandes (documento adjunto); el resto, el límite normal
router.use((req, res, next) =>
  req.method === 'POST' && req.path === '/' ? next() : express.json({ limit: '100kb' })(req, res, next)
);

const MAX_ATRAS_DIAS = 31;
const MAX_ADELANTE_DIAS = 366;
const MAX_RANGO_PERMISO = 62;
const TIPOS = ['permiso', 'vacaciones', 'comision', 'cambio_turno', 'cambio_dia', 'correccion'];
const ESTADOS = ['pendiente', 'aprobada', 'rechazada', 'cancelada', 'revocada'];


const idSchema = z.coerce.number().int().positive();
const fechaReal = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(
  (f) => new Date(`${f}T00:00:00Z`).toISOString().slice(0, 10) === f,
  'Fecha inválida'
);
const hora = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Hora inválida');
const texto = (max) => z.string().trim().max(max);

const crearSchema = z.object({
  tipo: z.enum(TIPOS),
  usuario_id: idSchema.optional(),
  fecha_desde: fechaReal,
  fecha_hasta: fechaReal.optional(),
  hora_desde: hora.optional(),
  hora_hasta: hora.optional(),
  turno_id: idSchema.optional(),
  con_usuario_id: idSchema.optional(),
  fecha_descanso: fechaReal.optional(),
  motivo: texto(500).optional(),
  nota: texto(300).optional(),
  pago: texto(300).optional(),
  marcaje_tipo: z.enum(['entrada', 'salida_temporal', 'regreso', 'salida']).optional(),
  marcaje_id: idSchema.optional(),
  adjunto: z.object({ nombre: z.string().max(200).optional(), datos_base64: z.string() }).optional(),
});

const diasEntre = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);

// Datos listos para el frontend (nunca incluye el contenido del adjunto)
const INCLUDE_FICHA = [
  { model: Usuario, as: 'empleado', attributes: ['id', 'nombre'] },
  { model: Usuario, as: 'companero', attributes: ['id', 'nombre'] },
  { model: Usuario, as: 'resolutor', attributes: ['id', 'nombre'] },
  { model: Turno, as: 'turno', attributes: ['id', 'nombre', 'hora_entrada', 'hora_salida'] },
  { model: SolicitudAdjunto, as: 'adjuntos', attributes: ['id', 'nombre', 'mime', 'tamano'] },
];

function ficha(s) {
  const hm = (t) => (t ? String(t).slice(0, 5) : null);
  return {
    id: Number(s.id),
    tipo: s.tipo,
    estado: s.estado,
    retroactiva: s.retroactiva,
    usuario_id: s.usuario_id,
    empleado: s.empleado ? s.empleado.nombre : null,
    fecha_desde: s.fecha_desde,
    fecha_hasta: s.fecha_hasta,
    hora_desde: hm(s.hora_desde),
    hora_hasta: hm(s.hora_hasta),
    turno: s.turno
      ? { id: s.turno.id, nombre: s.turno.nombre, hora_entrada: hm(s.turno.hora_entrada), hora_salida: hm(s.turno.hora_salida) }
      : null,
    con_usuario_id: s.con_usuario_id,
    companero: s.companero ? s.companero.nombre : null,
    fecha_descanso: s.fecha_descanso,
    motivo: s.motivo,
    nota: s.nota,
    pago: s.pago,
    marcaje_tipo: s.marcaje_tipo,
    marcaje_id: s.marcaje_id ? Number(s.marcaje_id) : null,
    adjunto: s.adjuntos && s.adjuntos[0]
      ? { id: Number(s.adjuntos[0].id), nombre: s.adjuntos[0].nombre, mime: s.adjuntos[0].mime, tamano: s.adjuntos[0].tamano }
      : null,
    resuelta_por: s.resolutor ? s.resolutor.nombre : null,
    resuelta_en: s.resuelta_en,
    nota_resolucion: s.nota_resolucion,
    creada_en: s.createdAt,
    creada_por_admin: s.creada_por !== s.usuario_id,
  };
}

// Vacaciones: días laborables a gozar y fecha de vuelta a labores, según el turno del empleado
async function completar(fichas) {
  for (const f of fichas) {
    if (f.tipo !== 'vacaciones') continue;
    const turno = await turnoVigente(f.usuario_id, f.fecha_desde);
    const labora = (fecha) => !turno || turno.dias_semana.includes(diaSemanaGuatemala(fecha));
    let dias = 0;
    for (let d = f.fecha_desde; d <= f.fecha_hasta; d = sumarDias(d, 1)) if (labora(d)) dias += 1;
    let vuelta = sumarDias(f.fecha_hasta, 1);
    for (let i = 0; i < 14 && !labora(vuelta); i += 1) vuelta = sumarDias(vuelta, 1);
    f.dias = dias;
    f.vuelta = vuelta;
  }
  return fichas;
}

async function cargarFicha(id, opts = {}) {
  const s = await Solicitud.findByPk(id, { include: INCLUDE_FICHA, ...opts });
  return s ? (await completar([ficha(s)]))[0] : null;
}

// Un cambio de turno entre empleados necesita que ambos tengan turno ese día
async function exigirTurnos(s, transaction) {
  if (s.tipo !== 'cambio_turno' || !s.con_usuario_id) return;
  const [a, b] = await Promise.all([
    turnoVigente(s.usuario_id, s.fecha_desde, { transaction }),
    turnoVigente(s.con_usuario_id, s.fecha_desde, { transaction }),
  ]);
  if (!a || !b) {
    throw new ErrorSolicitud(409, 'Ambos empleados necesitan un turno asignado para intercambiar');
  }
}

async function hayChoque(d, transaction) {
  const base = { estado: { [Op.in]: ['pendiente', 'aprobada'] } };
  const dentro = { fecha_desde: { [Op.lte]: d.fecha_hasta }, fecha_hasta: { [Op.gte]: d.fecha_desde } };
  let donde;
  if (d.tipo === 'cambio_dia') {
    donde = { ...base, usuario_id: d.usuario_id, tipo: 'cambio_dia', [Op.or]: [{ fecha_desde: d.fecha_desde }, { fecha_descanso: d.fecha_descanso }] };
  } else if (d.tipo === 'correccion') {
    donde = {
      ...base, usuario_id: d.usuario_id, tipo: 'correccion', fecha_desde: d.fecha_desde,
      [Op.or]: [
        ...(d.marcaje_id ? [{ marcaje_id: d.marcaje_id }] : []),
        ...(d.marcaje_tipo ? [{ marcaje_tipo: d.marcaje_tipo, marcaje_id: null }] : []),
      ],
    };
  } else if (d.tipo === 'cambio_turno') {
    const ids = [d.usuario_id, d.con_usuario_id].filter(Boolean);
    donde = { ...base, tipo: 'cambio_turno', ...dentro, [Op.or]: [{ usuario_id: { [Op.in]: ids } }, { con_usuario_id: { [Op.in]: ids } }] };
  } else {
    donde = { ...base, usuario_id: d.usuario_id, tipo: d.tipo, ...dentro };
  }
  const otras = await Solicitud.findAll({ where: donde, transaction });
  if (d.tipo !== 'permiso') return otras.length > 0;
  // Dos permisos parciales del mismo día pueden convivir si sus horas no se cruzan
  return otras.some((o) => {
    if (!o.hora_desde || !d.hora_desde) return true;
    return String(o.hora_desde).slice(0, 5) < d.hora_hasta && d.hora_desde < String(o.hora_hasta).slice(0, 5);
  });
}

// ---------- Empleado ----------

// Turnos y compañeros para los formularios
router.get('/opciones', async (req, res) => {
  const [turnos, companeros] = await Promise.all([
    Turno.findAll({
      where: { empresa_id: req.user.empresa_id, activo: true },
      attributes: ['id', 'nombre', 'hora_entrada', 'hora_salida'],
      order: [['hora_entrada', 'ASC']],
      raw: true,
    }),
    Usuario.findAll({
      where: { empresa_id: req.user.empresa_id, rol: 'empleado', estado: 'activo', id: { [Op.ne]: req.user.id } },
      attributes: ['id', 'nombre'],
      order: [['nombre', 'ASC']],
      raw: true,
    }),
  ]);
  res.json({
    hoy: hoyGuatemala(),
    turnos: turnos.map((t) => ({ ...t, hora_entrada: String(t.hora_entrada).slice(0, 5), hora_salida: String(t.hora_salida).slice(0, 5) })),
    companeros,
  });
});

// Marcajes de los últimos 31 días que se pueden corregir (los vigentes, sin los anulados)
router.get('/marcajes-corregibles', async (req, res) => {
  const q = z.object({ usuario_id: idSchema.optional() }).safeParse(req.query);
  if (!q.success) return res.status(400).json({ error: 'Parámetros inválidos' });
  if (q.data.usuario_id && q.data.usuario_id !== req.user.id && req.user.rol !== 'admin') {
    return res.status(403).json({ error: 'No autorizado' });
  }
  const usuario_id = q.data.usuario_id || req.user.id;
  const desde = new Date(Date.now() - 31 * 86400000);
  const filas = await Marcaje.findAll({
    where: {
      empresa_id: req.user.empresa_id, usuario_id, estado_validacion: 'valido',
      [Op.and]: [NO_ANULADO], hora_efectiva: { [Op.gte]: desde },
    },
    attributes: ['id', 'tipo', 'hora_efectiva', 'origen'],
    order: [['hora_efectiva', 'DESC']],
    limit: 120,
    raw: true,
  });
  res.json(filas.map((m) => ({ ...m, id: Number(m.id) })));
});

router.get('/mias', async (req, res) => {
  const filas = await Solicitud.findAll({
    where: {
      empresa_id: req.user.empresa_id,
      [Op.or]: [{ usuario_id: req.user.id }, { con_usuario_id: req.user.id }],
    },
    include: INCLUDE_FICHA,
    order: [['id', 'DESC']],
    limit: 100,
  });
  // Quien es el compañero de un intercambio ve el aviso, pero no los datos del permiso del otro
  res.json(
    await completar(filas.map((s) => {
      const f = ficha(s);
      f.como_companero = s.usuario_id !== req.user.id;
      if (f.como_companero) {
        f.motivo = null;
        f.nota = null;
        f.adjunto = null;
      }
      return f;
    }))
  );
});

router.post('/', express.json({ limit: '8mb' }), async (req, res) => {
  const parsed = crearSchema.safeParse(req.body);
  if (!parsed.success) {
    const msg = parsed.error.issues[0]?.message || 'Datos inválidos';
    return res.status(400).json({ error: msg === 'Invalid input' ? 'Datos inválidos' : msg });
  }
  const d = parsed.data;
  const esAdmin = req.user.rol === 'admin';
  const empresa_id = req.user.empresa_id;
  const hoy = hoyGuatemala();

  try {
    if (d.usuario_id && d.usuario_id !== req.user.id && !esAdmin) {
      throw new ErrorSolicitud(403, 'No puedes crear solicitudes por otro empleado');
    }
    const usuario_id = d.usuario_id || req.user.id;
    const empleado = await Usuario.findOne({ where: { id: usuario_id, empresa_id, rol: 'empleado', estado: 'activo' } });
    if (!empleado) throw new ErrorSolicitud(404, 'Empleado no encontrado o inactivo');

    const datos = {
      empresa_id,
      usuario_id,
      creada_por: req.user.id,
      tipo: d.tipo,
      fecha_desde: d.fecha_desde,
      fecha_hasta: ['permiso', 'vacaciones'].includes(d.tipo) ? d.fecha_hasta || d.fecha_desde : d.fecha_desde,
      hora_desde: null,
      hora_hasta: null,
      turno_id: null,
      con_usuario_id: null,
      fecha_descanso: null,
      motivo: d.motivo || null,
      nota: d.nota || null,
      pago: d.pago || null,
    };
    if (datos.fecha_hasta < datos.fecha_desde) throw new ErrorSolicitud(400, 'La fecha final es anterior a la inicial');
    if (diasEntre(datos.fecha_desde, datos.fecha_hasta) + 1 > MAX_RANGO_PERMISO) {
      throw new ErrorSolicitud(400, `El permiso no puede pasar de ${MAX_RANGO_PERMISO} días`);
    }
    if (diasEntre(hoy, datos.fecha_desde) < -MAX_ATRAS_DIAS) {
      throw new ErrorSolicitud(400, `Solo se pueden registrar solicitudes de los últimos ${MAX_ATRAS_DIAS} días`);
    }
    if (diasEntre(hoy, datos.fecha_hasta) > MAX_ADELANTE_DIAS) {
      throw new ErrorSolicitud(400, 'La fecha está demasiado lejos');
    }
    datos.retroactiva = datos.fecha_desde < hoy;

    if (d.tipo === 'correccion') {
      if (datos.fecha_desde > hoy) throw new ErrorSolicitud(400, 'Solo se pueden corregir marcajes de hoy o de días pasados');
      if (!d.hora_desde) throw new ErrorSolicitud(400, 'Indica la hora correcta del marcaje');
      if (d.hora_hasta) throw new ErrorSolicitud(400, 'Datos inválidos');
      if (!d.motivo) throw new ErrorSolicitud(400, 'Explica qué pasó con el marcaje');
      if (Boolean(d.marcaje_id) === Boolean(d.marcaje_tipo)) {
        throw new ErrorSolicitud(400, 'Indica el marcaje que olvidaste o el que marcaste mal');
      }
      if (horaLocalADate(datos.fecha_desde, d.hora_desde).getTime() > Date.now()) {
        throw new ErrorSolicitud(400, 'La hora no puede estar en el futuro');
      }
      datos.hora_desde = d.hora_desde;
      if (d.marcaje_id) {
        const inicio = horaLocalADate(datos.fecha_desde, '00:00');
        const m = await Marcaje.findOne({
          where: {
            id: d.marcaje_id, usuario_id, estado_validacion: 'valido', [Op.and]: [NO_ANULADO],
            hora_efectiva: { [Op.gte]: inicio, [Op.lt]: new Date(inicio.getTime() + 86400000) },
          },
        });
        if (!m) throw new ErrorSolicitud(404, 'No se encontró ese marcaje en la fecha indicada');
        datos.marcaje_id = m.id;
        datos.marcaje_tipo = m.tipo;
      } else {
        datos.marcaje_tipo = d.marcaje_tipo;
      }
    } else if (d.tipo === 'vacaciones') {
      if (d.hora_desde || d.hora_hasta) throw new ErrorSolicitud(400, 'Las vacaciones son por días completos');
    } else if (d.tipo === 'permiso') {
      if (!d.motivo) throw new ErrorSolicitud(400, 'Indica el motivo del permiso');
      if (Boolean(d.hora_desde) !== Boolean(d.hora_hasta)) throw new ErrorSolicitud(400, 'Indica la hora de inicio y la de fin');
      if (d.hora_desde) {
        if (d.hora_desde >= d.hora_hasta) throw new ErrorSolicitud(400, 'La hora final debe ser posterior a la inicial');
        if (datos.fecha_desde !== datos.fecha_hasta) throw new ErrorSolicitud(400, 'Un permiso por horas es de un solo día');
        datos.hora_desde = d.hora_desde;
        datos.hora_hasta = d.hora_hasta;
      }
    } else if (d.tipo === 'comision') {
      if (!d.motivo) throw new ErrorSolicitud(400, 'Indica a dónde vas y el motivo de la comisión');
    } else if (d.tipo === 'cambio_turno') {
      if (Boolean(d.turno_id) === Boolean(d.con_usuario_id)) {
        throw new ErrorSolicitud(400, 'Elige un turno distinto o un compañero para intercambiar, no ambos');
      }
      if (d.turno_id) {
        const t = await Turno.findOne({ where: { id: d.turno_id, empresa_id, activo: true } });
        if (!t) throw new ErrorSolicitud(404, 'Turno no encontrado');
        datos.turno_id = t.id;
      } else {
        if (d.con_usuario_id === usuario_id) throw new ErrorSolicitud(400, 'Elige a otro compañero');
        const otro = await Usuario.findOne({ where: { id: d.con_usuario_id, empresa_id, rol: 'empleado', estado: 'activo' } });
        if (!otro) throw new ErrorSolicitud(404, 'Compañero no encontrado');
        datos.con_usuario_id = otro.id;
      }
    } else if (d.tipo === 'cambio_dia') {
      if (!d.fecha_descanso) throw new ErrorSolicitud(400, 'Indica el día de descanso que tomarás a cambio');
      if (d.fecha_descanso === d.fecha_desde) throw new ErrorSolicitud(400, 'El día de descanso debe ser distinto al día trabajado');
      if (diasEntre(hoy, d.fecha_descanso) < -MAX_ATRAS_DIAS || diasEntre(hoy, d.fecha_descanso) > MAX_ADELANTE_DIAS) {
        throw new ErrorSolicitud(400, 'La fecha de descanso está fuera de rango');
      }
      datos.fecha_descanso = d.fecha_descanso;
      datos.retroactiva = datos.fecha_desde < hoy || d.fecha_descanso < hoy;
    }

    let adjunto = null;
    if (d.adjunto) {
      if (!['permiso', 'vacaciones'].includes(d.tipo)) throw new ErrorSolicitud(400, 'Este tipo de solicitud no admite documento adjunto');
      const v = validarAdjunto(d.adjunto);
      if (!v.ok) throw new ErrorSolicitud(400, v.error);
      adjunto = v.adjunto;
    }

    if (await hayChoque(datos)) {
      throw new ErrorSolicitud(409, 'Ya existe una solicitud de este tipo para esas fechas');
    }
    await exigirTurnos(datos);

    const id = await sequelize.transaction(async (t) => {
      // El administrador registra directamente: queda aprobada y con su firma
      if (esAdmin) {
        datos.estado = 'aprobada';
        datos.resuelta_por = req.user.id;
        datos.resuelta_en = new Date();
      }
      const s = await Solicitud.create(datos, { transaction: t });
      if (adjunto) await SolicitudAdjunto.create({ ...adjunto, solicitud_id: s.id }, { transaction: t });
      await registrarBitacora(
        {
          empresa_id,
          actor_id: req.user.id,
          accion: esAdmin ? 'solicitud_registrada_admin' : 'solicitud_creada',
          entidad: 'solicitud',
          entidad_id: Number(s.id),
          detalle: {
            tipo: s.tipo, usuario_id, fecha_desde: s.fecha_desde, fecha_hasta: s.fecha_hasta,
            retroactiva: s.retroactiva, con_adjunto: Boolean(adjunto),
            ...(adjunto ? { adjunto_sha256: adjunto.sha256 } : {}),
          },
          ip: req.ip,
        },
        { transaction: t }
      );
      if (esAdmin) {
        if (s.tipo === 'correccion') await aplicarCorreccion(s, req.user, { transaction: t });
        else await recalcularAfectadas(s, recalcularJornada, { transaction: t });
      }
      return s.id;
    });
    if (!esAdmin) avisos.solicitudNueva(id);
    res.status(201).json(await cargarFicha(id));
  } catch (e) {
    if (e instanceof ErrorSolicitud) return res.status(e.status).json({ error: e.message });
    throw e;
  }
});

router.patch('/:id/cancelar', async (req, res) => {
  const id = idSchema.safeParse(req.params.id);
  if (!id.success) return res.status(400).json({ error: 'Identificador inválido' });
  const resultado = await sequelize.transaction(async (t) => {
    const s = await Solicitud.findOne({
      where: { id: id.data, empresa_id: req.user.empresa_id, usuario_id: req.user.id },
      lock: t.LOCK.UPDATE,
      transaction: t,
    });
    if (!s) return { status: 404, error: 'Solicitud no encontrada' };
    if (s.estado !== 'pendiente') return { status: 409, error: 'Solo se pueden cancelar solicitudes pendientes' };
    s.estado = 'cancelada';
    await s.save({ transaction: t });
    await registrarBitacora(
      { empresa_id: s.empresa_id, actor_id: req.user.id, accion: 'solicitud_cancelada', entidad: 'solicitud', entidad_id: Number(s.id), detalle: { tipo: s.tipo }, ip: req.ip },
      { transaction: t }
    );
    return { ok: true };
  });
  if (!resultado.ok) return res.status(resultado.status).json({ error: resultado.error });
  res.json(await cargarFicha(id.data));
});

// Descarga del documento: el dueño de la solicitud o el administrador
router.get('/:id/adjunto', async (req, res) => {
  const id = idSchema.safeParse(req.params.id);
  if (!id.success) return res.status(400).json({ error: 'Identificador inválido' });
  const s = await Solicitud.findOne({ where: { id: id.data, empresa_id: req.user.empresa_id } });
  if (!s || (req.user.rol !== 'admin' && s.usuario_id !== req.user.id)) {
    return res.status(404).json({ error: 'Documento no encontrado' });
  }
  const a = await SolicitudAdjunto.findOne({ where: { solicitud_id: s.id }, order: [['id', 'DESC']] });
  if (!a) return res.status(404).json({ error: 'Esta solicitud no tiene documento' });
  res.setHeader('Content-Type', a.mime);
  res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(a.nombre)}`);
  res.setHeader('Cache-Control', 'private, no-store');
  res.send(a.datos);
});

// Constancia en PDF de una solicitud aprobada: el dueño de la solicitud o el administrador
router.get('/:id/constancia', async (req, res) => {
  const id = idSchema.safeParse(req.params.id);
  if (!id.success) return res.status(400).json({ error: 'Identificador inválido' });
  const s = await Solicitud.findOne({
    where: { id: id.data, empresa_id: req.user.empresa_id },
    include: INCLUDE_FICHA,
  });
  if (!s || (req.user.rol !== 'admin' && s.usuario_id !== req.user.id)) {
    return res.status(404).json({ error: 'Solicitud no encontrada' });
  }
  if (s.estado !== 'aprobada') {
    return res.status(409).json({ error: 'La constancia solo está disponible para solicitudes aprobadas' });
  }
  const [datos] = await completar([ficha(s)]);
  const pdf = await generarConstancia(datos);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="constancia-${s.id}.pdf"`);
  res.setHeader('Cache-Control', 'private, no-store');
  res.send(pdf);
});

// ---------- Administrador ----------

router.get('/', requireRol('admin'), async (req, res) => {
  const q = z.object({
    estado: z.enum(ESTADOS).optional(),
    tipo: z.enum(TIPOS).optional(),
  }).safeParse(req.query);
  if (!q.success) return res.status(400).json({ error: 'Parámetros inválidos' });
  const filas = await Solicitud.findAll({
    where: {
      empresa_id: req.user.empresa_id,
      ...(q.data.estado ? { estado: q.data.estado } : {}),
      ...(q.data.tipo ? { tipo: q.data.tipo } : {}),
    },
    include: INCLUDE_FICHA,
    order: [['id', 'DESC']],
    limit: 300,
  });
  res.json(await completar(filas.map(ficha)));
});

const resolverSchema = z.object({
  decision: z.enum(['aprobar', 'rechazar']),
  nota: texto(300).optional(),
});

router.post('/:id/resolver', requireRol('admin'), async (req, res) => {
  const id = idSchema.safeParse(req.params.id);
  const body = resolverSchema.safeParse(req.body);
  if (!id.success || !body.success) return res.status(400).json({ error: 'Datos inválidos' });
  try {
    await sequelize.transaction(async (t) => {
      const s = await Solicitud.findOne({
        where: { id: id.data, empresa_id: req.user.empresa_id },
        lock: t.LOCK.UPDATE,
        transaction: t,
      });
      if (!s) throw new ErrorSolicitud(404, 'Solicitud no encontrada');
      if (s.estado !== 'pendiente') throw new ErrorSolicitud(409, 'La solicitud ya fue resuelta');
      const aprobar = body.data.decision === 'aprobar';
      if (aprobar) await exigirTurnos(s, t);
      s.estado = aprobar ? 'aprobada' : 'rechazada';
      s.resuelta_por = req.user.id;
      s.resuelta_en = new Date();
      s.nota_resolucion = body.data.nota || null;
      await s.save({ transaction: t });
      await registrarBitacora(
        {
          empresa_id: s.empresa_id, actor_id: req.user.id,
          accion: aprobar ? 'solicitud_aprobada' : 'solicitud_rechazada',
          entidad: 'solicitud', entidad_id: Number(s.id),
          detalle: { tipo: s.tipo, usuario_id: s.usuario_id, fecha_desde: s.fecha_desde, fecha_hasta: s.fecha_hasta, retroactiva: s.retroactiva },
          ip: req.ip,
        },
        { transaction: t }
      );
      if (aprobar) {
        if (s.tipo === 'correccion') await aplicarCorreccion(s, req.user, { transaction: t });
        else await recalcularAfectadas(s, recalcularJornada, { transaction: t });
      }
    });
    avisos.solicitudResuelta(id.data);
    res.json(await cargarFicha(id.data));
  } catch (e) {
    if (e instanceof ErrorSolicitud) return res.status(e.status).json({ error: e.message });
    throw e;
  }
});

// Quitar el efecto de una solicitud ya aprobada: los días vuelven a calcularse sin ella
router.post('/:id/revocar', requireRol('admin'), async (req, res) => {
  const id = idSchema.safeParse(req.params.id);
  const body = z.object({ nota: texto(300).optional() }).safeParse(req.body || {});
  if (!id.success || !body.success) return res.status(400).json({ error: 'Datos inválidos' });
  try {
    await sequelize.transaction(async (t) => {
      const s = await Solicitud.findOne({
        where: { id: id.data, empresa_id: req.user.empresa_id },
        lock: t.LOCK.UPDATE,
        transaction: t,
      });
      if (!s) throw new ErrorSolicitud(404, 'Solicitud no encontrada');
      if (s.estado !== 'aprobada') throw new ErrorSolicitud(409, 'Solo se pueden revocar solicitudes aprobadas');
      if (s.tipo === 'correccion') {
        throw new ErrorSolicitud(409, 'Una corrección aprobada no se puede revocar porque los marcajes no se borran. Registra otra corrección');
      }
      s.estado = 'revocada';
      s.resuelta_por = req.user.id;
      s.resuelta_en = new Date();
      s.nota_resolucion = body.data.nota || null;
      await s.save({ transaction: t });
      await registrarBitacora(
        {
          empresa_id: s.empresa_id, actor_id: req.user.id, accion: 'solicitud_revocada',
          entidad: 'solicitud', entidad_id: Number(s.id),
          detalle: { tipo: s.tipo, usuario_id: s.usuario_id, fecha_desde: s.fecha_desde, fecha_hasta: s.fecha_hasta },
          ip: req.ip,
        },
        { transaction: t }
      );
      await recalcularAfectadas(s, recalcularJornada, { transaction: t });
    });
    avisos.solicitudResuelta(id.data);
    res.json(await cargarFicha(id.data));
  } catch (e) {
    if (e instanceof ErrorSolicitud) return res.status(e.status).json({ error: e.message });
    throw e;
  }
});

module.exports = router;
