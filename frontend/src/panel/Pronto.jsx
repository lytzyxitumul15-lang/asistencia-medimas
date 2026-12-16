export default function Pronto({ titulo, texto }) {
  return (
    <>
      <div className="encabezado"><div><h1>{titulo}</h1></div></div>
      <div className="tarjeta-panel">
        <p><strong>Próximamente.</strong></p>
        <p className="suave">{texto}</p>
      </div>
    </>
  )
}
