import { useCallback, useEffect, useMemo, useState } from 'react'
import { api } from '../api'
import { TIPOS_SOL } from '../solicitudes/texto'
import '../solicitudes/solicitudes.css'

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre']
const CABECERA = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']

const hoyGT = () => new Date(Date.now() - 6 * 3600 * 1000).toISOString().slice(0, 10)
const mesDe = (f) => f.slice(0, 7)
const mover = (mes, n) => {
  const [y, m] = mes.split('-').map(Number)
  const d = new Date(Date.UTC(y, m - 1 + n, 1))
  return d.toISOString().slice(0, 7)
}
const textoFecha = (f) => {
  const [y, m, d] = f.split('-').map(Number)
  const dia = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'][new Date(Date.UTC(y, m - 1, d)).getUTCDay()]
  return `${dia} ${d} de ${MESES[m - 1].toLowerCase()}`
}

// Celdas del mes: huecos al inicio para alinear con lunes
function celdas(mes) {
  const [y, m] = mes.split('-').map(Number)
  const primero = new Date(Date.UTC(y, m - 1, 1)).getUTCDay() // 0 = domingo
  const huecos = (primero + 6) % 7
  const total = new Date(Date.UTC(y, m, 0)).getUTCDate()
  const lista = Array(huecos).fill(null)
  for (let d = 1; d <= total; d += 1) lista.push(`${mes}-${String(d).padStart(2, '0')}`)
  return lista
}

function deldia(s, f) {
  if (s.tipo === 'cambio_dia') {
    if (s.fecha_desde === f) return `${s.empleado} · trabaja este asueto`
    if (s.fecha_descanso === f) return `${s.empleado} · descansa (cambio de día)`
    return null
  }
  if (f < s.fecha_desde || f > s.fecha_hasta) return null
  const hora = s.hora_desde ? ` (${s.hora_desde}–${s.hora_hasta})` : ''
  return `${s.empleado} · ${TIPOS_SOL[s.tipo]}${hora}`
}

export default function Calendario({ alCambiar = () => {} }) {
  const hoy = hoyGT()
  const [mes, setMes] = useState(mesDe(hoy))
  const [datos, setDatos] = useState(null)
  const [error, setError] = useState('')
  const [dia, setDia] = useState(hoy)
  const [nombre, setNombre] = useState('')
  const [hasta, setHasta] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [quitando, setQuitando] = useState(null)

  const cargar = useCallback(() => {
    setError('')
    api(`/api/calendario?mes=${mes}`).then(setDatos).catch((e) => setError(e.message))
  }, [mes])
  useEffect(() => { setDatos(null); cargar() }, [cargar])

  const asuetoDe = useMemo(() => new Map((datos?.asuetos || []).map((a) => [a.fecha, a])), [datos])
  const delDia = useMemo(
    () => (datos?.solicitudes || []).map((s) => deldia(s, dia)).filter(Boolean),
    [datos, dia]
  )
  const cuenta = (f) => (datos?.solicitudes || []).filter((s) => deldia(s, f)).length

  function elegir(f) {
    setDia(f)
    setHasta('')
    setQuitando(null)
  }

  async function agregar(e) {
    e.preventDefault()
    if (!nombre.trim()) return setError('Escribe el nombre del asueto')
    if (hasta && hasta < dia) return setError('La fecha final no puede ser antes de la inicial')
    setGuardando(true)
    setError('')
    try {
      await api('/api/calendario/asuetos', {
        method: 'POST',
        body: { fecha: dia, nombre: nombre.trim(), ...(hasta ? { fecha_hasta: hasta } : {}) },
      })
      setNombre('')
      setHasta('')
      cargar()
      alCambiar()
    } catch (err) {
      setError(err.message)
    } finally {
      setGuardando(false)
    }
  }

  async function quitar(id) {
    setError('')
    try {
      await api(`/api/calendario/asuetos/${id}`, { method: 'DELETE' })
      setQuitando(null)
      cargar()
      alCambiar()
    } catch (err) {
      setError(err.message)
    }
  }

  const [y, m] = mes.split('-').map(Number)
  const asueto = asuetoDe.get(dia)

  return (
    <div>
      <h1 className="titulo-seccion">Calendario</h1>
      <p className="sol-ayuda">
        Los asuetos que marques aquí no se cuentan como ausencia. Si alguien trabaja ese día, su marcaje cuenta normal.
      </p>

      <div className="cal-mes">
        <button type="button" className="sol-btn linea" aria-label="Mes anterior" onClick={() => setMes(mover(mes, -1))}>‹</button>
        <strong>{MESES[m - 1]} {y}</strong>
        <button type="button" className="sol-btn linea" aria-label="Mes siguiente" onClick={() => setMes(mover(mes, 1))}>›</button>
      </div>

      <div className="cal-rejilla" role="grid" aria-label={`${MESES[m - 1]} ${y}`}>
        {CABECERA.map((c) => <div key={c} className="cal-cab">{c}</div>)}
        {celdas(mes).map((f, i) => {
          if (!f) return <div key={`h${i}`} />
          const a = asuetoDe.get(f)
          const n = cuenta(f)
          const clases = ['cal-dia', a ? 'asueto' : '', f === dia ? 'elegido' : '', f === hoy ? 'hoy' : ''].join(' ')
          return (
            <button type="button" key={f} className={clases} onClick={() => elegir(f)} aria-label={`${textoFecha(f)}${a ? `, asueto: ${a.nombre}` : ''}`}>
              <span className="num">{Number(f.slice(8))}</span>
              {a && <span className="cal-nombre">{a.nombre}</span>}
              {n > 0 && <span className="cal-punto">{n}</span>}
            </button>
          )
        })}
      </div>

      {error && <p className="error" role="alert">{error}</p>}
      {!datos && !error && <p className="suave">Cargando…</p>}

      <div className="sol-item cal-detalle">
        <div className="cabecera"><span className="tipo">{textoFecha(dia)}</span></div>

        {asueto ? (
          <>
            <p><strong>Asueto:</strong> {asueto.nombre}</p>
            <div className="sol-acciones">
              {quitando === asueto.id ? (
                <>
                  <button type="button" className="sol-btn peligro" onClick={() => quitar(asueto.id)}>Sí, quitar asueto</button>
                  <button type="button" className="sol-btn linea" onClick={() => setQuitando(null)}>No</button>
                </>
              ) : (
                <button type="button" className="sol-btn linea" onClick={() => setQuitando(asueto.id)}>Quitar asueto</button>
              )}
            </div>
          </>
        ) : (
          <form onSubmit={agregar} className="cal-form">
            <label htmlFor="cal-nombre">Marcar como asueto</label>
            <input id="cal-nombre" type="text" maxLength={120} placeholder="Ej. Día de la Independencia" value={nombre} onChange={(e) => setNombre(e.target.value)} />
            <label htmlFor="cal-hasta">Hasta (si son varios días seguidos, opcional)</label>
            <input id="cal-hasta" type="date" min={dia} value={hasta} onChange={(e) => setHasta(e.target.value)} />
            <div className="sol-acciones">
              <button type="submit" className="sol-btn" disabled={guardando}>{guardando ? 'Guardando…' : 'Agregar asueto'}</button>
            </div>
          </form>
        )}

        <p className="cal-sub">Aprobados ese día</p>
        {delDia.length === 0 ? (
          <p className="suave">Nada aprobado para este día.</p>
        ) : (
          <ul className="cal-lista">
            {delDia.map((t, i) => <li key={i}>{t}</li>)}
          </ul>
        )}
      </div>
    </div>
  )
}
