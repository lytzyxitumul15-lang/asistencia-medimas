import { useState } from 'react'
import { useAuth } from '../auth'
import Registro from './Registro'

const MENSAJES_ESTADO = {
  401: 'Correo o contraseña incorrectos',
}

export default function Login() {
  const { entrar } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [ver, setVer] = useState(false)
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [registrando, setRegistrando] = useState(false)

  async function enviar(e) {
    e.preventDefault()
    setError('')
    setEnviando(true)
    try {
      await entrar(email.trim().toLowerCase(), password)
    } catch (err) {
      setError(MENSAJES_ESTADO[err.status] || err.message)
    } finally {
      setEnviando(false)
    }
  }

  if (registrando) return <Registro alVolver={() => setRegistrando(false)} />

  return (
    <main className="pantalla">
      <form className="tarjeta" onSubmit={enviar} noValidate>
        <img className="logo" src="/logo-medimas.png" alt="Medi+Más" />
        <h1>Inicia sesión</h1>

        <label htmlFor="email">Correo</label>
        <input
          id="email"
          type="email"
          autoComplete="username"
          inputMode="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />

        <label htmlFor="password">Contraseña</label>
        <div className="campo-clave">
          <input
            id="password"
            type={ver ? 'text' : 'password'}
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          <button type="button" className="mostrar" onClick={() => setVer(!ver)}>
            {ver ? 'Ocultar' : 'Mostrar'}
          </button>
        </div>

        {error && <p className="error" role="alert">{error}</p>}

        <button className="boton" type="submit" disabled={enviando || !email || !password}>
          {enviando ? 'Entrando…' : 'Entrar'}
        </button>

        <p className="suave centro">
          ¿Aún no tienes cuenta? <button type="button" className="enlace-boton" onClick={() => setRegistrando(true)}>Solicita tu acceso</button>
        </p>
        <p className="nota">
          Tu ubicación solo se lee en el momento de marcar, dentro de tu horario laboral.
        </p>
      </form>
    </main>
  )
}
