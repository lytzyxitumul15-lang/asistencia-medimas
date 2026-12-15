// Cliente de la API. Un solo lugar para la dirección, el token y los errores.
const BASE = import.meta.env.VITE_API_URL || ''
const CLAVE_TOKEN = 'medimas_token'

export const token = {
  get: () => {
    try { return sessionStorage.getItem(CLAVE_TOKEN) } catch { return null }
  },
  set: (t) => {
    try { sessionStorage.setItem(CLAVE_TOKEN, t) } catch { /* sin almacenamiento */ }
  },
  clear: () => {
    try { sessionStorage.removeItem(CLAVE_TOKEN) } catch { /* sin almacenamiento */ }
  },
}

export class ApiError extends Error {
  constructor(status, mensaje, codigo) {
    super(mensaje)
    this.status = status
    this.codigo = codigo
  }
}

let alSesionVencida = () => {}
export const onSesionVencida = (fn) => { alSesionVencida = fn }

export async function api(ruta, { method = 'GET', body } = {}) {
  const headers = {}
  if (body) headers['Content-Type'] = 'application/json'
  const t = token.get()
  if (t) headers.Authorization = `Bearer ${t}`

  let res
  try {
    res = await fetch(`${BASE}${ruta}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    })
  } catch {
    throw new ApiError(0, 'No hay conexión con el servidor. Revisa tu internet e intenta de nuevo.')
  }

  let datos = null
  try { datos = await res.json() } catch { /* respuesta sin cuerpo */ }

  if (!res.ok) {
    if (res.status === 401 && t) alSesionVencida()
    const mensaje =
      res.status === 429
        ? 'Demasiados intentos. Espera unos minutos e intenta de nuevo.'
        : datos?.error || 'Ocurrió un error inesperado'
    throw new ApiError(res.status, mensaje, datos?.codigo)
  }
  return datos
}
