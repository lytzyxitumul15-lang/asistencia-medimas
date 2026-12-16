import { useEffect, useState } from 'react'
import { api } from '../api'
import { iniciales } from '../formato'

const ESTADO = {
  activo: { texto: 'Activo', clase: 'ok' },
  pendiente: { texto: 'Pendiente', clase: 'aviso' },
  inactivo: { texto: 'Inactivo', clase: 'ausente' },
}

export default function Empleados({ filtros }) {
  const [lista, setLista] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    api('/api/admin/usuarios')
      .then((r) => setLista(r.usuarios))
      .catch((e) => setError(e.message))
  }, [])

  const sede = (id) => filtros.sedes.find((s) => s.id === id)?.nombre || '—'

  return (
    <>
      <div className="encabezado"><div><h1>Empleados</h1><p className="suave">Todas las cuentas de la empresa</p></div></div>
      {error && <p className="error" role="alert">{error}</p>}
      {!lista && !error && <p className="suave">Cargando…</p>}
      {lista && (
        <div className="tabla-envoltura">
          <table className="tabla">
            <thead><tr><th>Nombre</th><th>Correo</th><th>Rol</th><th>Sede</th><th>Estado</th></tr></thead>
            <tbody>
              {lista.map((u) => {
                const est = ESTADO[u.estado] || { texto: u.estado, clase: 'curso' }
                return (
                  <tr key={u.id}>
                    <td><span className="persona-fila"><span className="avatar chico gris">{iniciales(u.nombre)}</span>{u.nombre}</span></td>
                    <td>{u.email}</td>
                    <td>{u.rol === 'admin' ? 'Administrador' : 'Empleado'}</td>
                    <td>{sede(u.sede_id)}</td>
                    <td><span className={`etiqueta ${est.clase}`}>{est.texto}</span></td>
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
