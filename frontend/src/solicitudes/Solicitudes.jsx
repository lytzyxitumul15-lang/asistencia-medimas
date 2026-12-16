import { useCallback, useEffect, useState } from 'react'
import { api, abrirArchivo, descargar } from '../api'
import Formulario from './Formulario'
import { ESTADOS_SOL, TIPOS_SOL, cuando } from './texto'
import './solicitudes.css'

function Item({ s, alCambiar }) {
  const [trabajando, setTrabajando] = useState(false)
  const [error, setError] = useState('')
  const est = ESTADOS_SOL[s.estado]

  async function cancelar() {
    setTrabajando(true)
    setError('')
    try {
      await api(`/api/solicitudes/${s.id}/cancelar`, { method: 'PATCH' })
      await alCambiar()
    } catch (e) {
      setError(e.message)
      setTrabajando(false)
    }
  }

  return (
    <div className="sol-item">
      <div className="cabecera">
        <span className="tipo">
          {s.como_companero ? 'Intercambio de turno' : TIPOS_SOL[s.tipo]}
          {s.retroactiva && <span className="sol-marca">Fecha pasada</span>}
        </span>
        <span className={`sol-estado ${est.clase}`}>{est.texto}</span>
      </div>
      <p>{cuando(s)}</p>
      {s.motivo && <p className="suave">{s.motivo}</p>}
      {s.nota && <p className="suave">Cubre: {s.nota}</p>}
      {s.pago && <p className="suave">Pago: {s.pago}</p>}
      {s.adjunto && (
        <button type="button" className="sol-adjunto"
          onClick={() => abrirArchivo(`/api/solicitudes/${s.id}/adjunto`).catch((e) => setError(e.message))}>
          Ver comprobante
        </button>
      )}
      {s.nota_resolucion && <p className="suave">Respuesta: {s.nota_resolucion}</p>}
      {s.estado === 'pendiente' && !s.como_companero && (
        <div className="sol-acciones">
          <button type="button" className="sol-btn linea" disabled={trabajando} onClick={cancelar}>
            {trabajando ? 'Cancelando…' : 'Cancelar solicitud'}
          </button>
        </div>
      )}
      {s.estado === 'aprobada' && !s.como_companero && (
        <div className="sol-acciones">
          <button type="button" className="sol-btn linea"
            onClick={() => descargar(`/api/solicitudes/${s.id}/constancia`, `constancia-${s.id}.pdf`).catch((e) => setError(e.message))}>
            Descargar constancia (PDF)
          </button>
        </div>
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  )
}

// Pantalla del empleado: pedir permisos y cambios, y ver cómo van
export default function Solicitudes({ alVolver }) {
  const [lista, setLista] = useState(null)
  const [nuevo, setNuevo] = useState(false)
  const [error, setError] = useState('')

  const cargar = useCallback(async () => {
    try {
      setLista(await api('/api/solicitudes/mias'))
      setError('')
    } catch (e) {
      setError(e.message)
    }
  }, [])

  useEffect(() => { cargar() }, [cargar])

  return (
    <main className="contenido sol">
      <button type="button" className="sol-volver" onClick={alVolver}>← Volver</button>
      <h1 style={{ textAlign: 'left', margin: 0 }}>Permisos y cambios</h1>

      {!nuevo && (
        <button type="button" className="sol-btn" onClick={() => setNuevo(true)}>Nueva solicitud</button>
      )}
      {nuevo && (
        <Formulario
          alCancelar={() => setNuevo(false)}
          alTerminar={async () => { setNuevo(false); await cargar() }}
        />
      )}

      {error && <p className="error" role="alert">{error}</p>}
      {!lista && !error && <p className="suave">Cargando…</p>}
      {lista && lista.length === 0 && <p className="suave">Aún no tienes solicitudes.</p>}
      {lista && lista.map((s) => <Item key={s.id} s={s} alCambiar={cargar} />)}
    </main>
  )
}
