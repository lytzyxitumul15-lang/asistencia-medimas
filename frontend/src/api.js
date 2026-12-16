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

// Descarga un archivo (reporte CSV o Excel) con la sesión actual
export async function descargar(ruta, nombre) {
  const t = token.get()
  let res
  try {
    res = await fetch(`${BASE}${ruta}`, { headers: t ? { Authorization: `Bearer ${t}` } : {} })
  } catch {
    throw new ApiError(0, 'No hay conexión con el servidor. Revisa tu internet e intenta de nuevo.')
  }
  if (!res.ok) {
    let datos = null
    try { datos = await res.json() } catch { /* sin cuerpo */ }
    if (res.status === 401) alSesionVencida()
    throw new ApiError(res.status, datos?.error || 'No se pudo descargar el reporte')
  }
  const url = URL.createObjectURL(await res.blob())
  const a = document.createElement('a')
  a.href = url
  a.download = nombre
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

// Abre un documento (foto o PDF) en otra pestaña, con la sesión actual
export async function abrirArchivo(ruta) {
  const ventana = window.open('', '_blank') // se abre ya, para que el navegador no lo bloquee
  const t = token.get()
  try {
    const res = await fetch(`${BASE}${ruta}`, { headers: t ? { Authorization: `Bearer ${t}` } : {} })
    if (!res.ok) {
      let datos = null
      try { datos = await res.json() } catch { /* sin cuerpo */ }
      throw new ApiError(res.status, datos?.error || 'No se pudo abrir el documento')
    }
    const url = URL.createObjectURL(await res.blob())
    if (ventana) ventana.location.href = url
    else window.location.href = url
    setTimeout(() => URL.revokeObjectURL(url), 5 * 60 * 1000)
  } catch (e) {
    if (ventana) ventana.close()
    if (e instanceof ApiError) throw e
    throw new ApiError(0, 'No hay conexión con el servidor. Revisa tu internet e intenta de nuevo.')
  }
}
