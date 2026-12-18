import { useEffect, useState } from 'react'
import { api } from '../api'
import { ESTADOS_JORNADA, duracion, fechaCorta, hora } from '../formato'
import Filtros from './Filtros'
import { TEXTO_PERIODO } from './periodos'

const ORDEN_ESTADOS = [
  'a_tiempo', 'tardanza', 'tardanza_grave', 'salida_anticipada',
  'ausente', 'incompleto', 'en_curso', 'permiso', 'vacaciones', 'comision', 'descanso', 'asueto',
]

const textoDist = (v) => (v == null ? '—' : `${Math.round(v)} m`)
// Naranja si marcó a 80 % o más del límite permitido
const estiloDist = (v, radio) => (v != null && radio && v >= radio * 0.8 ? { color: '#9a5b00', fontWeight: 600 } : undefined)

export default function Jornadas({ filtros, vista, setVista, rango }) {
  const [estado, setEstado] = useState('')
  const [datos, setDatos] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let vigente = true
    setDatos(null)
    const q = new URLSearchParams({ desde: rango.desde, hasta: rango.hasta })
    if (vista.sede_id) q.set('sede_id', vista.sede_id)
    if (vista.usuario_id) q.set('usuario_id', vista.usuario_id)
    if (estado) q.set('estado', estado)
    api(`/api/jornadas?${q}`)
      .then((r) => { if (vigente) { setDatos(r); setError('') } })
      .catch((e) => { if (vigente) setError(e.message) })
    return () => { vigente = false }
  }, [rango.desde, rango.hasta, vista.sede_id, vista.usuario_id, estado])

  return (
    <>
      <div className="encabezado">
        <div>
          <h1>Jornadas</h1>
          <p className="suave">{TEXTO_PERIODO[vista.periodo]} · {rango.desde} a {rango.hasta}</p>
        </div>
      </div>
      <Filtros vista={vista} setVista={setVista} filtros={filtros} />
      <div className="filtros">
        <select aria-label="Estado" value={estado} onChange={(e) => setEstado(e.target.value)}>
          <option value="">Todos los estados</option>
          {ORDEN_ESTADOS.map((k) => <option key={k} value={k}>{ESTADOS_JORNADA[k].texto}</option>)}
        </select>
        {datos && <span className="suave pequeno-texto">{datos.total} jornadas</span>}
      </div>

      {datos && datos.jornadas.some((j) => j.distancia_entrada != null || j.distancia_salida != null) && (
        <p className="suave pequeno-texto">
          Distancia entre el teléfono y la sede al marcar. {datos.jornadas.find((j) => j.radio_m)?.radio_m ? `El límite para marcar es ${datos.jornadas.find((j) => j.radio_m).radio_m} m. ` : ''}En naranja: marcó pegado al límite (80 % o más).
        </p>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      {!datos && !error && <p className="suave">Cargando…</p>}
      {datos && datos.jornadas.length === 0 && (
        <p className="suave">No hay jornadas con estos filtros. Las jornadas se cierran cada noche a las 23:55.</p>
      )}
      {datos && datos.jornadas.length > 0 && (
        <div className="tabla-envoltura">
          <table className="tabla">
            <thead>
              <tr>
                <th>Fecha</th><th>Empleado</th><th>Estado</th><th>Entrada</th>
                <th>Salida</th><th>Retraso</th><th>Fuera</th><th>Trabajado</th><th title="Metros entre el teléfono y la sede al marcar la entrada">Dist. entrada</th><th title="Metros entre el teléfono y la sede al marcar la salida">Dist. salida</th>
              </tr>
            </thead>
            <tbody>
              {datos.jornadas.map((j) => {
                const est = ESTADOS_JORNADA[j.estado] || { texto: j.estado, clase: 'curso' }
                return (
                  <tr key={`${j.usuario_id}-${j.fecha}`}>
                    <td>{fechaCorta(j.fecha)}</td>
                    <td>{j.nombre || j.email}</td>
                    <td><span className={`etiqueta ${est.clase}`}>{est.texto}</span></td>
                    <td>{j.hora_entrada ? hora(j.hora_entrada) : '—'}</td>
                    <td>{j.hora_salida ? hora(j.hora_salida) : '—'}</td>
                    <td>{j.minutos_retraso ? `${j.minutos_retraso} min` : '—'}</td>
                    <td>{j.minutos_fuera ? `${j.minutos_fuera} min` : '—'}</td>
                    <td>{j.minutos_trabajados != null ? duracion(j.minutos_trabajados) : '—'}</td>
                    <td className="ajusta" style={estiloDist(j.distancia_entrada, j.radio_m)}>{textoDist(j.distancia_entrada)}</td>
                    <td className="ajusta" style={estiloDist(j.distancia_salida, j.radio_m)}>{textoDist(j.distancia_salida)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}
