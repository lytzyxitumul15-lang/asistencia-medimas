import { PERIODOS } from './periodos'

// Barra de filtros: periodo, sede y empleado
export default function Filtros({ vista, setVista, filtros }) {
  const empleados = filtros.empleados.filter(
    (e) => !vista.sede_id || e.sede_id === vista.sede_id,
  )
  return (
    <div className="filtros">
      <div className="segmentos" role="group" aria-label="Periodo">
        {PERIODOS.map((p) => (
          <button
            key={p.id}
            type="button"
            className={vista.periodo === p.id ? 'activo' : ''}
            onClick={() => setVista({ ...vista, periodo: p.id })}
          >
            {p.texto}
          </button>
        ))}
      </div>
      <select
        aria-label="Sede"
        value={vista.sede_id || ''}
        onChange={(e) => setVista({ ...vista, sede_id: e.target.value ? Number(e.target.value) : null, usuario_id: null })}
      >
        {filtros.sedes.length > 1 && <option value="">Todas las sedes</option>}
        {filtros.sedes.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}
      </select>
      <select
        aria-label="Empleado"
        value={vista.usuario_id || ''}
        onChange={(e) => setVista({ ...vista, usuario_id: e.target.value ? Number(e.target.value) : null })}
      >
        <option value="">Todos los empleados</option>
        {empleados.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
      </select>
    </div>
  )
}
