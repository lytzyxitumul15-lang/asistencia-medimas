import { useAuth } from './auth'
import Login from './pantallas/Login'
import Inicio from './pantallas/Inicio'
import Marcaje from './pantallas/Marcaje'

export default function App() {
  const { usuario, cargando } = useAuth()
  if (cargando) return <p className="cargando">Cargando…</p>
  if (!usuario) return <Login />
  return usuario.rol === 'admin' ? <Inicio /> : <Marcaje />
}
