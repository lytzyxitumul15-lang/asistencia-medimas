// Correos de aviso. Todos son "dispara y olvida": nunca retrasan ni rompen la operación,
// y sin BREVO_API_KEY no hacen nada. Cada uno solo avisa y remite al sistema, donde se aprueba con login.
const { Usuario, Solicitud, Empresa } = require('../models');
const { enviarCorreo, configurado } = require('./correo');

const TIPOS = {
  permiso: 'Permiso',
  vacaciones: 'Vacaciones',
  comision: 'Comisión de trabajo',
  cambio_turno: 'Cambio de turno',
  cambio_dia: 'Cambio de día por asueto',
  correccion: 'Corrección de marcaje',
};

const enlace = () => (process.env.APP_URL ? `\n\nEntra al sistema: ${process.env.APP_URL}` : '');
const pie = '\n\nMedi+Más Asistencia';

function segundoPlano(fn) {
  if (!configurado()) {
    console.log('[avisos] omitido: falta BREVO_API_KEY o CORREO_REMITENTE en este servidor');
    return;
  }
  setImmediate(() => {
    Promise.resolve()
      .then(fn)
      .catch((e) => console.error(`[avisos] ${e.name}`));
  });
}

// Interruptor del administrador (Ajustes): sin activarlo no se envía ningún correo
async function habilitado(empresa_id) {
  const e = await Empresa.findByPk(empresa_id, { attributes: ['configuracion'] });
  const activo = Boolean(e && e.configuracion && e.configuracion.avisos_correo === true);
  if (!activo) console.log('[avisos] omitido: los avisos por correo están desactivados en Ajustes');
  return activo;
}

async function admins(empresa_id) {
  const lista = await Usuario.findAll({
    where: { empresa_id, rol: 'admin', estado: 'activo' },
    attributes: ['email', 'nombre'],
    raw: true,
  });
  return lista.map((a) => ({ email: a.email, nombre: a.nombre }));
}

const cuando = (s) =>
  s.fecha_hasta && s.fecha_hasta !== s.fecha_desde ? `del ${s.fecha_desde} al ${s.fecha_hasta}` : `el ${s.fecha_desde}`;

function cuentaNueva(usuario) {
  segundoPlano(async () => {
    if (!(await habilitado(usuario.empresa_id))) return;
    await enviarCorreo({
      para: await admins(usuario.empresa_id),
      asunto: 'Una cuenta nueva espera tu aprobación',
      texto: `${usuario.nombre} se registró y espera tu aprobación para poder marcar. Apruébala en la sección Cuentas.${enlace()}${pie}`,
    });
  });
}

function cuentaAprobada(usuario) {
  segundoPlano(async () => {
    if (!(await habilitado(usuario.empresa_id))) return;
    await enviarCorreo({
      para: [{ email: usuario.email, nombre: usuario.nombre }],
      asunto: 'Tu cuenta fue aprobada',
      texto: `Hola ${usuario.nombre.split(' ')[0]}, tu cuenta fue aprobada. Ya puedes entrar y marcar tu asistencia.${enlace()}${pie}`,
    });
  });
}

function solicitudNueva(id) {
  segundoPlano(async () => {
    const s = await Solicitud.findByPk(id, { include: [{ model: Usuario, as: 'empleado', attributes: ['nombre'] }] });
    if (!s || s.estado !== 'pendiente' || !(await habilitado(s.empresa_id))) return;
    await enviarCorreo({
      para: await admins(s.empresa_id),
      asunto: 'Una solicitud espera tu aprobación',
      texto: `${s.empleado ? s.empleado.nombre : 'Un empleado'} pidió: ${TIPOS[s.tipo] || s.tipo}, ${cuando(s)}. Revísala en la sección Permisos.${enlace()}${pie}`,
    });
  });
}

const RESULTADO = { aprobada: 'fue aprobada', rechazada: 'fue rechazada', revocada: 'fue revocada' };

function solicitudResuelta(id) {
  segundoPlano(async () => {
    const s = await Solicitud.findByPk(id, { include: [{ model: Usuario, as: 'empleado', attributes: ['nombre', 'email'] }] });
    if (!s || !s.empleado || !RESULTADO[s.estado] || !(await habilitado(s.empresa_id))) return;
    const nota = s.nota_resolucion ? `\n\nComentario de la administradora: ${s.nota_resolucion}` : '';
    await enviarCorreo({
      para: [{ email: s.empleado.email, nombre: s.empleado.nombre }],
      asunto: `Tu solicitud ${RESULTADO[s.estado]}`,
      texto: `Tu solicitud de ${(TIPOS[s.tipo] || s.tipo).toLowerCase()} (${cuando(s)}) ${RESULTADO[s.estado]}.${nota}${enlace()}${pie}`,
    });
  });
}

module.exports = { cuentaNueva, cuentaAprobada, solicitudNueva, solicitudResuelta };
