const express = require('express');
const { Op } = require('sequelize');
const { z } = require('zod');
const { requireAuth, requireActivo, requireRol } = require('../middlewares/auth');
const {
  sequelize, Usuario, Sede, Turno, AsignacionTurno, Marcaje, MotivoSalida, Jornada, Solicitud, AlertaMarcaje, Asueto,
} = require('../models');
const { registrarBitacora } = require('../services/bitacora');
const { NO_ANULADO } = require('../services/anulados');
const {
  hoyGuatemala, inicioDiaGuatemala, diaSemanaGuatemala, OFFSET_GT_MS,
} = require('../services/fechas');
const { resolverRango } = require('../services/rango');
const { distanciasPorDia } = require('../services/distancias');

const router = express.Router();
router.use(requireAuth, requireActivo, requireRol('admin'));

const MIN_FUERA_ALERTA = 30; // minutos de salida temporal a partir de los cuales se avisa

const fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const filtrosSchema = z.object({
  desde: fecha.optional(),
  hasta: fecha.optional(),
  usuario_id: z.coerce.number().int().positive().optional(),
  sede_id: z.coerce.number().int().positive().optional(),
});

const aMinutos = (hhmm) => {
  const [h, m] = String(hhmm).split(':').map(Number);
  return h * 60 + m;
};
const horaLocal = (d) =>
  new Date(new Date(d).getTime() - OFFSET_GT_MS).toISOString().slice(11, 16);

// Listas para los selectores del panel
router.get('/filtros', async (req, res) => {
  const empresa_id = req.user.empresa_id;
  const [sedes, empleados, turnos] = await Promise.all([
    Sede.findAll({ where: { empresa_id }, attributes: ['id', 'nombre'], order: [['id', 'ASC']], raw: true }),
    Usuario.findAll({
      where: { empresa_id, rol: 'empleado', estado: 'activo' },
      attributes: ['id', 'nombre', 'sede_id'],
      order: [['nombre', 'ASC']],
      raw: true,
    }),
    Turno.findAll({
      where: { empresa_id, activo: true },
      attributes: ['id', 'nombre', 'sede_id'],
      order: [['id', 'ASC']],
      raw: true,
    }),
  ]);
  res.json({ fecha: hoyGuatemala(), sedes, empleados, turnos });
});

// Quién está en la sede, quién salió, quién no ha marcado, y las alertas
router.get('/ahora', async (req, res) => {
  const empresa_id = req.user.empresa_id;
  const ahora = new Date();
  const hoy = hoyGuatemala(ahora);
  const inicio = inicioDiaGuatemala(ahora);
  const minAhora = Math.floor((ahora.getTime() - inicio.getTime()) / 60000);
  const dow = diaSemanaGuatemala(hoy);

  const empleados = await Usuario.findAll({
    where: { empresa_id, rol: 'empleado', estado: 'activo' },
    attributes: ['id', 'nombre', 'sede_id'],
    order: [['nombre', 'ASC']],
    raw: true,
  });
  const ids = empleados.map((e) => e.id);

  const [marcajes, asignaciones, motivos, pendientes, solicitudesPend, justificadas, porRevisar] = await Promise.all([
    ids.length
      ? Marcaje.findAll({
          where: {
            empresa_id,
            usuario_id: { [Op.in]: ids },
            estado_validacion: 'valido',
            [Op.and]: [NO_ANULADO],
            hora_efectiva: { [Op.gte]: inicio, [Op.lt]: new Date(inicio.getTime() + 86400000) },
          },
          attributes: ['usuario_id', 'tipo', 'hora_efectiva', 'motivo_id'],
          order: [['hora_efectiva', 'ASC'], ['id', 'ASC']],
          raw: true,
        })
      : [],
    ids.length
      ? AsignacionTurno.findAll({
          where: {
            usuario_id: { [Op.in]: ids },
            vigente_desde: { [Op.lte]: hoy },
            [Op.or]: [{ vigente_hasta: null }, { vigente_hasta: { [Op.gte]: hoy } }],
          },
          include: [{ model: Turno, where: { activo: true }, required: true }],
          order: [['vigente_desde', 'DESC'], ['id', 'DESC']],
        })
      : [],
    MotivoSalida.findAll({ where: { empresa_id }, attributes: ['id', 'nombre'], raw: true }),
    Usuario.count({ where: { empresa_id, estado: 'pendiente' } }),
    Solicitud.count({ where: { empresa_id, estado: 'pendiente' } }),
    ids.length
      ? Solicitud.findAll({
          where: {
            empresa_id,
            estado: 'aprobada',
            usuario_id: { [Op.in]: ids },
            tipo: { [Op.in]: ['permiso', 'vacaciones', 'comision', 'cambio_dia'] },
            [Op.or]: [
              { tipo: { [Op.in]: ['permiso', 'vacaciones', 'comision'] }, fecha_desde: { [Op.lte]: hoy }, fecha_hasta: { [Op.gte]: hoy } },
              { tipo: 'cambio_dia', fecha_descanso: hoy },
            ],
          },
          attributes: ['usuario_id', 'tipo', 'hora_desde'],
          raw: true,
        })
      : [],
    AlertaMarcaje.count({ where: { empresa_id, estado: 'pendiente' } }),
  ]);

  // Quien tiene permiso de día completo, comisión o descanso hoy no cuenta como "sin marcar"
  const justificadoDe = new Map();
  for (const j of justificadas) {
    if (j.tipo === 'permiso' && j.hora_desde) continue; // el permiso parcial no justifica todo el día
    justificadoDe.set(j.usuario_id, j.tipo);
  }

  const asuetoHoy = await Asueto.findOne({ where: { empresa_id, fecha: hoy }, attributes: ['nombre'], raw: true });

  const nombreMotivo = new Map(motivos.map((m) => [m.id, m.nombre]));
  const turnoDe = new Map();
  for (const a of asignaciones) {
    if (!turnoDe.has(a.usuario_id)) turnoDe.set(a.usuario_id, a.Turno);
  }
  const marcajesDe = new Map();
  for (const m of marcajes) {
    if (!marcajesDe.has(m.usuario_id)) marcajesDe.set(m.usuario_id, []);
    marcajesDe.get(m.usuario_id).push(m);
  }

  const lista = [];
  const alertas = [];

  for (const e of empleados) {
    const ms = marcajesDe.get(e.id) || [];
    const turno = turnoDe.get(e.id) || null;
    const trabajaHoy = turno && turno.dias_semana.includes(dow);
    const base = { usuario_id: e.id, nombre: e.nombre };

    if (ms.length) {
      const ultimo = ms[ms.length - 1];
      const entrada = ms.find((m) => m.tipo === 'entrada');
      if (ultimo.tipo === 'salida_temporal') {
        const min = Math.floor((ahora - new Date(ultimo.hora_efectiva)) / 60000);
        const motivo = nombreMotivo.get(ultimo.motivo_id) || 'otro';
        lista.push({ ...base, estado: 'fuera', motivo, minutos: min });
        if (min >= MIN_FUERA_ALERTA) {
          alertas.push({
            nivel: 'aviso',
            texto: `${e.nombre} lleva ${min} min fuera por “${motivo}”.`,
          });
        }
      } else if (ultimo.tipo === 'salida') {
        lista.push({ ...base, estado: 'salio', hora: horaLocal(ultimo.hora_efectiva) });
      } else {
        lista.push({
          ...base,
          estado: 'en_sede',
          desde: entrada ? horaLocal(entrada.hora_efectiva) : horaLocal(ultimo.hora_efectiva),
        });
      }
    } else if (justificadoDe.has(e.id)) {
      lista.push({ ...base, estado: 'justificado', tipo: justificadoDe.get(e.id) });
    } else if (asuetoHoy && trabajaHoy) {
      lista.push({ ...base, estado: 'justificado', tipo: 'asueto', asueto: asuetoHoy.nombre });
    } else if (trabajaHoy) {
      const inicioTurno = aMinutos(turno.hora_entrada);
      if (minAhora >= inicioTurno) {
        lista.push({ ...base, estado: 'sin_marcar', turno: String(turno.hora_entrada).slice(0, 5) });
        if (minAhora >= inicioTurno + turno.tolerancia_min) {
          alertas.push({
            nivel: 'urgente',
            texto: `${e.nombre} no ha marcado entrada. Su turno empezó a las ${String(turno.hora_entrada).slice(0, 5)}.`,
          });
        }
      } else {
        lista.push({ ...base, estado: 'por_llegar', turno: String(turno.hora_entrada).slice(0, 5) });
      }
    }
  }

  if (pendientes > 0) {
    alertas.push({
      nivel: 'info',
      texto: pendientes === 1
        ? '1 cuenta espera tu aprobación.'
        : `${pendientes} cuentas esperan tu aprobación.`,
      accion: 'cuentas',
    });
  }
  if (solicitudesPend > 0) {
    alertas.push({
      nivel: 'info',
      texto: solicitudesPend === 1
        ? '1 solicitud espera tu aprobación.'
        : `${solicitudesPend} solicitudes esperan tu aprobación.`,
      accion: 'permisos',
    });
  }
  if (porRevisar > 0) {
    alertas.push({
      nivel: 'aviso',
      texto: porRevisar === 1
        ? '1 marcaje sin conexión tiene algo raro y conviene revisarlo.'
        : `${porRevisar} marcajes sin conexión tienen algo raro y conviene revisarlos.`,
      accion: 'permisos',
    });
  }
  const orden = { urgente: 0, aviso: 1, info: 2 };
  alertas.sort((a, b) => orden[a.nivel] - orden[b.nivel]);

  const cuenta = (estado) => lista.filter((x) => x.estado === estado).length;
  res.json({
    fecha: hoy,
    hora: horaLocal(ahora),
    empleados: lista,
    conteos: {
      en_sede: cuenta('en_sede'),
      fuera: cuenta('fuera'),
      sin_marcar: cuenta('sin_marcar'),
    },
    alertas,
    cuentas_pendientes: pendientes,
    solicitudes_pendientes: solicitudesPend,
    marcajes_por_revisar: porRevisar,
  });
});

const EVALUABLES = ['a_tiempo', 'tardanza', 'tardanza_grave', 'salida_anticipada', 'ausente', 'incompleto'];

function dondeJornadas(req, r, f) {
  return {
    where: {
      empresa_id: req.user.empresa_id,
      fecha: { [Op.between]: [r.desde, r.hasta] },
      ...(f.usuario_id ? { usuario_id: f.usuario_id } : {}),
    },
    include: [{
      model: Usuario,
      attributes: ['id', 'nombre', 'email', 'sede_id'],
      required: true,
      ...(f.sede_id ? { where: { sede_id: f.sede_id } } : {}),
    }],
  };
}

// Indicadores y puntualidad por empleado en un periodo
router.get('/resumen', async (req, res) => {
  const parsed = filtrosSchema.safeParse(req.query);
  if (!parsed.success) return res.status(400).json({ error: 'Parámetros inválidos' });
  const f = parsed.data;
  const r = resolverRango(f.desde, f.hasta, 366);
  if (r.error) return res.status(400).json({ error: r.error });

  const filas = await Jornada.findAll({
    ...dondeJornadas(req, r, f),
    attributes: [
      'usuario_id', 'fecha', 'estado', 'minutos_retraso', 'minutos_trabajados',
    ],
  });

  const porEstado = {};
  const porEmp = new Map();
  let trabajados = 0;
  for (const j of filas) {
    porEstado[j.estado] = (porEstado[j.estado] || 0) + 1;
    trabajados += j.minutos_trabajados || 0;
    if (!porEmp.has(j.usuario_id)) {
      porEmp.set(j.usuario_id, {
        usuario_id: j.usuario_id,
        nombre: j.Usuario.nombre,
        jornadas: 0, a_tiempo: 0, tardanzas: 0, ausentes: 0,
        minutos_trabajados: 0, minutos_retraso: 0,
      });
    }
    const e = porEmp.get(j.usuario_id);
    e.minutos_trabajados += j.minutos_trabajados || 0;
    e.minutos_retraso += j.minutos_retraso || 0;
    if (EVALUABLES.includes(j.estado)) e.jornadas += 1;
    if (j.estado === 'a_tiempo') e.a_tiempo += 1;
    if (j.estado === 'tardanza' || j.estado === 'tardanza_grave') e.tardanzas += 1;
    if (j.estado === 'ausente') e.ausentes += 1;
  }

  const empleados = [...porEmp.values()]
    .map((e) => ({
      ...e,
      porcentaje: e.jornadas ? Math.round((e.a_tiempo / e.jornadas) * 100) : null,
    }))
    .sort((a, b) => (b.porcentaje ?? -1) - (a.porcentaje ?? -1));

  const evaluadas = EVALUABLES.reduce((s, k) => s + (porEstado[k] || 0), 0);
  res.json({
    desde: r.desde,
    hasta: r.hasta,
    kpis: {
      jornadas: evaluadas,
      puntualidad: evaluadas ? Math.round(((porEstado.a_tiempo || 0) / evaluadas) * 100) : null,
      tardanzas: (porEstado.tardanza || 0) + (porEstado.tardanza_grave || 0),
      ausencias: porEstado.ausente || 0,
      minutos_trabajados: trabajados,
    },
    por_estado: porEstado,
    empleados,
  });
});

const ETIQUETAS = {
  a_tiempo: 'A tiempo',
  tardanza: 'Tardanza',
  tardanza_grave: 'Tardanza grave',
  salida_anticipada: 'Salida anticipada',
  ausente: 'Ausente',
  incompleto: 'Incompleto',
  pendiente: 'Pendiente',
  en_curso: 'En curso',
  libre: 'Horario libre',
  sin_actividad: 'Sin actividad',
  no_laborable: 'No laborable',
  asueto: 'Asueto',
  permiso: 'Permiso',
  comision: 'Comisión de trabajo',
  descanso: 'Día de descanso',
  vacaciones: 'Vacaciones',
};

const COLUMNAS = [
  ['Fecha', 14], ['Empleado', 28], ['Correo', 32], ['Estado', 18], ['Entrada', 10],
  ['Salida', 10], ['Retraso (min)', 14], ['Salida anticipada (min)', 22],
  ['Fuera (min)', 12], ['Comisión (min)', 15], ['Trabajado (min)', 16], ['Jornada cerrada', 16],
  ['Distancia entrada (m)', 20], ['Distancia salida (m)', 20],
];

const SEP_CSV = ';';

function csvCelda(v) {
  const s = v == null ? '' : String(v);
  // Evita que Excel ejecute fórmulas si un nombre empieza con = + - @
  const seguro = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return /[";,\r\n]/.test(seguro) ? `"${seguro.replace(/"/g, '""')}"` : seguro;
}

const exportarSchema = filtrosSchema.extend({ formato: z.enum(['csv', 'xlsx']).default('csv') });

// Descarga del reporte de jornadas en CSV o Excel
router.get('/exportar', async (req, res) => {
  const parsed = exportarSchema.safeParse(req.query);
  if (!parsed.success) return res.status(400).json({ error: 'Parámetros inválidos' });
  const f = parsed.data;
  const r = resolverRango(f.desde, f.hasta, 366);
  if (r.error) return res.status(400).json({ error: r.error });

  const filas = await Jornada.findAll({
    ...dondeJornadas(req, r, f),
    attributes: [
      'fecha', 'estado', 'hora_entrada', 'hora_salida', 'minutos_retraso',
      'minutos_salida_anticipada', 'minutos_fuera', 'minutos_comision', 'minutos_trabajados', 'cerrada',
      'usuario_id',
    ],
    order: [['fecha', 'ASC'], [Usuario, 'nombre', 'ASC']],
    limit: 20000,
  });
  const dist = await distanciasPorDia([...new Set(filas.map((j) => j.usuario_id))], r.desde, r.hasta);
  const redondeo = (v) => (v == null ? '' : Math.round(v));

  const datos = filas.map((j) => [
    j.fecha,
    j.Usuario.nombre,
    j.Usuario.email,
    ETIQUETAS[j.estado] || j.estado,
    j.hora_entrada ? horaLocal(j.hora_entrada) : '',
    j.hora_salida ? horaLocal(j.hora_salida) : '',
    j.minutos_retraso,
    j.minutos_salida_anticipada,
    j.minutos_fuera,
    j.minutos_comision,
    j.minutos_trabajados ?? '',
    j.cerrada ? 'Sí' : 'No',
    redondeo((dist.get(`${j.usuario_id}|${j.fecha}`) || {}).entrada),
    redondeo((dist.get(`${j.usuario_id}|${j.fecha}`) || {}).salida),
  ]);

  // Queda constancia en la bitácora de quién descargó qué
  await sequelize.transaction((t) =>
    registrarBitacora(
      {
        empresa_id: req.user.empresa_id,
        actor_id: req.user.id,
        accion: 'reporte_exportado',
        entidad: 'jornadas',
        detalle: { ...r, formato: f.formato, usuario_id: f.usuario_id ?? null, sede_id: f.sede_id ?? null, filas: datos.length },
        ip: req.ip,
      },
      { transaction: t }
    )
  );

  const nombre = `jornadas_${r.desde}_a_${r.hasta}`;

  if (f.formato === 'csv') {
    const lineas = [COLUMNAS.map((c) => csvCelda(c[0])).join(SEP_CSV)];
    for (const fila of datos) lineas.push(fila.map(csvCelda).join(SEP_CSV));
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${nombre}.csv"`);
    // BOM para que Excel respete las tildes. El separador es ";" porque es el que usa
    // Excel en espanol; para otros programas esta el formato .xlsx.
    return res.send('\ufeff' + lineas.join('\r\n') + '\r\n');
  }

  const ExcelJS = require('exceljs');
  const libro = new ExcelJS.Workbook();
  libro.creator = 'Medi+Más Asistencia';
  const hoja = libro.addWorksheet('Jornadas');
  hoja.columns = COLUMNAS.map(([header, width]) => ({ header, width }));
  hoja.addRows(datos);
  hoja.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  hoja.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF002E52' } };
  hoja.views = [{ state: 'frozen', ySplit: 1 }];
  hoja.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: COLUMNAS.length } };
  const buffer = await libro.xlsx.writeBuffer();
  res.setHeader(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  );
  res.setHeader('Content-Disposition', `attachment; filename="${nombre}.xlsx"`);
  res.send(Buffer.from(buffer));
});

// Marcajes sin conexión que conviene revisar (los normales no aparecen aquí)
router.get('/alertas-marcaje', async (req, res) => {
  const estado = req.query.estado === 'revisada' ? 'revisada' : 'pendiente';
  const filas = await AlertaMarcaje.findAll({
    where: { empresa_id: req.user.empresa_id, estado },
    include: [
      { model: Usuario, as: 'empleado', attributes: ['id', 'nombre'] },
      { model: Marcaje, as: 'marcaje', attributes: ['id', 'tipo', 'hora_efectiva', 'hora_servidor', 'origen'] },
    ],
    order: [['id', 'DESC']],
    limit: 200,
  });
  res.json(
    filas.map((a) => ({
      id: Number(a.id),
      empleado: a.empleado ? a.empleado.nombre : null,
      motivo: a.motivo,
      detalle: a.detalle,
      estado: a.estado,
      marcaje: {
        tipo: a.marcaje.tipo,
        hora: a.marcaje.hora_efectiva,
        recibido: a.marcaje.hora_servidor,
      },
    }))
  );
});

router.post('/alertas-marcaje/:id/revisar', async (req, res) => {
  const id = z.coerce.number().int().positive().safeParse(req.params.id);
  if (!id.success) return res.status(400).json({ error: 'Identificador inválido' });
  const ok = await sequelize.transaction(async (t) => {
    const a = await AlertaMarcaje.findOne({
      where: { id: id.data, empresa_id: req.user.empresa_id },
      lock: t.LOCK.UPDATE,
      transaction: t,
    });
    if (!a) return false;
    if (a.estado === 'pendiente') {
      await a.update({ estado: 'revisada', revisada_por: req.user.id, revisada_en: new Date() }, { transaction: t });
      await registrarBitacora(
        {
          empresa_id: req.user.empresa_id, actor_id: req.user.id, accion: 'alerta_marcaje_revisada',
          entidad: 'marcaje', entidad_id: Number(a.marcaje_id), detalle: { alerta_id: Number(a.id), motivo: a.motivo }, ip: req.ip,
        },
        { transaction: t }
      );
    }
    return true;
  });
  if (!ok) return res.status(404).json({ error: 'Alerta no encontrada' });
  res.json({ ok: true });
});

module.exports = router;
