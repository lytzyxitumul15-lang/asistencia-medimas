import { useState } from 'react'
import { api } from '../api'

export default function Auditoria() {
  const [res, setRes] = useState(null)
  const [error, setError] = useState('')
  const [verificando, setVerificando] = useState(false)

  async function verificar() {
    setVerificando(true)
    setError('')
    try {
      setRes(await api('/api/admin/auditoria/verificar'))
    } catch (e) {
      setError(e.message)
    } finally {
      setVerificando(false)
    }
  }

  return (
    <>
      <div className="encabezado"><div><h1>Auditoría</h1>
        <p className="suave">Cada marcaje y cada acción del administrador quedan encadenados: si alguien alterara un registro, la verificación lo detecta.</p>
      </div></div>
      <div className="tarjeta-panel">
        <button type="button" className="btn-lleno" onClick={verificar} disabled={verificando}>
          {verificando ? 'Verificando…' : 'Verificar integridad'}
        </button>
        {error && <p className="error" role="alert">{error}</p>}
        {res && (
          <div className="resultado-auditoria" role="status">
            <p className={res.ok ? 'bien' : 'mal'}>
              {res.ok ? '✓ Todos los registros están íntegros' : '✗ Se detectó una alteración en los registros'}
            </p>
            <ul>
              <li>Marcajes: {res.marcajes.registros} registros · {res.marcajes.ok ? 'íntegros' : 'con problemas'}</li>
              <li>Bitácora: {res.bitacora.registros} registros · {res.bitacora.ok ? 'íntegros' : 'con problemas'}</li>
            </ul>
            <p className="suave pequeno-texto">Verificado: {new Date(res.verificado_en).toLocaleString('es-GT', { timeZone: 'America/Guatemala' })}</p>
          </div>
        )}
      </div>
    </>
  )
}
