const { UniqueConstraintError, Op } = require('sequelize');
const { sequelize, Marcaje, Sede, AlertaMarcaje } = require('../models');
const { NO_ANULADO } = require('./anulados');
const { evaluarDiferido } = require('./diferidos');
const { validarUbicacion } = require('./geocerca');
const { calcularHash } = require('./hashChain');
const { validarSecuencia, validarDia } = require('./secuencia');
const { inicioDiaGuatemala } = require('./fechas');

const TIPOS = ['entrada', 'salida', 'salida_temporal', 'regreso'];
const NS_MARCAJES = 1; // espacio de nombres del bloqueo de la cadena
const DIA_MS = 24 * 60 * 60 * 1000;

const MENSAJES = {
  coordenadas_invalidas: 'No se pudo leer tu ubicación',
  precision_insuficiente: 'La precisión del GPS es insuficiente. Intenta de nuevo al aire libre o con el GPS en modo alta precisión',
  fuera_de_geocerca: 'Estás fuera del área permitida para marcar',
};

class ErrorNegocio extends Error {
  constructor(codigo, mensaje, estado = 422, extra = {}) {
    super(mensaje);
    this.codigo = codigo;
    this.estado = estado;
    this.extra = extra;
  }
}

const redondear = (n, d) => Number(Number(n).toFixed(d));

async function registrarMarcaje(user, entrada) {
  const {
    tipo,
    motivo_id = null,
    motivo_texto = null,
    lat,
    lng,
    accuracy = null,
    device_id = null,
    client_uuid,
    hora_dispositivo = null,
    enviado_en = null,
  } = entrada;
  const esDiferido = Boolean(hora_dispositivo && enviado_en);

  if (!TIPOS.includes(tipo)) {
    throw new ErrorNegocio('tipo_invalido', 'Tipo de marcaje inválido', 400);
  }

  const sede = await Sede.findByPk(user.sede_id);
  if (!sede) {
    throw new ErrorNegocio('sede_inexistente', 'El usuario no tiene sede asignada', 409);
  }

  const ub = validarUbicacion({ lat, lng, accuracy }, sede);
  if (!ub.ok) {
    throw new ErrorNegocio(ub.motivo, MENSAJES[ub.motivo], 422, {
      distancia_m: ub.distancia_m,
      radio_m: ub.radio_m,
    });
  }

  const buscarExistente = async () => {
    const m = await Marcaje.findOne({ where: { client_uuid } });
    if (m && m.usuario_id !== user.id) {
      throw new ErrorNegocio('uuid_en_uso', 'Identificador de marcaje inválido', 409);
    }
    return m;
  };

  const previo = await buscarExistente();
  if (previo) return { marcaje: previo, duplicado: true };

  try {
    return await sequelize.transaction(async (t) => {
      await sequelize.query('SELECT pg_advisory_xact_lock(:ns, :empresa)', {
        replacements: { ns: NS_MARCAJES, empresa: user.empresa_id },
        transaction: t,
      });

      const ultimo = await Marcaje.findOne({
        where: { empresa_id: user.empresa_id },
        order: [['id', 'DESC']],
        attributes: ['hash'],
        transaction: t,
      });

      const hora = new Date();

      // Un marcaje diferido trae la hora en que se hizo; se corrige con el tiempo transcurrido
      let hora_efectiva = hora;
      let alertas = [];
      if (esDiferido) {
        const ev = evaluarDiferido({ hora_dispositivo, enviado_en, ahora: hora });
        if (!ev.ok) throw new ErrorNegocio(ev.codigo, ev.mensaje, 422);
        hora_efectiva = ev.hora_efectiva;
        alertas = ev.alertas;
      }

      // Regla de secuencia: se evalúa dentro del bloqueo, sobre el día del marcaje
      const inicioDia = inicioDiaGuatemala(hora_efectiva);
      const delDia = await Marcaje.findAll({
        where: {
          usuario_id: user.id,
          estado_validacion: 'valido',
          [Op.and]: [NO_ANULADO],
          hora_efectiva: {
            [Op.gte]: inicioDia,
            [Op.lt]: new Date(inicioDia.getTime() + DIA_MS),
          },
        },
        order: [['hora_efectiva', 'ASC'], ['id', 'ASC']],
        attributes: ['tipo', 'hora_efectiva'],
        raw: true,
        transaction: t,
      });
      let seq;
      if (esDiferido) {
        seq = validarDia([...delDia, { tipo, hora_efectiva }]);
      } else {
        seq = validarSecuencia(delDia.length ? delDia[delDia.length - 1].tipo : null, tipo);
      }
      if (!seq.ok) {
        throw new ErrorNegocio('secuencia_invalida', seq.mensaje, 409, {
          estado_actual: seq.estado_actual,
        });
      }

      const datos = {
        empresa_id: user.empresa_id,
        usuario_id: user.id,
        sede_id: user.sede_id,
        tipo,
        motivo_id,
        motivo_texto,
        hora_servidor: hora,
        hora_dispositivo: esDiferido ? new Date(hora_dispositivo) : null,
        hora_efectiva,
        origen: esDiferido ? 'diferido' : 'directo',
        estado_validacion: 'valido',
        lat: redondear(lat, 7),
        lng: redondear(lng, 7),
        accuracy: accuracy == null ? null : redondear(accuracy, 2),
        distancia_m: ub.distancia_m,
        device_id,
        client_uuid,
        corrige_marcaje_id: null,
        registrado_por: user.id,
      };

      const hash_prev = ultimo ? ultimo.hash : null;
      const hash = calcularHash(datos, hash_prev);
      const marcaje = await Marcaje.create(
        { ...datos, hash_prev, hash },
        { transaction: t }
      );
      // Solo los casos raros generan una alerta; un diferido normal no necesita revisión
      for (const a of alertas) {
        await AlertaMarcaje.create(
          { empresa_id: user.empresa_id, usuario_id: user.id, marcaje_id: marcaje.id, motivo: a.motivo, detalle: a.detalle },
          { transaction: t }
        );
      }
      return { marcaje, duplicado: false, alertas: alertas.length };
    });
  } catch (e) {
    if (e instanceof UniqueConstraintError) {
      const m = await buscarExistente();
      if (m) return { marcaje: m, duplicado: true };
    }
    throw e;
  }
}

module.exports = { registrarMarcaje, ErrorNegocio, TIPOS };