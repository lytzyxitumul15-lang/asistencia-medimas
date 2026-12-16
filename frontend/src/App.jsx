import { useAuth } from './auth'
import Login from './pantallas/Login'
import Panel from './panel/Panel'
import Marcaje from './pantallas/Marcaje'
import CambiarPassword from './pantallas/CambiarPassword'

export default function App() {
  const { usuario, cargando, refrescar } = useAuth()
  if (cargando) return <p className="cargando">Cargando…</p>
  if (!usuario) return <Login />
  if (usuario.debe_cambiar_password) return <CambiarPassword forzado alTerminar={refrescar} />
  return usuario.rol === 'admin' ? <Panel /> : <Marcaje />
}
