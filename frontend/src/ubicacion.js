// Lee la ubicación del teléfono. Solo se llama al marcar, nunca en segundo plano.
// Solo en desarrollo: ?sim=sede simula estar en la sede y ?sim=fuera, a unos 55 m (para probar).
export function leerUbicacion(sede) {
  const sim = import.meta.env.DEV
    ? new URLSearchParams(window.location.search).get('sim')
    : null
  if (sim === 'sede' && sede) {
    return Promise.resolve({ lat: sede.lat, lng: sede.lng, accuracy: 10 })
  }
  // 0.0005 grados de latitud son unos 55 m al norte: fuera de la geocerca
  if (sim === 'fuera' && sede) {
    return Promise.resolve({ lat: sede.lat + 0.0005, lng: sede.lng, accuracy: 10 })
  }
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Tu navegador no permite leer la ubicación'))
      return
    }
    navigator.geolocation.getCurrentPosition(
      (p) =>
        resolve({
          lat: p.coords.latitude,
          lng: p.coords.longitude,
          accuracy: Math.round(p.coords.accuracy),
        }),
      (err) => {
        const mensajes = {
          1: 'Permite el acceso a la ubicación para poder marcar',
          2: 'No se pudo obtener tu ubicación. Activa el GPS e intenta de nuevo',
          3: 'La ubicación tardó demasiado. Intenta de nuevo, de preferencia al aire libre',
        }
        reject(new Error(mensajes[err.code] || 'No se pudo leer tu ubicación'))
      },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 },
    )
  })
}
