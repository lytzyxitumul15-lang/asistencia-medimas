import { useCallback, useEffect, useMemo, useState } from 'react'
import { api } from '../api'
import { useAuth } from '../auth'
import { iniciales } from '../formato'
import { rangoPeriodo } from './periodos'
import Resumen from './Resumen'
import Jornadas from './Jornadas'
import Empleados from './Empleados'
import Cuentas from './Cuentas'
import Auditoria from './Auditoria'
import Calendario from './Calendario'
import Ajustes from './Ajustes'
import CambiarPassword from '../pantallas/CambiarPassword'
import Permisos from './Permisos'
import './panel.css'

const MENU = [
  { id: 'resumen', texto: 'Resumen', icono: '▦' },
  { id: 'jornadas', texto: 'Jornadas', icono: '☰' },
  { id: 'empleados', texto: 'Empleados', icono: '◉' },
  { id: 'cuentas', texto: 'Cuentas', icono: '✓' },
  { id: 'permisos', texto: 'Permisos', icono: '▤' },
  { id: 'calendario', texto: 'Calendario', icono: '▥' },
  { id: 'auditoria', texto: 'Auditoría', icono: '⛨' },
  { id: 'ajustes', texto: 'Ajustes', icono: '⚙' },
]

export default function Panel() {
  const { usuario, salir, refrescar } = useAuth()
  const [seccion, setSeccion] = useState('resumen')
  const [menuAbierto, setMenuAbierto] = useState(false)
  const [filtros, setFiltros] = useState(null)
  const [ahora, setAhora] = useState(null)
  const [error, setError] = useState('')
  const [vista, setVista] = useState({ periodo: 'semana', sede_id: null, usuario_id: null })

  const cargarAhora = useCallback(() => {
    api('/api/panel/ahora').then(setAhora).catch(() => { /* se reintenta al minuto */ })
  }, [])

  useEffect(() => {
    api('/api/panel/filtros').then(setFiltros).catch((e) => setError(e.message))
    cargarAhora()
    const t = setInterval(cargarAhora, 60000)
    return () => clearInterval(t)
  }, [cargarAhora])

  const rango = useMemo(
    () => (filtros ? rangoPeriodo(vista.periodo, filtros.fecha) : null),
    [filtros, vista.periodo],
  )

  const irA = (id) => { setSeccion(id); setMenuAbierto(false); window.scrollTo(0, 0) }
  const pendientes = ahora?.cuentas_pendientes || 0
  const solPendientes = ahora?.solicitudes_pendientes || 0

  let contenido
  if (error) contenido = <p className="error" role="alert">{error}</p>
  else if (!filtros) contenido = <p className="suave">Cargando…</p>
  else if (seccion === 'resumen') contenido = <Resumen usuario={usuario} ahora={ahora} filtros={filtros} vista={vista} setVista={setVista} rango={rango} irA={irA} />
  else if (seccion === 'jornadas') contenido = <Jornadas filtros={filtros} vista={vista} setVista={setVista} rango={rango} />
  else if (seccion === 'empleados') contenido = <Empleados filtros={filtros} />
  else if (seccion === 'cuentas') contenido = <Cuentas filtros={filtros} alCambiar={() => { cargarAhora(); api('/api/panel/filtros').then(setFiltros).catch(() => {}) }} />
  else if (seccion === 'auditoria') contenido = <Auditoria />
  else if (seccion === 'ajustes') contenido = <Ajustes />
  else if (seccion === 'password') contenido = <CambiarPassword alCancelar={() => irA('resumen')} alTerminar={async () => { await refrescar(); irA('resumen') }} />
  else if (seccion === 'permisos') contenido = <Permisos filtros={filtros} alCambiar={cargarAhora} />
  else contenido = <Calendario alCambiar={cargarAhora} />

  return (
    <div className="panel-raiz">
      <header className="panel-barra">
        <button type="button" className="hamburguesa" aria-label="Abrir menú" aria-expanded={menuAbierto} onClick={() => setMenuAbierto(!menuAbierto)}>☰</button>
        <span className="panel-marca">Medi+Más Asistencia</span>
        {pendientes + solPendientes > 0 && <span className="insignia">{pendientes + solPendientes}</span>}
      </header>

      <nav className={`panel-menu${menuAbierto ? ' abierto' : ''}`} aria-label="Menú principal">
        <div className="panel-logo">
          <img src="/logo-medimas-blanco.png" alt="Medi+Más" />
          <span>Asistencia</span>
        </div>
        <ul>
          {MENU.map((m) => (
            <li key={m.id}>
              <button type="button" className={seccion === m.id ? 'activo' : ''} aria-current={seccion === m.id ? 'page' : undefined} onClick={() => irA(m.id)}>
                <span className="icono" aria-hidden="true">{m.icono}</span>
                {m.texto}
                {m.id === 'cuentas' && pendientes > 0 && <span className="insignia">{pendientes}</span>}
                {m.id === 'permisos' && solPendientes > 0 && <span className="insignia">{solPendientes}</span>}
              </button>
            </li>
          ))}
        </ul>
        <div className="panel-usuario">
          <span className="avatar chico claro">{iniciales(usuario.nombre)}</span>
          <div>
            <div className="nombre">{usuario.nombre}</div>
            <button type="button" className="enlace-claro" onClick={() => irA('password')}>Mi contraseña</button>
            {' · '}
            <button type="button" className="enlace-claro" onClick={salir}>Cerrar sesión</button>
          </div>
        </div>
      </nav>
      {menuAbierto && <button type="button" className="panel-velo" aria-label="Cerrar menú" onClick={() => setMenuAbierto(false)} />}

      <main className="panel-contenido">{contenido}</main>
    </div>
  )
}
