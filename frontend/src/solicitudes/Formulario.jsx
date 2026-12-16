import { useEffect, useState } from 'react'
import { api } from '../api'
import { MARCAJES, MAX_ADJUNTO, TIPOS_SOL, leerArchivo } from './texto'
import './solicitudes.css'

const VACIO = {
  tipo: 'permiso', usuario_id: '', fecha_desde: '', fecha_hasta: '', por_horas: false,
  hora_desde: '', hora_hasta: '', motivo: '', nota: '', pago: '',
  con_usuario_id: '', fecha_descanso: '',
  modo_corr: 'olvide', marcaje_tipo: 'entrada', marcaje_id: '', hora: '',
}

// Formulario único: lo usa el empleado (queda pendiente) y el administrador (queda aprobada).
// `empleados`: solo para el administrador, lista de { id, nombre } para elegir a quién aplica.
export default function Formulario({ empleados, alTerminar, alCancelar }) {
  const [f, setF] = useState(VACIO)
  const [opciones, setOpciones] = useState({ hoy: '', turnos: [], companeros: [] })
  const [archivo, setArchivo] = useState(null)
  const [marcajes, setMarcajes] = useState([])
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState('')
  const esAdmin = Boolean(empleados)

  useEffect(() => {
    api('/api/solicitudes/opciones').then(setOpciones).catch((e) => setError(e.message))
  }, [])

  // Marcajes del empleado, para elegir el que se marcó mal
  useEffect(() => {
    if (f.tipo !== 'correccion' || f.modo_corr !== 'mal') return
    if (esAdmin && !f.usuario_id) { setMarcajes([]); return }
    const q = esAdmin ? `?usuario_id=${f.usuario_id}` : ''
    api(`/api/solicitudes/marcajes-corregibles${q}`).then(setMarcajes).catch((e) => setError(e.message))
  }, [f.tipo, f.modo_corr, f.usuario_id, esAdmin])

  const cambiar = (campo) => (e) => setF({ ...f, [campo]: e.target.value })

  function elegirArchivo(e) {
    const a = e.target.files?.[0] || null
    setError('')
    if (a && a.size > MAX_ADJUNTO) {
      setError('El archivo supera los 5 MB. Elige uno más liviano.')
      e.target.value = ''
      setArchivo(null)
      return
    }
    setArchivo(a)
  }

  async function enviar(e) {
    e.preventDefault()
    setError('')
    if (esAdmin && !f.usuario_id) return setError('Elige el empleado')
    if (!f.fecha_desde) return setError('Elige la fecha')
    const body = { tipo: f.tipo, fecha_desde: f.fecha_desde }
    if (f.tipo === 'correccion') {
      if (!f.hora) return setError('Indica la hora correcta')
      if (!f.motivo.trim()) return setError('Explica qué pasó con el marcaje')
      body.hora_desde = f.hora
      if (f.modo_corr === 'mal') {
        if (!f.marcaje_id) return setError('Elige el marcaje que está mal')
        body.marcaje_id = Number(f.marcaje_id)
      } else {
        body.marcaje_tipo = f.marcaje_tipo
      }
    }
    if (esAdmin) body.usuario_id = Number(f.usuario_id)
    if (f.motivo.trim()) body.motivo = f.motivo.trim()
    if (f.nota.trim() && f.tipo !== 'cambio_turno') body.nota = f.nota.trim()
    if (f.pago.trim()) body.pago = f.pago.trim()

    if (f.tipo === 'vacaciones') {
      if (!f.fecha_hasta) return setError('Elige la fecha final de tus vacaciones')
      body.fecha_hasta = f.fecha_hasta
    } else if (f.tipo === 'permiso') {
      if (f.fecha_hasta && !f.por_horas) body.fecha_hasta = f.fecha_hasta
      if (f.por_horas) {
        if (!f.hora_desde || !f.hora_hasta) return setError('Indica de qué hora a qué hora')
        body.hora_desde = f.hora_desde
        body.hora_hasta = f.hora_hasta
      }
    } else if (f.tipo === 'cambio_turno') {
      if (!f.con_usuario_id) return setError('Elige al compañero')
      body.con_usuario_id = Number(f.con_usuario_id)
    } else if (f.tipo === 'cambio_dia') {
      if (!f.fecha_descanso) return setError('Elige el día de descanso')
      body.fecha_descanso = f.fecha_descanso
    }

    setEnviando(true)
    try {
      if (archivo && (f.tipo === 'permiso' || f.tipo === 'vacaciones')) {
        body.adjunto = { nombre: archivo.name, datos_base64: await leerArchivo(archivo) }
      }
      await api('/api/solicitudes', { method: 'POST', body })
      await alTerminar()
    } catch (err) {
      setError(err.message)
      setEnviando(false)
    }
  }

  const intercambio = f.tipo === 'cambio_turno'
  const companeros = opciones.companeros.filter((c) => String(c.id) !== String(f.usuario_id))

  return (
    <form className="sol-form" onSubmit={enviar}>
      <h2>{esAdmin ? 'Registrar solicitud' : 'Nueva solicitud'}</h2>
      {esAdmin && <p className="sol-ayuda">Al registrarla tú, queda aprobada de inmediato.</p>}

      {esAdmin && (
        <>
          <label htmlFor="sol-emp">Empleado</label>
          <select id="sol-emp" value={f.usuario_id} onChange={cambiar('usuario_id')}>
            <option value="">Elige…</option>
            {empleados.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}
          </select>
        </>
      )}

      <label htmlFor="sol-tipo">¿Qué necesitas?</label>
      <select id="sol-tipo" value={f.tipo} onChange={cambiar('tipo')}>
        {Object.entries(TIPOS_SOL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select>

      {f.tipo === 'permiso' && (
        <p className="sol-ayuda">Para ausentarte uno o más días, o unas horas. Puedes adjuntar tu comprobante.</p>
      )}
      {f.tipo === 'correccion' && (
        <p className="sol-ayuda">Para un marcaje que olvidaste o que quedó mal. El original no se borra: se agrega el correcto y queda constancia.</p>
      )}
      {f.tipo === 'vacaciones' && (
        <p className="sol-ayuda">Días de vacaciones. Se cuentan solo tus días laborables y verás la fecha en que vuelves a labores.</p>
      )}
      {f.tipo === 'comision' && (
        <p className="sol-ayuda">Trabajo de campo (por ejemplo, instrumentar en un hospital). Cubre desde el inicio de tu turno hasta que marques entrada en la sede.</p>
      )}
      {f.tipo === 'cambio_turno' && (
        <p className="sol-ayuda">Intercambias tu turno con el de un compañero por un día (lo acuerdan entre ustedes en persona).</p>
      )}
      {f.tipo === 'cambio_dia' && (
        <p className="sol-ayuda">Trabajas un día de asueto y descansas otro a cambio.</p>
      )}

      <div className={(f.tipo === 'permiso' && !f.por_horas) || f.tipo === 'vacaciones' ? 'sol-fila' : ''}>
        <div>
          <label htmlFor="sol-desde">
            {f.tipo === 'cambio_dia' ? 'Día de asueto que trabajas' : f.tipo === 'correccion' ? 'Día del marcaje' : (f.tipo === 'permiso' && !f.por_horas) || f.tipo === 'vacaciones' ? 'Desde' : 'Fecha'}
          </label>
          <input id="sol-desde" type="date" max={f.tipo === 'correccion' ? opciones.hoy || undefined : undefined} value={f.fecha_desde} onChange={cambiar('fecha_desde')} />
        </div>
        {((f.tipo === 'permiso' && !f.por_horas) || f.tipo === 'vacaciones') && (
          <div>
            <label htmlFor="sol-hasta">{f.tipo === 'vacaciones' ? 'Hasta' : 'Hasta (opcional)'}</label>
            <input id="sol-hasta" type="date" min={f.fecha_desde} value={f.fecha_hasta} onChange={cambiar('fecha_hasta')} />
          </div>
        )}
      </div>

      {f.tipo === 'correccion' && (
        <>
          <label className="sol-opcion">
            <input type="radio" name="modo-corr" checked={f.modo_corr === 'olvide'} onChange={() => setF({ ...f, modo_corr: 'olvide' })} />
            Olvidé marcar
          </label>
          <label className="sol-opcion">
            <input type="radio" name="modo-corr" checked={f.modo_corr === 'mal'} onChange={() => setF({ ...f, modo_corr: 'mal' })} />
            Marqué a una hora equivocada
          </label>
          {f.modo_corr === 'olvide' ? (
            <>
              <label htmlFor="sol-mtipo">¿Qué marcaje olvidaste?</label>
              <select id="sol-mtipo" value={f.marcaje_tipo} onChange={cambiar('marcaje_tipo')}>
                {Object.entries(MARCAJES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </>
          ) : (
            <>
              <label htmlFor="sol-mid">Marcaje que está mal</label>
              <select id="sol-mid" value={f.marcaje_id} onChange={cambiar('marcaje_id')}>
                <option value="">Elige…</option>
                {marcajes
                  .filter((m) => !f.fecha_desde || new Date(new Date(m.hora_efectiva).getTime() - 6 * 3600 * 1000).toISOString().slice(0, 10) === f.fecha_desde)
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {MARCAJES[m.tipo]} · {new Date(m.hora_efectiva).toLocaleTimeString('es-GT', { timeZone: 'America/Guatemala', hour: '2-digit', minute: '2-digit', hour12: false })}
                    </option>
                  ))}
              </select>
              {f.fecha_desde && marcajes.length > 0 && <p className="sol-ayuda">Se muestran los marcajes de ese día.</p>}
            </>
          )}
          <label htmlFor="sol-hora">Hora correcta</label>
          <input id="sol-hora" type="time" value={f.hora} onChange={cambiar('hora')} />
        </>
      )}

      {f.tipo === 'cambio_dia' && (
        <>
          <label htmlFor="sol-desc">Día de descanso a cambio</label>
          <input id="sol-desc" type="date" value={f.fecha_descanso} onChange={cambiar('fecha_descanso')} />
        </>
      )}

      {f.tipo === 'permiso' && (
        <>
          <label className="sol-opcion">
            <input type="checkbox" checked={f.por_horas} onChange={(e) => setF({ ...f, por_horas: e.target.checked })} />
            Solo unas horas de ese día
          </label>
          {f.por_horas && (
            <div className="sol-fila">
              <div>
                <label htmlFor="sol-hd">De</label>
                <input id="sol-hd" type="time" value={f.hora_desde} onChange={cambiar('hora_desde')} />
              </div>
              <div>
                <label htmlFor="sol-hh">A</label>
                <input id="sol-hh" type="time" value={f.hora_hasta} onChange={cambiar('hora_hasta')} />
              </div>
            </div>
          )}
        </>
      )}

      {f.tipo === 'cambio_turno' && (
        <>
          <label htmlFor="sol-comp">Compañero con quien intercambias</label>
          <select id="sol-comp" value={f.con_usuario_id} onChange={cambiar('con_usuario_id')}>
            <option value="">Elige al compañero…</option>
            {companeros.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
          </select>
        </>
      )}

      {(f.tipo === 'permiso' || f.tipo === 'comision' || f.tipo === 'cambio_turno' || f.tipo === 'cambio_dia' || f.tipo === 'vacaciones' || f.tipo === 'correccion') && (
        <>
          <label htmlFor="sol-motivo">
            {f.tipo === 'comision' ? '¿A dónde vas y para qué?' : f.tipo === 'permiso' ? 'Motivo' : f.tipo === 'correccion' ? 'Explica qué pasó' : 'Motivo o detalles (opcional)'}
          </label>
          <textarea id="sol-motivo" maxLength={500} value={f.motivo} onChange={cambiar('motivo')} />
        </>
      )}

      {(f.tipo === 'comision' || f.tipo === 'cambio_turno') && (
        <>
          {!intercambio && (
            <>
              <label htmlFor="sol-nota">¿Quién te cubre? (opcional)</label>
              <input id="sol-nota" type="text" maxLength={300} value={f.nota} onChange={cambiar('nota')} />
            </>
          )}
          <label htmlFor="sol-pago">¿Cuándo o cómo se pagará el cambio? (opcional)</label>
          <input id="sol-pago" type="text" maxLength={300} value={f.pago} onChange={cambiar('pago')} />
        </>
      )}

      {(f.tipo === 'permiso' || f.tipo === 'vacaciones') && (
        <>
          <label htmlFor="sol-arch">Comprobante (opcional)</label>
          <input id="sol-arch" type="file" accept="image/jpeg,image/png,application/pdf" onChange={elegirArchivo} />
          <p className="sol-ayuda">JPG, PNG o PDF, hasta 5 MB.</p>
        </>
      )}

      {error && <p className="error" role="alert">{error}</p>}
      <div className="sol-acciones">
        <button type="submit" className="sol-btn" disabled={enviando}>
          {enviando ? 'Enviando…' : esAdmin ? 'Registrar' : 'Enviar solicitud'}
        </button>
        <button type="button" className="sol-btn linea" disabled={enviando} onClick={alCancelar}>Cancelar</button>
      </div>
    </form>
  )
}
