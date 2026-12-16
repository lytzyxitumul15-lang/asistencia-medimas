import { useEffect, useState } from 'react'
import { api } from '../api'
import '../solicitudes/solicitudes.css'

export default function Ajustes() {
  const [datos, setDatos] = useState(null)
  const [error, setError] = useState('')
  const [guardando, setGuardando] = useState(false)

  useEffect(() => {
    api('/api/admin/ajustes').then(setDatos).catch((e) => setError(e.message))
  }, [])

  async function cambiar(valor) {
    setGuardando(true)
    setError('')
    try {
      setDatos(await api('/api/admin/ajustes', { method: 'PUT', body: { avisos_correo: valor } }))
    } catch (e) {
      setError(e.message)
    } finally {
      setGuardando(false)
    }
  }

  return (
    <div>
      <h1 className="titulo-seccion">Ajustes</h1>
      {error && <p className="error" role="alert">{error}</p>}
      {!datos && !error && <p className="suave">Cargando…</p>}
      {datos && (
        <div className="sol-item">
          <div className="cabecera"><span className="tipo">Avisos por correo</span></div>
          <p>
            Estado: <strong>{datos.avisos_correo ? 'Activados' : 'Desactivados'}</strong>
          </p>
          <p className="sol-ayuda">
            Si los activas, los administradores reciben un correo cuando hay una cuenta nueva o una solicitud por revisar,
            y cada empleado cuando le aprueban su cuenta o resuelven su solicitud. Son avisos al momento, sin resúmenes.
            Para ver todo, basta con entrar a la página.
          </p>
          {datos.avisos_correo && !datos.correo_configurado && (
            <p className="error" role="alert">
              El servicio de correo todavía no está configurado en el servidor, así que por ahora no se enviará nada.
            </p>
          )}
          <div className="sol-acciones">
            <button type="button" className={datos.avisos_correo ? 'sol-btn linea' : 'sol-btn'} disabled={guardando} onClick={() => cambiar(!datos.avisos_correo)}>
              {datos.avisos_correo ? 'Desactivar avisos' : 'Activar avisos'}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
