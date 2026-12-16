import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { api, onSesionVencida, token } from './api'

const CLAVE_USUARIO = 'medimas_usuario'
const leerUsuario = () => { try { return JSON.parse(localStorage.getItem(CLAVE_USUARIO)) } catch { return null } }
const guardarUsuario = (u) => { try { localStorage.setItem(CLAVE_USUARIO, JSON.stringify(u)) } catch { /* sin almacenamiento */ } }
const borrarUsuario = () => { try { localStorage.removeItem(CLAVE_USUARIO) } catch { /* sin almacenamiento */ } }

const AuthContext = createContext(null)
export const useAuth = () => useContext(AuthContext)

export function AuthProvider({ children }) {
  const [usuario, setUsuario] = useState(null)
  const [cargando, setCargando] = useState(Boolean(token.get()))

  const salir = useCallback(() => {
    token.clear()
    borrarUsuario()
    setUsuario(null)
  }, [])

  useEffect(() => {
    onSesionVencida(salir)
  }, [salir])

  // Si ya había un token en esta pestaña, se confirma con el servidor.
  useEffect(() => {
    if (!token.get()) return
    api('/api/auth/me')
      .then((r) => { guardarUsuario(r.usuario); setUsuario(r.usuario) })
      .catch((e) => {
        // Sin conexión: se conserva la sesión con el último usuario conocido.
        const guardado = e && e.status === 0 ? leerUsuario() : null
        if (guardado) setUsuario(guardado)
        else { token.clear(); borrarUsuario() }
      })
      .finally(() => setCargando(false))
  }, [])

  const entrar = useCallback(async (email, password) => {
    const r = await api('/api/auth/login', { method: 'POST', body: { email, password } })
    token.set(r.token)
    const me = await api('/api/auth/me')
    guardarUsuario(me.usuario)
    setUsuario(me.usuario)
    return me.usuario
  }, [])

  // Tras cambiar la contraseña se vuelve a leer el usuario (ya no debe cambiarla)
  const refrescar = useCallback(async () => {
    const me = await api('/api/auth/me')
    guardarUsuario(me.usuario)
    setUsuario(me.usuario)
  }, [])

  return (
    <AuthContext.Provider value={{ usuario, cargando, entrar, salir, refrescar }}>
      {children}
    </AuthContext.Provider>
  )
}
