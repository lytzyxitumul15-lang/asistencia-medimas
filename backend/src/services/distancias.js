const { horaLocalADate, hoyGuatemala } = require('./fechas');

const DIA_MS = 24 * 60 * 60 * 1000;

// Distancia a la sede de la primera entrada y la última salida de cada día.
// Devuelve Map('usuario_id|AAAA-MM-DD' -> { entrada, salida }) en metros (o null si no hay dato).
function agruparDistancias(marcajes) {
  const mapa = new Map();
  for (const m of marcajes) {
    if (m.distancia_m == null) continue; // las correcciones no tienen ubicación
    const clave = `${m.usuario_id}|${hoyGuatemala(new Date(m.hora_efectiva))}`;
    const fila = mapa.get(clave) || { entrada: null, salida: null };
    const d = Number(m.distancia_m);
    if (m.tipo === 'entrada' && fila.entrada === null) fila.entrada = d;
    if (m.tipo === 'salida') fila.salida = d;
    mapa.set(clave, fila);
  }
  return mapa;
}

async function distanciasPorDia(usuarioIds, desde, hasta) {
  // Se cargan aquí para que las funciones puras se puedan probar sin base de datos
  const { Op } = require('sequelize');
  const { Marcaje } = require('../models');
  const { NO_ANULADO } = require('./anulados');
  if (!usuarioIds.length) return new Map();
  const inicio = horaLocalADate(desde, '00:00');
  const fin = new Date(horaLocalADate(hasta, '00:00').getTime() + DIA_MS);
  const marcajes = await Marcaje.findAll({
    where: {
      usuario_id: { [Op.in]: usuarioIds },
      tipo: { [Op.in]: ['entrada', 'salida'] },
      estado_validacion: 'valido',
      [Op.and]: [NO_ANULADO],
      hora_efectiva: { [Op.gte]: inicio, [Op.lt]: fin },
    },
    attributes: ['usuario_id', 'tipo', 'hora_efectiva', 'distancia_m'],
    order: [['hora_efectiva', 'ASC'], ['id', 'ASC']],
    raw: true,
  });
  return agruparDistancias(marcajes);
}

// "Cerca del borde": a 80 % o más del radio permitido
const cercaDelBorde = (distancia, radio) => distancia != null && radio > 0 && distancia >= radio * 0.8;

module.exports = { agruparDistancias, distanciasPorDia, cercaDelBorde };
