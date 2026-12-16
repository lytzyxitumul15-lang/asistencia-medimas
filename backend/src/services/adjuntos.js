const crypto = require('crypto');

const MAX_BYTES = 5 * 1024 * 1024; // 5 MB

// El tipo se decide por los primeros bytes del archivo, no por lo que diga el navegador
function detectarTipo(buf) {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { mime: 'image/jpeg', ext: 'jpg' };
  }
  if (
    buf.length >= 8 &&
    buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return { mime: 'image/png', ext: 'png' };
  }
  if (buf.length >= 5 && buf.subarray(0, 5).toString('latin1') === '%PDF-') {
    return { mime: 'application/pdf', ext: 'pdf' };
  }
  return null;
}

// Nombre seguro para mostrar y descargar: sin rutas ni caracteres raros
function limpiarNombre(nombre, ext) {
  const base = String(nombre || 'adjunto')
    .replace(/\.[^.]*$/, '')
    .replace(/[^\p{L}\p{N} _-]/gu, '')
    .trim()
    .slice(0, 80);
  return `${base || 'adjunto'}.${ext}`;
}

/**
 * Valida un adjunto recibido como { nombre, datos_base64 }.
 * Devuelve { ok: true, adjunto } o { ok: false, error }.
 */
function validarAdjunto(entrada) {
  if (!entrada || typeof entrada.datos_base64 !== 'string') {
    return { ok: false, error: 'Adjunto inválido' };
  }
  const limpio = entrada.datos_base64.replace(/^data:[^;]+;base64,/, '');
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(limpio)) {
    return { ok: false, error: 'Adjunto inválido' };
  }
  const buf = Buffer.from(limpio, 'base64');
  if (buf.length === 0) return { ok: false, error: 'El archivo está vacío' };
  if (buf.length > MAX_BYTES) {
    return { ok: false, error: 'El archivo supera los 5 MB permitidos' };
  }
  const tipo = detectarTipo(buf);
  if (!tipo) {
    return { ok: false, error: 'Solo se permiten archivos JPG, PNG o PDF' };
  }
  return {
    ok: true,
    adjunto: {
      nombre: limpiarNombre(entrada.nombre, tipo.ext),
      mime: tipo.mime,
      tamano: buf.length,
      sha256: crypto.createHash('sha256').update(buf).digest('hex'),
      datos: buf,
    },
  };
}

module.exports = { validarAdjunto, detectarTipo, limpiarNombre, MAX_BYTES };
