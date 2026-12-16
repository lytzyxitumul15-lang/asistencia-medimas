import { useEffect, useState } from 'react'
import { descargar } from '../api'
import { PERIODOS, rangoPeriodo } from './periodos'

// Se llena con lo que el administrador está viendo, pero se puede ampliar antes de descargar.
export default function Exportar({ vista, rango, hoy, filtros }) {
  const [desde, setDesde] = useState(rango.desde)
  const [hasta, setHasta] = useState(rango.hasta)
  const [todos, setTodos] = useState(false)
  const [bajando, setBajando] = useState('')
  const [error, setError] = useState('')

  // Si cambian los filtros de arriba, el cuadro vuelve a llenarse con ellos
  useEffect(() => {
    setDesde(rango.desde)
    setHasta(rango.hasta)
    setTodos(false)
  }, [rango.desde, rango.hasta, vista.usuario_id, vista.sede_id])

  const empleado = !todos && vista.usuario_id
    ? filtros.empleados.find((e) => e.id === vista.usuario_id)
    : null
  const sede = filtros.sedes.find((s) => s.id === vista.sede_id)
  const descripcion = [
    sede ? sede.nombre : filtros.sedes.length === 1 ? filtros.sedes[0].nombre : 'todas las sedes',
    empleado ? empleado.nombre : 'todos los empleados',
  ].join(' · ')
  const invalido = !desde || !hasta || desde > hasta

  async function bajar(formato) {
    setError('')
    setBajando(formato)
    try {
      const q = new URLSearchParams({ desde, hasta, formato })
      if (vista.sede_id) q.set('sede_id', vista.sede_id)
      if (empleado) q.set('usuario_id', empleado.id)
      await descargar(`/api/panel/exportar?${q}`, `jornadas_${desde}_a_${hasta}.${formato}`)
    } catch (e) {
      setError(e.message)
    } finally {
      setBajando('')
    }
  }

  return (
    <section className="tarjeta-panel" aria-label="Exportar reporte">
      <h2>Exportar reporte</h2>
      <p className="suave pequeno-texto">
        Se llena con lo que estás viendo ({descripcion}), pero puedes ampliarlo antes de descargar.
      </p>
      <div className="pastillas">
        {PERIODOS.filter((p) => p.id !== 'hoy').map((p) => {
          const r = rangoPeriodo(p.id, hoy)
          return (
            <button
              key={p.id}
              type="button"
              className={desde === r.desde && hasta === r.hasta ? 'activa' : ''}
              onClick={() => { setDesde(r.desde); setHasta(r.hasta) }}
            >
              {p.texto}
            </button>
          )
        })}
        <button
          type="button"
          className={todos || !vista.usuario_id ? 'activa' : ''}
          disabled={!vista.usuario_id}
          onClick={() => setTodos(true)}
        >
          Todos los empleados
        </button>
      </div>
      <div className="fila-export">
        <div className="campo">
          <label htmlFor="exp-desde">Desde</label>
          <input id="exp-desde" type="date" value={desde} max={hasta || undefined} onChange={(e) => setDesde(e.target.value)} />
        </div>
        <div className="campo">
          <label htmlFor="exp-hasta">Hasta</label>
          <input id="exp-hasta" type="date" value={hasta} min={desde || undefined} onChange={(e) => setHasta(e.target.value)} />
        </div>
        <button type="button" className="btn-linea" disabled={invalido || !!bajando} onClick={() => bajar('csv')}>
          {bajando === 'csv' ? 'Descargando…' : 'CSV'}
        </button>
        <button type="button" className="btn-lleno" disabled={invalido || !!bajando} onClick={() => bajar('xlsx')}>
          {bajando === 'xlsx' ? 'Descargando…' : 'Excel'}
        </button>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  )
}
