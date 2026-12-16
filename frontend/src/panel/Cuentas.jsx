import { useCallback, useEffect, useState } from 'react'
import { api } from '../api'
import { iniciales } from '../formato'

function Pendiente({ u, turnos, alTerminar }) {
  const [turnoId, setTurnoId] = useState('')
  const [confirmando, setConfirmando] = useState(false)
  const [trabajando, setTrabajando] = useState(false)
  const [error, setError] = useState('')

  async function accion(ruta, body) {
    setTrabajando(true)
    setError('')
    try {
      await api(`/api/admin/usuarios/${u.id}/${ruta}`, { method: 'POST', body })
      await alTerminar()
    } catch (e) {
      setError(e.message)
      setTrabajando(false)
    }
  }

  return (
    <div className="tarjeta-panel cuenta">
      <div className="persona-fila">
        <span className="avatar ambar">{iniciales(u.nombre)}</span>
        <div>
          <div className="nombre">{u.nombre}</div>
          <div className="suave pequeno-texto">{u.email}</div>
        </div>
      </div>
      <div className="cuenta-acciones">
        <select aria-label={`Turno de ${u.nombre}`} value={turnoId} onChange={(e) => setTurnoId(e.target.value)}>
          <option value="">Sin turno por ahora</option>
          {turnos.map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}
        </select>
        {!confirmando ? (
          <>
            <button type="button" className="btn-lleno" disabled={trabajando}
              onClick={() => accion('aprobar', turnoId ? { turno_id: Number(turnoId) } : {})}>
              {trabajando ? 'Aprobando…' : 'Aprobar'}
            </button>
            <button type="button" className="btn-linea" disabled={trabajando} onClick={() => setConfirmando(true)}>
              Rechazar
            </button>
          </>
        ) : (
          <>
            <span className="pequeno-texto">¿Rechazar a {u.nombre.split(' ')[0]}?</span>
            <button type="button" className="btn-peligro" disabled={trabajando} onClick={() => accion('rechazar', {})}>
              {trabajando ? 'Rechazando…' : 'Sí, rechazar'}
            </button>
            <button type="button" className="btn-linea" disabled={trabajando} onClick={() => setConfirmando(false)}>
              Cancelar
            </button>
          </>
        )}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  )
}

export default function Cuentas({ filtros, alCambiar }) {
  const [lista, setLista] = useState(null)
  const [error, setError] = useState('')

  const cargar = useCallback(async () => {
    try {
      const r = await api('/api/admin/usuarios?estado=pendiente')
      setLista(r.usuarios)
      setError('')
    } catch (e) {
      setError(e.message)
    }
  }, [])

  useEffect(() => { cargar() }, [cargar])

  const terminar = async () => { await cargar(); alCambiar() }

  return (
    <>
      <div className="encabezado">
        <div><h1>Cuentas por aprobar</h1>
          <p className="suave">Los empleados se registran con el código de la empresa y esperan tu aprobación para poder marcar.</p>
        </div>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {!lista && !error && <p className="suave">Cargando…</p>}
      {lista && lista.length === 0 && <p className="suave">No hay cuentas esperando aprobación.</p>}
      <div className="lista-cuentas">
        {lista?.map((u) => <Pendiente key={u.id} u={u} turnos={filtros.turnos} alTerminar={terminar} />)}
      </div>
    </>
  )
}
