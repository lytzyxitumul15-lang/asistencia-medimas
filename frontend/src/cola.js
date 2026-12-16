// Marcajes hechos sin conexión: se guardan en el teléfono y se envían solos al volver la señal.
import { api, ApiError } from './api'

// Mismas reglas de secuencia que el servidor, para saber qué botones mostrar sin conexión
export const PERMITIDOS = {
  ninguno: ['entrada'],
  entrada: ['salida_temporal', 'salida'],
  regreso: ['salida_temporal', 'salida'],
  salida_temporal: ['regreso'],
  salida: [],
}

const CLAVE_COLA = (uid) => `medimas_cola_${uid}`
const CLAVE_RECHAZADOS = (uid) => `medimas_rechazados_${uid}`
const CLAVE_HOY = (uid) => `medimas_hoy_${uid}`

function leer(clave) {
  try { return JSON.parse(localStorage.getItem(clave) || '[]') } catch { return [] }
}
function guardar(clave, valor) {
  try { localStorage.setItem(clave, JSON.stringify(valor)) } catch { /* sin almacenamiento */ }
}

export const cola = {
  leer: (uid) => leer(CLAVE_COLA(uid)),
  agregar: (uid, item) => {
    const actual = leer(CLAVE_COLA(uid))
    if (!actual.some((x) => x.client_uuid === item.client_uuid)) guardar(CLAVE_COLA(uid), [...actual, item])
  },
  quitar: (uid, uuid) => guardar(CLAVE_COLA(uid), leer(CLAVE_COLA(uid)).filter((x) => x.client_uuid !== uuid)),
  rechazados: (uid) => leer(CLAVE_RECHAZADOS(uid)),
  descartarRechazados: (uid) => guardar(CLAVE_RECHAZADOS(uid), []),
}

// Última pantalla "Hoy" recibida, para poder mostrarla sin conexión
export const copiaHoy = {
  guardar: (uid, datos) => { try { localStorage.setItem(CLAVE_HOY(uid), JSON.stringify(datos)) } catch { /* sin almacenamiento */ } },
  leer: (uid) => { try { return JSON.parse(localStorage.getItem(CLAVE_HOY(uid)) || 'null') } catch { return null } },
}

// Fecha de hoy en Guatemala (UTC-6, sin horario de verano) según el reloj del teléfono
export const hoyGT = () => new Date(Date.now() - 6 * 3600 * 1000).toISOString().slice(0, 10)

// Une la pantalla de hoy con los marcajes que aún esperan para enviarse
export function conPendientes(datos, pendientes) {
  if (!datos) return datos
  const hoy = hoyGT()
  const base = datos.fecha === hoy ? datos : { ...datos, fecha: hoy, marcajes: [], jornada: null, estado_actual: 'ninguno' }
  const delDia = pendientes.filter((p) => p.hora_dispositivo && new Date(new Date(p.hora_dispositivo).getTime() - 6 * 3600 * 1000).toISOString().slice(0, 10) === hoy)
  if (!delDia.length) {
    return { ...base, puede_marcar: PERMITIDOS[base.estado_actual] || [] }
  }
  const marcajes = [
    ...base.marcajes,
    ...delDia.map((p) => ({ tipo: p.tipo, hora: p.hora_dispositivo, pendiente: true })),
  ].sort((a, b) => new Date(a.hora) - new Date(b.hora))
  const estado = marcajes[marcajes.length - 1].tipo
  return { ...base, marcajes, estado_actual: estado, puede_marcar: PERMITIDOS[estado] || [] }
}

let enviando = false

// Envía lo pendiente, en orden. Devuelve { enviados, pendientes }.
// Se detiene si no hay conexión; descarta (y avisa) lo que el servidor rechaza de forma definitiva.
export async function sincronizar(uid) {
  if (enviando) return { enviados: 0, pendientes: cola.leer(uid).length }
  enviando = true
  let enviados = 0
  try {
    for (const item of cola.leer(uid)) {
      try {
        const { motivo_id, motivo_texto, ...resto } = item
        await api('/api/marcajes', {
          method: 'POST',
          body: {
            tipo: resto.tipo, lat: resto.lat, lng: resto.lng, accuracy: resto.accuracy,
            device_id: resto.device_id, client_uuid: resto.client_uuid,
            hora_dispositivo: resto.hora_dispositivo, enviado_en: new Date().toISOString(),
            ...(motivo_id ? { motivo_id } : {}), ...(motivo_texto ? { motivo_texto } : {}),
          },
        })
        cola.quitar(uid, item.client_uuid)
        enviados += 1
      } catch (e) {
        const definitivo = e instanceof ApiError && e.status >= 400 && e.status < 500 && ![401, 408, 429].includes(e.status)
        if (!definitivo) break // sin conexión, sesión vencida o servidor ocupado: se reintenta luego
        cola.quitar(uid, item.client_uuid)
        guardar(CLAVE_RECHAZADOS(uid), [...leer(CLAVE_RECHAZADOS(uid)), { tipo: item.tipo, hora: item.hora_dispositivo, motivo: e.message }])
      }
    }
  } finally {
    enviando = false
  }
  return { enviados, pendientes: cola.leer(uid).length }
}
