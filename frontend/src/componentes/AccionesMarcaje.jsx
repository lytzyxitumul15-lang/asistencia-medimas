import { useRef, useState } from 'react'
import { api } from '../api'
import { hora } from '../formato'
import { idDispositivo } from '../dispositivo'
import { leerUbicacion } from '../ubicacion'
import { cola } from '../cola'

const REGISTRADO = {
  entrada: 'Entrada registrada',
  salida_temporal: 'Salida temporal registrada',
  regreso: 'Regreso registrado',
  salida: 'Salida registrada',
}

export default function AccionesMarcaje({ datos, alMarcar, usuarioId }) {
  const [hoja, setHoja] = useState(null) // null | 'motivos' | 'salida'
  const [motivo, setMotivo] = useState(null)
  const [detalle, setDetalle] = useState('')
  const [trabajando, setTrabajando] = useState(false)
  const [aviso, setAviso] = useState(null) // { ok: boolean, texto: string }
  // Si falla la red, el reintento usa el mismo identificador y no duplica el marcaje
  const intento = useRef({ clave: '', uuid: '' })

  const puede = datos.puede_marcar
  if (puede.length === 0) {
    return <p className="suave centro">Tu jornada de hoy ya está cerrada.</p>
  }

  async function marcar(tipo, extra = {}) {
    setAviso(null)
    setTrabajando(true)
    try {
      const ubic = await leerUbicacion(datos.sede)
      const clave = JSON.stringify([tipo, extra])
      if (intento.current.clave !== clave) {
        intento.current = { clave, uuid: crypto.randomUUID() }
      }
      // La hora se toma ya: si no hay señal, el marcaje se guarda con esta hora y se envía después
      const horaDispositivo = new Date().toISOString()
      const guardarSinConexion = () => {
        cola.agregar(usuarioId, {
          tipo, ...ubic, ...extra,
          device_id: idDispositivo(),
          client_uuid: intento.current.uuid,
          hora_dispositivo: horaDispositivo,
        })
        intento.current = { clave: '', uuid: '' }
        setHoja(null)
        setMotivo(null)
        setDetalle('')
        setAviso({
          ok: true,
          texto: `Sin conexión: tu marcaje de las ${hora(horaDispositivo)} quedó guardado en tu teléfono y se enviará solo cuando vuelva la señal.`,
        })
      }

      // Con marcajes pendientes de enviar, el nuevo va detrás para conservar el orden
      if (cola.leer(usuarioId).length > 0 || navigator.onLine === false) {
        guardarSinConexion()
        await alMarcar()
        return
      }
      let r
      try {
        r = await api('/api/marcajes', {
          method: 'POST',
          body: {
            tipo,
            ...ubic,
            device_id: idDispositivo(),
            client_uuid: intento.current.uuid,
            ...extra,
          },
        })
      } catch (e) {
        if (e.status === 0) {
          guardarSinConexion()
          await alMarcar()
          return
        }
        throw e
      }
      intento.current = { clave: '', uuid: '' }
      setHoja(null)
      setMotivo(null)
      setDetalle('')
      setAviso({ ok: true, texto: `${REGISTRADO[tipo]} a las ${hora(r.marcaje.hora)}` })
      await alMarcar()
    } catch (e) {
      if (e.status && e.status !== 0) intento.current = { clave: '', uuid: '' }
      setHoja(null)
      setAviso({ ok: false, texto: e.message })
    } finally {
      setTrabajando(false)
    }
  }

  const detalleFalta = motivo?.requiere_detalle && !detalle.trim()

  return (
    <section className="acciones">
      {aviso && (
        <p className={aviso.ok ? 'exito' : 'error'} role={aviso.ok ? 'status' : 'alert'}>
          {aviso.texto}
        </p>
      )}

      {puede.includes('entrada') && (
        <button className="boton" disabled={trabajando} onClick={() => marcar('entrada')}>
          {trabajando ? 'Leyendo ubicación…' : 'Marcar entrada'}
        </button>
      )}
      {puede.includes('regreso') && (
        <button className="boton" disabled={trabajando} onClick={() => marcar('regreso')}>
          {trabajando ? 'Leyendo ubicación…' : 'Marcar regreso'}
        </button>
      )}
      {puede.includes('salida_temporal') && (
        <button className="boton secundario" disabled={trabajando} onClick={() => setHoja('motivos')}>
          Salida temporal
        </button>
      )}
      {puede.includes('salida') && (
        <button className="boton" disabled={trabajando} onClick={() => setHoja('salida')}>
          Marcar salida
        </button>
      )}

      {hoja && (
        <div className="fondo" onClick={() => !trabajando && setHoja(null)}>
          <div className="hoja" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            {hoja === 'motivos' && (
              <>
                <h2>¿A dónde sales?</h2>
                <div className="opciones">
                  {datos.motivos.map((m) => (
                    <button
                      key={m.id}
                      className={`opcion ${motivo?.id === m.id ? 'activa' : ''}`}
                      onClick={() => setMotivo(m)}
                    >
                      {m.nombre}
                    </button>
                  ))}
                </div>
                {motivo?.requiere_detalle && (
                  <input
                    placeholder="Escribe el motivo"
                    maxLength={300}
                    value={detalle}
                    onChange={(e) => setDetalle(e.target.value)}
                  />
                )}
                <button
                  className="boton"
                  disabled={!motivo || detalleFalta || trabajando}
                  onClick={() =>
                    marcar('salida_temporal', {
                      motivo_id: motivo.id,
                      ...(motivo.requiere_detalle ? { motivo_texto: detalle.trim() } : {}),
                    })
                  }
                >
                  {trabajando ? 'Leyendo ubicación…' : 'Marcar salida temporal'}
                </button>
              </>
            )}
            {hoja === 'salida' && (
              <>
                <h2>¿Marcar tu salida?</h2>
                <p className="suave">
                  Tu jornada de hoy se cerrará. Si te equivocas, tendrás que solicitar una corrección.
                </p>
                <button className="boton" disabled={trabajando} onClick={() => marcar('salida')}>
                  {trabajando ? 'Leyendo ubicación…' : 'Sí, marcar salida'}
                </button>
              </>
            )}
            <button className="boton secundario" disabled={trabajando} onClick={() => setHoja(null)}>
              Cancelar
            </button>
          </div>
        </div>
      )}
    </section>
  )
}
