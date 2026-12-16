import { useCallback, useEffect, useState } from 'react'
import { api, abrirArchivo, descargar } from '../api'
import Formulario from '../solicitudes/Formulario'
import { ESTADOS_SOL, TIPOS_SOL, cuando } from '../solicitudes/texto'
import '../solicitudes/solicitudes.css'

const MOTIVOS_ALERTA = {
  reloj_desajustado: 'Reloj del teléfono desajustado',
  tardio: 'Enviado muchas horas después',
}
const TIPOS_MARCAJE = { entrada: 'Entrada', salida: 'Salida', salida_temporal: 'Salida temporal', regreso: 'Regreso' }
const horaGT = (d) => new Date(d).toLocaleString('es-GT', { timeZone: 'America/Guatemala', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false })

// Marcajes hechos sin conexión que tienen algo raro. Los normales no aparecen: ya cuentan solos.
function PorRevisar({ alCambiar }) {
  const [lista, setLista] = useState(null)
  const [error, setError] = useState('')
  const cargar = useCallback(() => {
    api('/api/panel/alertas-marcaje').then(setLista).catch((e) => setError(e.message))
  }, [])
  useEffect(() => { cargar() }, [cargar])

  async function revisar(id) {
    try {
      await api(`/api/panel/alertas-marcaje/${id}/revisar`, { method: 'POST' })
      cargar()
      alCambiar()
    } catch (e) {
      setError(e.message)
    }
  }

  return (
    <>
      <p className="sol-ayuda">
        Estos marcajes hechos sin conexión ya cuentan, pero tienen algo raro. Si todo está bien, márcalos como revisados.
        Si algo está mal, el empleado puede pedir una corrección.
      </p>
      {error && <p className="error" role="alert">{error}</p>}
      {!lista && !error && <p className="suave">Cargando…</p>}
      {lista && lista.length === 0 && <p className="suave">No hay marcajes por revisar.</p>}
      {lista && lista.map((a) => (
        <div className="sol-item" key={a.id}>
          <div className="cabecera">
            <span className="tipo">{a.empleado} · {TIPOS_MARCAJE[a.marcaje.tipo] || a.marcaje.tipo}</span>
            <span className="sol-estado aviso">{MOTIVOS_ALERTA[a.motivo] || a.motivo}</span>
          </div>
          <p>Hora registrada: {horaGT(a.marcaje.hora)} · recibido: {horaGT(a.marcaje.recibido)}</p>
          {a.detalle && <p className="suave">{a.detalle}</p>}
          <div className="sol-acciones">
            <button type="button" className="sol-btn" onClick={() => revisar(a.id)}>Está bien</button>
          </div>
        </div>
      ))}
    </>
  )
}

const PESTANAS = [
  ['pendiente', 'Pendientes'],
  ['aprobada', 'Aprobadas'],
  ['', 'Todas'],
  ['revisar', 'Marcajes por revisar'],
]

function Fila({ s, alCambiar }) {
  const [nota, setNota] = useState('')
  const [modo, setModo] = useState(null) // 'rechazar' | 'revocar'
  const [trabajando, setTrabajando] = useState(false)
  const [error, setError] = useState('')
  const est = ESTADOS_SOL[s.estado]

  async function enviar(ruta, body) {
    setTrabajando(true)
    setError('')
    try {
      await api(`/api/solicitudes/${s.id}/${ruta}`, { method: 'POST', body })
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
          {s.empleado} · {TIPOS_SOL[s.tipo]}
          {s.retroactiva && <span className="sol-marca">Fecha pasada</span>}
          {s.creada_por_admin && <span className="sol-marca">Registrada por ti</span>}
        </span>
        <span className={`sol-estado ${est.clase}`}>{est.texto}</span>
      </div>
      <p>{cuando(s)}</p>
      {s.motivo && <p className="suave">{s.motivo}</p>}
      {s.nota && <p className="suave">Cubre: {s.nota}</p>}
      {s.pago && <p className="suave">Pago: {s.pago}</p>}
      {s.tipo === 'comision' && (
        <p className="suave">{`Cubre ${s.empleado.split(' ')[0]} hasta que marque entrada en la sede.`}</p>
      )}
      {s.adjunto && (
        <button type="button" className="sol-adjunto"
          onClick={() => abrirArchivo(`/api/solicitudes/${s.id}/adjunto`).catch((e) => setError(e.message))}>
          Ver comprobante ({s.adjunto.nombre})
        </button>
      )}
      {s.resuelta_por && s.estado !== 'pendiente' && (
        <p className="suave">
          {est.texto} por {s.resuelta_por}{s.nota_resolucion ? ` · ${s.nota_resolucion}` : ''}
        </p>
      )}

      {s.estado === 'pendiente' && modo === null && (
        <div className="sol-acciones">
          <button type="button" className="sol-btn" disabled={trabajando} onClick={() => enviar('resolver', { decision: 'aprobar' })}>
            {trabajando ? 'Aprobando…' : 'Aprobar'}
          </button>
          <button type="button" className="sol-btn linea" disabled={trabajando} onClick={() => setModo('rechazar')}>Rechazar</button>
        </div>
      )}
      {s.estado === 'aprobada' && s.tipo !== 'correccion' && modo === null && (
        <div className="sol-acciones">
          <button type="button" className="sol-btn linea" onClick={() => setModo('revocar')}>Revocar</button>
        </div>
      )}
      {modo && (
        <div className="sol-form" style={{ border: 0, padding: 0 }}>
          <label htmlFor={`n-${s.id}`}>{modo === 'rechazar' ? 'Motivo del rechazo (opcional)' : 'Motivo de la revocación (opcional)'}</label>
          <input id={`n-${s.id}`} type="text" maxLength={300} value={nota} onChange={(e) => setNota(e.target.value)} />
          {modo === 'revocar' && (
            <p className="sol-ayuda">Los días afectados se vuelven a calcular sin esta solicitud.</p>
          )}
          <div className="sol-acciones">
            <button type="button" className="sol-btn peligro" disabled={trabajando}
              onClick={() => (modo === 'rechazar'
                ? enviar('resolver', { decision: 'rechazar', nota: nota || undefined })
                : enviar('revocar', { nota: nota || undefined }))}>
              {trabajando ? 'Guardando…' : modo === 'rechazar' ? 'Sí, rechazar' : 'Sí, revocar'}
            </button>
            <button type="button" className="sol-btn linea" disabled={trabajando} onClick={() => setModo(null)}>Volver</button>
          </div>
        </div>
      )}
      {s.estado === 'aprobada' && modo === null && (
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

export default function Permisos({ filtros, alCambiar }) {
  const [estado, setEstado] = useState('pendiente')
  const [lista, setLista] = useState(null)
  const [registrar, setRegistrar] = useState(false)
  const [error, setError] = useState('')

  const cargar = useCallback(async () => {
    if (estado === 'revisar') return
    try {
      const q = estado ? `?estado=${estado}` : ''
      setLista(await api(`/api/solicitudes${q}`))
      setError('')
    } catch (e) {
      setError(e.message)
    }
  }, [estado])

  useEffect(() => { setLista(null); cargar() }, [cargar])

  const refrescar = async () => { await cargar(); alCambiar() }

  return (
    <div className="sol">
      <div className="encabezado">
        <div>
          <h1 style={{ textAlign: 'left', margin: 0 }}>Permisos y cambios</h1>
          <p className="suave">Permisos, comisiones de trabajo, cambios de turno y de día por asueto.</p>
        </div>
        {!registrar && (
          <button type="button" className="sol-btn" onClick={() => setRegistrar(true)}>Registrar solicitud</button>
        )}
      </div>

      {registrar && (
        <Formulario
          empleados={filtros.empleados}
          alCancelar={() => setRegistrar(false)}
          alTerminar={async () => { setRegistrar(false); await refrescar() }}
        />
      )}

      <div className="sol-pestanas" role="tablist">
        {PESTANAS.map(([valor, texto]) => (
          <button key={texto} type="button" role="tab" aria-selected={estado === valor}
            className={estado === valor ? 'activa' : ''} onClick={() => setEstado(valor)}>
            {texto}
          </button>
        ))}
      </div>

      {estado === 'revisar' && <PorRevisar alCambiar={alCambiar} />}
      {estado !== 'revisar' && error && <p className="error" role="alert">{error}</p>}
      {estado !== 'revisar' && !lista && !error && <p className="suave">Cargando…</p>}
      {estado !== 'revisar' && lista && lista.length === 0 && (
        <p className="suave">{estado === 'pendiente' ? 'No hay solicitudes esperando tu aprobación.' : 'No hay solicitudes.'}</p>
      )}
      {estado !== 'revisar' && lista && lista.map((s) => <Fila key={s.id} s={s} alCambiar={refrescar} />)}
    </div>
  )
}
