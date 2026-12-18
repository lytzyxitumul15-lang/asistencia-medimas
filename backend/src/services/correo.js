// Envío de correos por la API HTTPS de Brevo (los puertos SMTP están bloqueados en Render gratis).
// Si falta la configuración no hace nada, y un fallo nunca rompe la operación que lo pidió.
const URL_BREVO = 'https://api.brevo.com/v3/smtp/email';

function configurado() {
  return Boolean(process.env.BREVO_API_KEY && process.env.CORREO_REMITENTE);
}

/**
 * para: [{ email, nombre? }]
 * Devuelve { enviado: boolean, motivo? }. Nunca lanza.
 */
async function enviarCorreo({ para, asunto, texto }) {
  if (!configurado()) return { enviado: false, motivo: 'sin_configurar' };
  const destinos = (para || []).filter((p) => p && p.email);
  if (!destinos.length) {
    console.log('[correo] omitido: no hay destinatarios (¿hay un administrador activo?)');
    return { enviado: false, motivo: 'sin_destinatarios' };
  }
  try {
    const res = await fetch(URL_BREVO, {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        'api-key': process.env.BREVO_API_KEY,
      },
      body: JSON.stringify({
        sender: { email: process.env.CORREO_REMITENTE, name: process.env.CORREO_NOMBRE || 'Medi+Más Asistencia' },
        to: destinos.map((p) => ({ email: p.email, ...(p.nombre ? { name: p.nombre } : {}) })),
        subject: asunto,
        textContent: texto,
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      console.error(`[correo] Brevo respondió ${res.status}`);
      return { enviado: false, motivo: `http_${res.status}` };
    }
    console.log(`[correo] enviado: "${asunto}" a ${destinos.length} destinatario(s)`);
    return { enviado: true };
  } catch (e) {
    console.error(`[correo] no se pudo enviar: ${e.name}`);
    return { enviado: false, motivo: 'error_red' };
  }
}

module.exports = { enviarCorreo, configurado };
