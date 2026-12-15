// Identificador de este teléfono, para la auditoría. Se crea una vez y se guarda.
const CLAVE = 'medimas_dispositivo'

export function idDispositivo() {
  try {
    let id = localStorage.getItem(CLAVE)
    if (!id) {
      id = `tel-${crypto.randomUUID()}`
      localStorage.setItem(CLAVE, id)
    }
    return id
  } catch {
    return `tel-${crypto.randomUUID()}`
  }
}
