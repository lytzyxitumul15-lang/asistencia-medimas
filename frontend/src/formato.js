const ZONA = 'America/Guatemala'

export const hora = (iso) =>
  new Date(iso).toLocaleTimeString('es-GT', {
    timeZone: ZONA, hour: '2-digit', minute: '2-digit', hour12: false,
  })

export const fechaLarga = (aaaammdd) => {
  const [y, m, d] = aaaammdd.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString('es-GT', {
    timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long',
  })
  return t.charAt(0).toUpperCase() + t.slice(1)
}

export const duracion = (min) => {
  if (min == null) return '—'
  const h = Math.floor(min / 60)
  const m = min % 60
  return h ? `${h} h ${m} min` : `${m} min`
}

export const TIPOS = {
  entrada: 'Entrada',
  salida_temporal: 'Salida temporal',
  regreso: 'Regreso',
  salida: 'Salida',
}

export const ESTADOS_JORNADA = {
  a_tiempo: { texto: 'A tiempo', clase: 'ok' },
  tardanza: { texto: 'Tardanza', clase: 'aviso' },
  tardanza_grave: { texto: 'Tardanza grave', clase: 'grave' },
  salida_anticipada: { texto: 'Salida anticipada', clase: 'anticipada' },
  ausente: { texto: 'Ausente', clase: 'ausente' },
  incompleto: { texto: 'Incompleto', clase: 'aviso' },
  en_curso: { texto: 'En curso', clase: 'curso' },
  pendiente: { texto: 'Pendiente', clase: 'curso' },
  libre: { texto: 'Horario libre', clase: 'curso' },
  sin_actividad: { texto: 'Sin actividad', clase: 'curso' },
  no_laborable: { texto: 'Día no laborable', clase: 'curso' },
  permiso: { texto: 'Permiso', clase: 'ok' },
  vacaciones: { texto: 'Vacaciones', clase: 'ok' },
  asueto: { texto: 'Asueto', clase: 'ok' },
  comision: { texto: 'Comisión de trabajo', clase: 'ok' },
  descanso: { texto: 'Día de descanso', clase: 'curso' },
}

export const SITUACION = {
  ninguno: 'Aún no marcas tu entrada',
  entrada: 'Estás en la sede',
  regreso: 'Estás en la sede',
  salida_temporal: 'Estás en una salida temporal',
  salida: 'Jornada cerrada',
}

export const iniciales = (nombre) =>
  nombre.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join('')

export const fechaCorta = (aaaammdd) => {
  const [y, m, d] = aaaammdd.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString('es-GT', {
    timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short',
  })
  return t.replace('.', '')
}

export const saludo = (hhmm) => {
  const h = Number(hhmm.slice(0, 2))
  return h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches'
}

export const horas = (min) => {
  const h = Math.floor(min / 60)
  const m = min % 60
  return `${h} h ${m} min`
}
