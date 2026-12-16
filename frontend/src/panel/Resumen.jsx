import { useEffect, useState } from 'react'
import { api } from '../api'
import { fechaLarga, iniciales, saludo } from '../formato'
import Filtros from './Filtros'
import Exportar from './Exportar'
import { TEXTO_PERIODO } from './periodos'

const colorBarra = (p) => (p >= 85 ? '#2E9E6B' : p >= 65 ? '#E0A030' : '#D0453F')

function TarjetaAhora({ e }) {
  const mapa = {
    en_sede: () => ({ c: 'verde', t: `En la sede desde ${e.desde}` }),
    fuera: () => ({ c: 'ambar', t: `Fuera: ${String(e.motivo || 'otro').toLowerCase()} · ${e.minutos} min` }),
    sin_marcar: () => ({ c: 'rojo', t: `Sin marcar · turno ${e.turno}` }),
    salio: () => ({ c: 'gris', t: `Salió a las ${e.hora}` }),
    justificado: () => ({
      c: 'gris',
      t: { permiso: 'Con permiso hoy', vacaciones: 'De vacaciones', comision: 'En comisión de trabajo', cambio_dia: 'Día de descanso', asueto: e.nombre ? `Asueto: ${e.nombre}` : 'Asueto' }[e.tipo] || 'Justificado',
    }),
    por_llegar: () => ({ c: 'gris', t: `Entra a las ${e.turno}` }),
  }
  const estilos = (mapa[e.estado] || (() => ({ c: 'gris', t: '' })))()
  return (
    <div className="persona">
      <span className={`avatar ${estilos.c}`}>{iniciales(e.nombre)}</span>
      <div>
        <div className="nombre">{e.nombre}</div>
        <div className={`estado ${estilos.c}`}>{estilos.t}</div>
      </div>
    </div>
  )
}

export default function Resumen({ usuario, ahora, filtros, vista, setVista, rango, irA }) {
  const [resumen, setResumen] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let vigente = true
    const q = new URLSearchParams({ desde: rango.desde, hasta: rango.hasta })
    if (vista.sede_id) q.set('sede_id', vista.sede_id)
    if (vista.usuario_id) q.set('usuario_id', vista.usuario_id)
    api(`/api/panel/resumen?${q}`)
      .then((r) => { if (vigente) { setResumen(r); setError('') } })
      .catch((e) => { if (vigente) setError(e.message) })
    return () => { vigente = false }
  }, [rango.desde, rango.hasta, vista.sede_id, vista.usuario_id])

  const c = ahora?.conteos
  const conPuntualidad = resumen?.empleados.filter((e) => e.porcentaje !== null) || []

  return (
    <>
      <div className="encabezado">
        <div>
          <h1>{saludo(ahora?.hora || '12:00')}, {usuario.nombre.split(' ')[0]}</h1>
          {ahora && <p className="suave">{fechaLarga(ahora.fecha)} · {ahora.hora}</p>}
        </div>
        {c && (
          <div className="chips">
            <span className="chip verde">{c.en_sede} en la sede</span>
            <span className="chip ambar">{c.fuera} fuera temporalmente</span>
            <span className="chip rojo">{c.sin_marcar} sin marcar</span>
          </div>
        )}
      </div>

      <Filtros vista={vista} setVista={setVista} filtros={filtros} />

      <section aria-label="Ahora mismo">
        <h2>Ahora mismo</h2>
        {!ahora ? <p className="suave">Cargando…</p> : ahora.empleados.length === 0 ? (
          <p className="suave">Hoy no hay empleados con turno ni marcajes.</p>
        ) : (
          <div className="rejilla-personas">
            {ahora.empleados.map((e) => <TarjetaAhora key={e.usuario_id} e={e} />)}
          </div>
        )}
      </section>

      <section className="dos-columnas">
        <div className="tarjeta-panel ancha">
          <div className="titulo-fila">
            <h2>Puntualidad por empleado</h2>
            <span className="suave pequeno-texto">{TEXTO_PERIODO[vista.periodo]}</span>
          </div>
          {error && <p className="error" role="alert">{error}</p>}
          {!resumen && !error && <p className="suave">Cargando…</p>}
          {resumen && conPuntualidad.length === 0 && (
            <p className="suave">Todavía no hay jornadas evaluadas en este periodo.</p>
          )}
          <div className="barras">
            {conPuntualidad.map((e) => (
              <div className="barra-fila" key={e.usuario_id}>
                <span className="barra-nombre">{e.nombre}</span>
                <div className="barra-pista">
                  <div className="barra-relleno" style={{ width: `${e.porcentaje}%`, background: colorBarra(e.porcentaje) }} />
                </div>
                <span className="barra-valor">{e.porcentaje}%</span>
              </div>
            ))}
          </div>
        </div>

        <div className="tarjeta-panel">
          <h2>Alertas</h2>
          {!ahora ? <p className="suave">Cargando…</p> : ahora.alertas.length === 0 ? (
            <p className="suave">Todo en orden por ahora.</p>
          ) : (
            <ul className="alertas">
              {ahora.alertas.map((a, i) => (
                <li key={i}>
                  <span className={`punto ${a.nivel}`} />
                  <span>
                    {a.texto}
                    {a.accion && (
                      <> <button type="button" className="enlace-boton" onClick={() => irA(a.accion)}>Revisar</button></>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <section className="dos-columnas">
        <Exportar vista={vista} rango={rango} hoy={filtros.fecha} filtros={filtros} />
        <div className="tarjeta-panel integro">
          <span className="icono-ok" aria-hidden="true">✓</span>
          <div>
            <h2>Registro íntegro</h2>
            <p className="suave pequeno-texto">
              Los marcajes no se pueden editar ni borrar.{' '}
              <button type="button" className="enlace-boton" onClick={() => irA('auditoria')}>Verificar ahora</button>
            </p>
          </div>
        </div>
      </section>
    </>
  )
}
