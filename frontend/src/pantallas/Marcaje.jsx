import { useCallback, useEffect, useState } from 'react'
import { api } from '../api'
import { useAuth } from '../auth'
import AccionesMarcaje from '../componentes/AccionesMarcaje'
import Solicitudes from '../solicitudes/Solicitudes'
import {
  ESTADOS_JORNADA, SITUACION, TIPOS, duracion, fechaLarga, hora,
} from '../formato'

// Pantalla del empleado: turno, situación, botones para marcar y cronología.
export default function Marcaje() {
  const { usuario, salir } = useAuth()
  const [datos, setDatos] = useState(null)
  const [error, setError] = useState('')
  const [pantalla, setPantalla] = useState('inicio')

  const cargar = useCallback(async () => {
    try {
      setDatos(await api('/api/marcajes/hoy'))
      setError('')
    } catch (e) {
      setError(e.message)
    }
  }, [])

  useEffect(() => {
    cargar()
    const t = setInterval(cargar, 60000)
    return () => clearInterval(t)
  }, [cargar])

  const primerNombre = usuario.nombre.split(' ')[0]
  const entrada = datos?.marcajes.find((m) => m.tipo === 'entrada')
  const salida = [...(datos?.marcajes || [])].reverse().find((m) => m.tipo === 'salida')
  const estadoJ = datos?.jornada && ESTADOS_JORNADA[datos.jornada.estado]

  return (
    <div className="app-movil">
      <header className="barra">
        <img src="/logo-medimas.png" alt="Medi+Más" />
        <button className="enlace-boton" onClick={salir}>Cerrar sesión</button>
      </header>

      {pantalla === 'solicitudes' ? (
        <Solicitudes alVolver={() => setPantalla('inicio')} />
      ) : (
      <main className="contenido">
        <h1 className="saludo">Hola, {primerNombre}</h1>
        {datos && <p className="suave">{fechaLarga(datos.fecha)}</p>}

        {error && <p className="error" role="alert">{error}</p>}
        {!datos && !error && <p className="suave">Cargando…</p>}

        {datos && (
          <>
            <section className="panel">
              <p className="etiqueta">Tu turno de hoy</p>
              {datos.turno ? (
                <p className="grande">
                  {datos.turno.hora_entrada} – {datos.turno.hora_salida}
                  <span className="suave pequeno"> · tolerancia {datos.turno.tolerancia_min} min</span>
                </p>
              ) : (
                <p className="grande">Horario libre</p>
              )}
              {datos.sede && <p className="suave">{datos.sede.nombre}</p>}
            </section>

            <section className="panel azul">
              <p className="etiqueta claro">{SITUACION[datos.estado_actual]}</p>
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
                  <strong>{duracion(datos.jornada?.minutos_trabajados)}</strong>
                </div>
              </div>
              {estadoJ && (
                <p className={`insignia ${estadoJ.clase}`}>
                  {estadoJ.texto}
                  {datos.jornada.minutos_retraso > 0 &&
                    (datos.jornada.estado === 'en_curso'
                      ? ` · llegaste ${duracion(datos.jornada.minutos_retraso)} tarde`
                      : ` · ${duracion(datos.jornada.minutos_retraso)} de retraso`)}
                </p>
              )}
            </section>

            <AccionesMarcaje datos={datos} alMarcar={cargar} />

            <section className="panel">
              <p className="etiqueta">Hoy</p>
              {datos.marcajes.length === 0 ? (
                <p className="suave">Todavía no hay marcajes hoy.</p>
              ) : (
                <ol className="cronologia">
                  {datos.marcajes.map((m, i) => (
                    <li key={i}>
                      <span className="hora">{hora(m.hora)}</span>
                      <span>{TIPOS[m.tipo] || m.tipo}</span>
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
