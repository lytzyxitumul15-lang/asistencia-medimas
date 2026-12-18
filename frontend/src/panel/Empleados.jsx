import { Fragment, useCallback, useEffect, useState } from 'react'
import { api } from '../api'
import { iniciales } from '../formato'
import '../solicitudes/solicitudes.css'

const ESTADO = {
  activo: { texto: 'Activo', clase: 'ok' },
  pendiente: { texto: 'Pendiente', clase: 'aviso' },
  inactivo: { texto: 'Inactivo', clase: 'ausente' },
}

const DIAS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb']
const diasTexto = (d) => (d || []).map((n) => DIAS[n % 7]).join(' ')

// Cambio permanente de turno: solo el turno nuevo y desde qué fecha rige
function CambiarTurno({ u, turnos, hoy, alTerminar, alCancelar }) {
  const [turnoId, setTurnoId] = useState('')
  const [desde, setDesde] = useState(hoy)
  const [trabajando, setTrabajando] = useState(false)
  const [error, setError] = useState('')

  async function guardar() {
    if (!turnoId) return setError('Elige el turno nuevo')
    setTrabajando(true)
    setError('')
    try {
      await api(`/api/admin/usuarios/${u.id}/turno`, {
        method: 'POST',
        body: { turno_id: Number(turnoId), vigente_desde: desde },
      })
      await alTerminar()
    } catch (e) {
      setError(e.message)
      setTrabajando(false)
    }
  }

  const disponibles = turnos.filter((t) => !t.sede_id || t.sede_id === u.sede_id)

  return (
    <div className="sol-form" style={{ margin: '8px 0' }}>
      <strong>Cambiar turno de {u.nombre}</strong>
      <p className="sol-ayuda">
        Aplica desde la fecha que elijas y el turno anterior termina el día antes. Los días ya cerrados conservan su turno.
      </p>
      <div className="sol-fila">
        <div>
          <label htmlFor={`t-${u.id}`}>Turno nuevo</label>
          <select id={`t-${u.id}`} value={turnoId} onChange={(e) => setTurnoId(e.target.value)}>
            <option value="">Elige…</option>
            {disponibles.map((t) => (
              <option key={t.id} value={t.id}>{t.nombre} · {diasTexto(t.dias_semana)}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={`d-${u.id}`}>Desde</label>
          <input id={`d-${u.id}`} type="date" min={hoy} value={desde} onChange={(e) => setDesde(e.target.value)} />
        </div>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="sol-acciones">
        <button type="button" className="sol-btn" disabled={trabajando} onClick={guardar}>
          {trabajando ? 'Guardando…' : 'Guardar cambio'}
        </button>
        <button type="button" className="sol-btn linea" disabled={trabajando} onClick={alCancelar}>Cancelar</button>
      </div>
    </div>
  )
}

// Acciones de cuenta: desactivar, reactivar y restablecer contraseña (cada una pide confirmación)
function AccionesCuenta({ u, alTerminar, alCambiarTurno }) {
  const [abierto, setAbierto] = useState(false)
  const [paso, setPaso] = useState(null) // 'desactivar' | 'restablecer'
  const [trabajando, setTrabajando] = useState(false)
  const [error, setError] = useState('')
  const [temporal, setTemporal] = useState('')

  async function ejecutar(accion) {
    setTrabajando(true)
    setError('')
    try {
      const r = await api(`/api/admin/usuarios/${u.id}/${accion}`, { method: 'POST' })
      setPaso(null)
      if (r.password_temporal) setTemporal(r.password_temporal)
      else await alTerminar()
    } catch (e) {
      setError(e.message)
    } finally {
      setTrabajando(false)
    }
  }

  if (temporal) {
    return (
      <div className="sol-form" style={{ margin: '4px 0' }}>
        <strong>Contraseña temporal de {u.nombre}</strong>
        <p style={{ fontFamily: 'monospace', fontSize: '1.2rem', userSelect: 'all' }}>{temporal}</p>
        <p className="sol-ayuda">Entrégasela en persona. Solo se muestra esta vez; al entrar tendrá que crear una nueva.</p>
        <button type="button" className="sol-btn" onClick={async () => { setTemporal(''); await alTerminar() }}>Listo</button>
      </div>
    )
  }

  if (paso) {
    const texto = paso === 'desactivar'
      ? `¿Desactivar a ${u.nombre}? No podrá entrar ni marcar. Su historial se conserva.`
      : `¿Restablecer la contraseña de ${u.nombre}? La actual dejará de servir.`
    return (
      <div>
        <p className="sol-ayuda">{texto}</p>
        <div className="sol-acciones">
          <button type="button" className="sol-btn peligro" disabled={trabajando} onClick={() => ejecutar(paso === 'desactivar' ? 'desactivar' : 'restablecer-password')}>Sí, continuar</button>
          <button type="button" className="sol-btn linea" disabled={trabajando} onClick={() => setPaso(null)}>No</button>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
      </div>
    )
  }

  const activo = u.estado === 'activo' && u.rol === 'empleado'
  const reactivable = u.estado === 'inactivo' && u.rol === 'empleado' && u.aprobado_en
  if (!activo && !reactivable) return null

  const elegir = (fn) => () => { setAbierto(false); fn() }
  return (
    <div className="menu-fila">
      <button
        type="button"
        className="menu-fila-boton"
        aria-label={`Acciones de ${u.nombre}`}
        aria-expanded={abierto}
        onClick={() => setAbierto(!abierto)}
      >
        ⋮
      </button>
      {abierto && (
        <ul className="menu-fila-lista">
          {activo && (
            <>
              <li><button type="button" onClick={elegir(alCambiarTurno)}>Cambiar turno</button></li>
              <li><button type="button" onClick={elegir(() => setPaso('restablecer'))}>Restablecer contraseña</button></li>
              <li><button type="button" className="peligro" onClick={elegir(() => setPaso('desactivar'))}>Desactivar</button></li>
            </>
          )}
          {reactivable && (
            <li><button type="button" disabled={trabajando} onClick={elegir(() => ejecutar('reactivar'))}>Reactivar</button></li>
          )}
        </ul>
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  )
}

export default function Empleados({ filtros }) {
  const [lista, setLista] = useState(null)
  const [turnos, setTurnos] = useState([])
  const [hoy, setHoy] = useState(filtros.fecha)
  const [editando, setEditando] = useState(null)
  const [error, setError] = useState('')

  const cargar = useCallback(async () => {
    try {
      const [u, t] = await Promise.all([api('/api/admin/usuarios'), api('/api/admin/turnos')])
      setLista(u.usuarios)
      setTurnos(t.turnos)
      setHoy(t.hoy)
      setError('')
    } catch (e) {
      setError(e.message)
    }
  }, [])

  useEffect(() => { cargar() }, [cargar])

  const sede = (id) => filtros.sedes.find((s) => s.id === id)?.nombre || '—'

  return (
    <>
      <div className="encabezado"><div><h1>Empleados</h1><p className="suave">Cuentas de la empresa y su turno actual</p></div></div>
      {error && <p className="error" role="alert">{error}</p>}
      {!lista && !error && <p className="suave">Cargando…</p>}
      {lista && (
        <div className="tabla-envoltura">
          <table className="tabla">
            <thead><tr><th>Nombre</th><th>Correo</th><th>Rol</th><th>Sede</th><th>Turno actual</th><th>Estado</th><th /></tr></thead>
            <tbody>
              {lista.map((u) => {
                const est = ESTADO[u.estado] || { texto: u.estado, clase: 'curso' }
                const esEmpleado = u.rol === 'empleado' && u.estado === 'activo'
                return (
                  <Fragment key={u.id}>
                  <tr>
                    <td><span className="persona-fila"><span className="avatar chico gris">{iniciales(u.nombre)}</span>{u.nombre}</span></td>
                    <td>{u.email}</td>
                    <td>{u.rol === 'admin' ? 'Administrador' : 'Empleado'}</td>
                    <td>{sede(u.sede_id)}</td>
                    <td className="ajusta">{u.turno ? u.turno.nombre : (esEmpleado ? 'Sin turno' : '—')}</td>
                    <td><span className={`etiqueta ${est.clase}`}>{est.texto}</span></td>
                    <td>
                      <AccionesCuenta u={u} alTerminar={cargar} alCambiarTurno={() => setEditando(u.id)} />
                    </td>
                  </tr>
                  {editando === u.id && (
                    <tr>
                      <td colSpan={7}>
                        <CambiarTurno
                          u={u}
                          turnos={turnos}
                          hoy={hoy}
                          alCancelar={() => setEditando(null)}
                          alTerminar={async () => { setEditando(null); await cargar() }}
                        />
                      </td>
                    </tr>
                  )}
                  </Fragment>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}
