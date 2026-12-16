import CambiarPassword from './CambiarPassword'
import { useCallback, useEffect, useState } from 'react'
import { api } from '../api'
import { useAuth } from '../auth'
import AccionesMarcaje from '../componentes/AccionesMarcaje'
import Solicitudes from '../solicitudes/Solicitudes'
import { cola, conPendientes, copiaHoy, sincronizar } from '../cola'
import {
  ESTADOS_JORNADA, SITUACION, TIPOS, duracion, fechaLarga, hora,
} from '../formato'

// Pantalla del empleado: turno, situación, botones para marcar y cronología.
export default function Marcaje() {
  const { usuario, salir, refrescar } = useAuth()
  const [datos, setDatos] = useState(null)
  const [error, setError] = useState('')
  const [pantalla, setPantalla] = useState('inicio')
  const [sinConexion, setSinConexion] = useState(false)
  const [pendientes, setPendientes] = useState(() => cola.leer(usuario.id))
  const [rechazados, setRechazados] = useState(() => cola.rechazados(usuario.id))

  const cargar = useCallback(async () => {
    try {
      const d = await api('/api/marcajes/hoy')
      copiaHoy.guardar(usuario.id, d)
      setDatos(d)
      setSinConexion(false)
      setError('')
    } catch (e) {
      // Sin conexión se muestra lo último recibido, más lo que está por enviarse
      const copia = e.status === 0 ? copiaHoy.leer(usuario.id) : null
      if (copia) {
        setDatos(copia)
        setSinConexion(true)
        setError('')
      } else {
        setError(e.message)
      }
    }
    setPendientes(cola.leer(usuario.id))
    setRechazados(cola.rechazados(usuario.id))
  }, [usuario.id])

  // Envía los marcajes guardados cuando hay conexión: al abrir, al volver la señal y cada rato
  const enviarPendientes = useCallback(async () => {
    if (cola.leer(usuario.id).length === 0) return
    const r = await sincronizar(usuario.id)
    setPendientes(cola.leer(usuario.id))
    setRechazados(cola.rechazados(usuario.id))
    if (r.enviados > 0) await cargar()
  }, [usuario.id, cargar])

  useEffect(() => {
    cargar().then(enviarPendientes)
    const t = setInterval(() => { enviarPendientes().then(cargar) }, 30000)
    window.addEventListener('online', enviarPendientes)
    return () => { clearInterval(t); window.removeEventListener('online', enviarPendientes) }
  }, [cargar, enviarPendientes])

  const vista = conPendientes(datos, pendientes)

  const primerNombre = usuario.nombre.split(' ')[0]
  const entrada = vista?.marcajes.find((m) => m.tipo === 'entrada')
  const salida = [...(vista?.marcajes || [])].reverse().find((m) => m.tipo === 'salida')
  const estadoJ = vista?.jornada && ESTADOS_JORNADA[vista.jornada.estado]

  return (
    <div className="app-movil">
      <header className="barra">
        <img src="/logo-medimas.png" alt="Medi+Más" />
        <span>
          <button className="enlace-boton" onClick={() => setPantalla('password')}>Contraseña</button>
          {' · '}
          <button className="enlace-boton" onClick={salir}>Cerrar sesión</button>
        </span>
      </header>

      {pantalla === 'password' ? (
        <CambiarPassword alCancelar={() => setPantalla('inicio')} alTerminar={async () => { await refrescar(); setPantalla('inicio') }} />
      ) : pantalla === 'solicitudes' ? (
        <Solicitudes alVolver={() => setPantalla('inicio')} />
      ) : (
      <main className="contenido">
        <h1 className="saludo">Hola, {primerNombre}</h1>
        {vista && <p className="suave">{fechaLarga(vista.fecha)}</p>}

        {sinConexion && (
          <p className="aviso-conexion" role="status">Sin conexión. Puedes seguir marcando: se guardará y se enviará solo.</p>
        )}
        {pendientes.length > 0 && (
          <p className="aviso-conexion" role="status">
            {pendientes.length === 1 ? 'Tienes 1 marcaje por enviar.' : `Tienes ${pendientes.length} marcajes por enviar.`} Se enviarán solos cuando haya conexión.
          </p>
        )}
        {rechazados.length > 0 && (
          <div className="error" role="alert">
            {rechazados.map((r, i) => (
              <p key={i} style={{ margin: '0 0 6px' }}>
                No se pudo registrar tu {TIPOS[r.tipo] || r.tipo} de las {hora(r.hora)}: {r.motivo}
              </p>
            ))}
            <button type="button" className="enlace-boton" onClick={() => { cola.descartarRechazados(usuario.id); setRechazados([]) }}>Entendido</button>
          </div>
        )}

        {error && <p className="error" role="alert">{error}</p>}
        {!vista && !error && <p className="suave">Cargando…</p>}

        {vista && (
          <>
            {vista.asueto && (
              <div className="aviso-conexion" role="status">
                Hoy es asueto: {vista.asueto}. No tienes que marcar; si trabajas, marca normal.
              </div>
            )}
            <section className="panel">
              <p className="etiqueta">Tu turno de hoy</p>
              {vista.turno ? (
                <p className="grande">
                  {vista.turno.hora_entrada} – {vista.turno.hora_salida}
                  <span className="suave pequeno"> · tolerancia {vista.turno.tolerancia_min} min</span>
                </p>
              ) : (
                <p className="grande">Horario libre</p>
              )}
              {vista.sede && <p className="suave">{vista.sede.nombre}</p>}
            </section>

            <section className="panel azul">
              <p className="etiqueta claro">{SITUACION[vista.estado_actual]}</p>
              <div className="trio">
                <div>
                  <span className="mini">Entrada</span>
                  <strong>{entrada ? hora(entrada.hora) : '—'}</strong>
                </div>
                <div>
                  <span className="mini">Salida</span>
                  <strong>{salida ? hora(salida.hora) : '—'}</strong>
                </div>
                <div>
                  <span className="mini">Trabajado</span>
                  <strong>{duracion(vista.jornada?.minutos_trabajados)}</strong>
                </div>
              </div>
              {estadoJ && (
                <p className={`insignia ${estadoJ.clase}`}>
                  {estadoJ.texto}
                  {vista.jornada.minutos_retraso > 0 &&
                    (vista.jornada.estado === 'en_curso'
                      ? ` · llegaste ${duracion(vista.jornada.minutos_retraso)} tarde`
                      : ` · ${duracion(vista.jornada.minutos_retraso)} de retraso`)}
                </p>
              )}
            </section>

            <AccionesMarcaje datos={vista} alMarcar={cargar} usuarioId={usuario.id} />

            <section className="panel">
              <p className="etiqueta">Hoy</p>
              {vista.marcajes.length === 0 ? (
                <p className="suave">Todavía no hay marcajes hoy.</p>
              ) : (
                <ol className="cronologia">
                  {vista.marcajes.map((m, i) => (
                    <li key={i}>
                      <span className="hora">{hora(m.hora)}</span>
                      <span>{TIPOS[m.tipo] || m.tipo}{m.pendiente ? ' · por enviar' : ''}</span>
                    </li>
                  ))}
                </ol>
              )}
            </section>

            <button type="button" className="boton secundario" onClick={() => setPantalla('solicitudes')}>
              Permisos y cambios
            </button>
          </>
        )}
      </main>
      )}
    </div>
  )
}
