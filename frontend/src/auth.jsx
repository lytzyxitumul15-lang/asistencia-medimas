import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { api, onSesionVencida, token } from './api'

const AuthContext = createContext(null)
export const useAuth = () => useContext(AuthContext)

export function AuthProvider({ children }) {
  const [usuario, setUsuario] = useState(null)
  const [cargando, setCargando] = useState(Boolean(token.get()))

  const salir = useCallback(() => {
    token.clear()
    setUsuario(null)
  }, [])

  useEffect(() => {
    onSesionVencida(salir)
  }, [salir])

  // Si ya había un token en esta pestaña, se confirma con el servidor.
  useEffect(() => {
    if (!token.get()) return
    api('/api/auth/me')
      .then((r) => setUsuario(r.usuario))
      .catch(() => token.clear())
      .finally(() => setCargando(false))
  }, [])

  const entrar = useCallback(async (email, password) => {
    const r = await api('/api/auth/login', { method: 'POST', body: { email, password } })
    token.set(r.token)
    const me = await api('/api/auth/me')
    setUsuario(me.usuario)
    return me.usuario
  }, [])

  return (
    <AuthContext.Provider value={{ usuario, cargando, entrar, salir }}>
      {children}
    </AuthContext.Provider>
  )
}
