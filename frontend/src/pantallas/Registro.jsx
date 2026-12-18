import { useState } from 'react'
import { api } from '../api'

// Solicitud de acceso: la cuenta queda pendiente hasta que la administradora la aprueba
export default function Registro({ alVolver }) {
  const [nombre, setNombre] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [codigo, setCodigo] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState('')
  const [listo, setListo] = useState(false)

  async function enviar(e) {
    e.preventDefault()
    setError('')
    if (password.length < 12) return setError('La contraseña debe tener al menos 12 caracteres')
    setEnviando(true)
    try {
      await api('/api/auth/registro', {
        method: 'POST',
        body: { nombre: nombre.trim(), email: email.trim().toLowerCase(), password, codigo_empresa: codigo.trim() },
      })
      setListo(true)
    } catch (err) {
      setError(err.message)
    } finally {
      setEnviando(false)
    }
  }

  if (listo) {
    return (
      <main className="pantalla">
        <div className="tarjeta">
          <img className="logo" src="/logo-medimas.png" alt="Medi+Más" />
          <h1>Solicitud enviada</h1>
          <p className="suave">
            Tu cuenta quedó pendiente. Cuando la administradora la apruebe, podrás entrar con tu correo y tu contraseña.
          </p>
          <button type="button" className="boton" onClick={alVolver}>Volver a iniciar sesión</button>
        </div>
      </main>
    )
  }

  return (
    <main className="pantalla">
      <form className="tarjeta" onSubmit={enviar} noValidate>
        <img className="logo" src="/logo-medimas.png" alt="Medi+Más" />
        <h1>Solicita tu acceso</h1>
        <label htmlFor="rg-nombre">Nombre completo</label>
        <input id="rg-nombre" type="text" autoComplete="name" value={nombre} onChange={(e) => setNombre(e.target.value)} />
        <label htmlFor="rg-email">Correo</label>
        <input id="rg-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <label htmlFor="rg-pass">Contraseña (mínimo 12 caracteres)</label>
        <input id="rg-pass" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        <label htmlFor="rg-codigo">Código de la empresa</label>
        <input id="rg-codigo" type="text" autoCapitalize="characters" value={codigo} onChange={(e) => setCodigo(e.target.value)} />
        {error && <p className="error" role="alert">{error}</p>}
        <button className="boton" type="submit" disabled={enviando || !nombre || !email || !password || !codigo}>
          {enviando ? 'Enviando…' : 'Enviar solicitud'}
        </button>
        <p className="suave centro">
          <button type="button" className="enlace-boton" onClick={alVolver}>Ya tengo cuenta, volver</button>
        </p>
      </form>
    </main>
  )
}
