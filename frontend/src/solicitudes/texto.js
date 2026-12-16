import { fechaCorta } from '../formato'

export const TIPOS_SOL = {
  permiso: 'Permiso',
  vacaciones: 'Vacaciones',
  comision: 'Comisión de trabajo',
  cambio_turno: 'Cambio de turno',
  cambio_dia: 'Cambio de día por asueto',
  correccion: 'Corrección de marcaje',
}

export const MARCAJES = { entrada: 'Entrada', salida_temporal: 'Salida temporal', regreso: 'Regreso', salida: 'Salida' }

export const ESTADOS_SOL = {
  pendiente: { texto: 'Pendiente', clase: 'aviso' },
  aprobada: { texto: 'Aprobada', clase: 'ok' },
  rechazada: { texto: 'Rechazada', clase: 'rojo' },
  cancelada: { texto: 'Cancelada', clase: 'gris' },
  revocada: { texto: 'Revocada', clase: 'rojo' },
}

// Línea corta con el "cuándo" y el "qué" de una solicitud
export function cuando(s) {
  if (s.tipo === 'correccion') {
    return `${MARCAJES[s.marcaje_tipo] || s.marcaje_tipo} del ${fechaCorta(s.fecha_desde)} a las ${s.hora_desde}${s.marcaje_id ? ' (corrige un marcaje registrado)' : ' (marcaje olvidado)'}`
  }
  if (s.tipo === 'cambio_dia') {
    return `Trabaja ${fechaCorta(s.fecha_desde)} · descansa ${fechaCorta(s.fecha_descanso)}`
  }
  let t = fechaCorta(s.fecha_desde)
  if (s.tipo === 'vacaciones' && s.dias) {
    t += s.fecha_hasta !== s.fecha_desde ? ` al ${fechaCorta(s.fecha_hasta)}` : ''
    return `${t} · ${s.dias} ${s.dias === 1 ? 'día' : 'días'} · vuelve ${fechaCorta(s.vuelta)}`
  }
  if (s.fecha_hasta !== s.fecha_desde) t += ` al ${fechaCorta(s.fecha_hasta)}`
  if (s.hora_desde) t += ` · ${s.hora_desde} a ${s.hora_hasta}`
  if (s.tipo === 'cambio_turno') {
    if (s.turno) t += ` · turno ${s.turno.hora_entrada}–${s.turno.hora_salida}`
    else if (s.companero) {
      t += s.como_companero
        ? ` · ${s.empleado} te pidió intercambiar turnos`
        : ` · intercambio con ${s.companero}`
    }
  }
  return t
}

// Lee un archivo y lo devuelve en base64 (sin el encabezado data:)
export function leerArchivo(archivo) {
  return new Promise((resolve, reject) => {
    const lector = new FileReader()
    lector.onload = () => resolve(String(lector.result).split(',')[1] || '')
    lector.onerror = () => reject(new Error('No se pudo leer el archivo'))
    lector.readAsDataURL(archivo)
  })
}

export const MAX_ADJUNTO = 5 * 1024 * 1024
