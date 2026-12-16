import { useEffect, useState } from 'react'
import { api } from '../api'
import { ESTADOS_JORNADA, duracion, fechaCorta, hora } from '../formato'
import Filtros from './Filtros'
import { TEXTO_PERIODO } from './periodos'

const ORDEN_ESTADOS = [
  'a_tiempo', 'tardanza', 'tardanza_grave', 'salida_anticipada',
  'ausente', 'incompleto', 'en_curso', 'permiso', 'vacaciones', 'comision', 'descanso', 'asueto',
]

const metros = (v) => `${Math.round(v)} m`
function textoDistancia(j) {
  const partes = []
  if (j.distancia_entrada != null) partes.push(`E ${metros(j.distancia_entrada)}`)
  if (j.distancia_salida != null) partes.push(`S ${metros(j.distancia_salida)}`)
  return partes.length ? partes.join(' · ') : '—'
}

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
          Distancia a la sede al entrar (E) y al salir (S). En naranja: marcó a 80 % o más del límite permitido.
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
                <th>Salida</th><th>Retraso</th><th>Fuera</th><th>Trabajado</th><th>Distancia</th>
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
                    <td className="ajusta" title={j.radio_m ? `Límite de la sede: ${j.radio_m} m` : undefined} style={j.cerca_del_borde ? { color: '#9a5b00', fontWeight: 600 } : undefined}>
                      {textoDistancia(j)}
                    </td>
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
