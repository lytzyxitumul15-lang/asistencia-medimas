// Periodos del panel, calculados con la fecha de hoy que da el servidor (hora de Guatemala).
export const PERIODOS = [
  { id: 'hoy', texto: 'Hoy' },
  { id: 'semana', texto: 'Semana' },
  { id: 'mes', texto: 'Mes' },
  { id: 'anio', texto: 'Año' },
]

const aFecha = (s) => {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d, 12))
}
const aTexto = (d) => d.toISOString().slice(0, 10)

export function rangoPeriodo(periodo, hoy) {
  const d = aFecha(hoy)
  if (periodo === 'semana') {
    const dow = d.getUTCDay() === 0 ? 7 : d.getUTCDay() // lunes = 1
    d.setUTCDate(d.getUTCDate() - (dow - 1))
    return { desde: aTexto(d), hasta: hoy }
  }
  if (periodo === 'mes') return { desde: `${hoy.slice(0, 8)}01`, hasta: hoy }
  if (periodo === 'anio') return { desde: `${hoy.slice(0, 4)}-01-01`, hasta: hoy }
  return { desde: hoy, hasta: hoy }
}

export const TEXTO_PERIODO = {
  hoy: 'Hoy',
  semana: 'Esta semana',
  mes: 'Este mes',
  anio: 'Este año',
}
