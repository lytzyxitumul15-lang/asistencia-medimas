import { useAuth } from '../auth'

// Pantalla temporal: confirma que el login funciona.
// Aquí irán el marcaje (empleado) y el panel (administrador).
export default function Inicio() {
  const { usuario, salir } = useAuth()
  return (
    <main className="pantalla">
      <div className="tarjeta">
        <img className="logo" src="/logo-medimas.png" alt="Medi+Más" />
        <h1>Hola, {usuario.nombre}</h1>
        <p className="suave centro">
          Sesión iniciada como <strong>{usuario.rol === 'admin' ? 'administrador' : 'empleado'}</strong>.
          Las pantallas de {usuario.rol === 'admin' ? 'panel' : 'marcaje'} vienen en el siguiente paso.
        </p>
        <button className="boton secundario" onClick={salir}>Cerrar sesión</button>
      </div>
    </main>
  )
}
