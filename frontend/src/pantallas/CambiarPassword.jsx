import { useState } from 'react'
import { api } from '../api'
import { useAuth } from '../auth'

// Cambio de contraseña. Con `forzado` (la administradora la restableció) no se puede omitir.
export default function CambiarPassword({ forzado = false, alTerminar, alCancelar }) {
  const { salir } = useAuth()
  const [actual, setActual] = useState('')
  const [nueva, setNueva] = useState('')
  const [repetir, setRepetir] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState('')

  async function enviar(e) {
    e.preventDefault()
    setError('')
    if (nueva.length < 12) return setError('La contraseña nueva debe tener al menos 12 caracteres')
    if (nueva !== repetir) return setError('Las contraseñas nuevas no coinciden')
    setEnviando(true)
    try {
      await api('/api/auth/cambiar-password', { method: 'POST', body: { actual, nueva } })
      await alTerminar()
    } catch (err) {
      setError(err.message)
      setEnviando(false)
    }
  }

  return (
    <main className="pantalla">
      <form className="tarjeta" onSubmit={enviar} noValidate>
        <h1>{forzado ? 'Crea tu contraseña nueva' : 'Cambiar contraseña'}</h1>
        {forzado && (
          <p className="suave">La administradora restableció tu contraseña. Escribe la temporal que te dio y elige una nueva.</p>
        )}
        <label htmlFor="cp-actual">{forzado ? 'Contraseña temporal' : 'Contraseña actual'}</label>
        <input id="cp-actual" type="password" autoComplete="current-password" value={actual} onChange={(e) => setActual(e.target.value)} />
        <label htmlFor="cp-nueva">Contraseña nueva (mínimo 12 caracteres)</label>
        <input id="cp-nueva" type="password" autoComplete="new-password" value={nueva} onChange={(e) => setNueva(e.target.value)} />
        <label htmlFor="cp-repetir">Repite la contraseña nueva</label>
        <input id="cp-repetir" type="password" autoComplete="new-password" value={repetir} onChange={(e) => setRepetir(e.target.value)} />
        {error && <p className="error" role="alert">{error}</p>}
        <button className="boton" type="submit" disabled={enviando || !actual || !nueva || !repetir}>
          {enviando ? 'Guardando…' : 'Guardar contraseña'}
        </button>
        {!forzado && alCancelar && (
          <button type="button" className="boton secundario" onClick={alCancelar}>Cancelar</button>
        )}
        {forzado && (
          <button type="button" className="enlace-boton" onClick={salir}>Cerrar sesión</button>
        )}
      </form>
    </main>
  )
}
