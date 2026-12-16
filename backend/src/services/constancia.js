const path = require('path');
const PDFDocument = require('pdfkit');

const LOGO = path.join(__dirname, '..', 'assets', 'logo-medimas.png');

const TIPOS = {
  vacaciones: 'Vacaciones',
  permiso: 'Permiso',
  comision: 'Comisión de trabajo',
  cambio_turno: 'Cambio de horario / jornada',
  cambio_dia: 'Cambio de día por asueto',
  correccion: 'Corrección de marcaje',
};
const MARCAJES = { entrada: 'Entrada', salida: 'Salida', salida_temporal: 'Salida temporal', regreso: 'Regreso' };

const dia = (f) => {
  if (!f) return '—';
  const [y, m, d] = String(f).slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString('es-GT', {
    timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  });
};
const momento = (f) =>
  f
    ? new Date(f).toLocaleString('es-GT', {
        timeZone: 'America/Guatemala', day: 'numeric', month: 'long', year: 'numeric',
        hour: '2-digit', minute: '2-digit', hour12: false,
      })
    : '—';

/**
 * Constancia de una solicitud aprobada, en el orden del formato RH-02.
 * s: la ficha de la solicitud (ver routes/solicitudes.js); empresa: nombre a mostrar.
 * Devuelve una promesa con el Buffer del PDF.
 */
function generarConstancia(s, { empresa = 'Medi+Más' } = {}) {
  return new Promise((resolve, reject) => {
    const M = 50;
    const doc = new PDFDocument({ size: 'LETTER', margin: M, info: { Title: `Constancia de solicitud ${s.id}` } });
    const partes = [];
    doc.on('data', (p) => partes.push(p));
    doc.on('end', () => resolve(Buffer.concat(partes)));
    doc.on('error', reject);

    const AZUL = '#002E52';
    const TEAL = '#0A6F7C';
    const GRIS = '#526577';
    const TEXTO = '#0F2233';
    const LINEA = '#D9E2EB';
    const ancho = doc.page.width - M * 2;
    const COL = (ancho - 20) / 2;

    // Encabezado centrado: logo, título y línea
    try {
      doc.image(LOGO, M, M - 6, { fit: [ancho, 54], align: 'center', valign: 'center' });
    } catch {
      doc.font('Helvetica-Bold').fontSize(22).fillColor(AZUL).text(empresa, M, M, { width: ancho, align: 'center' });
    }
    doc.y = M + 64;
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor(TEAL)
      .text('RH-02  ·  CONSTANCIA GENERADA POR EL SISTEMA', M, doc.y, { width: ancho, align: 'center', characterSpacing: 1 });
    doc.moveDown(0.3).font('Helvetica-Bold').fontSize(22).fillColor(AZUL)
      .text('Acción de personal', M, doc.y, { width: ancho, align: 'center' });
    doc.moveDown(0.5);
    doc.moveTo(M, doc.y).lineTo(M + ancho, doc.y).lineWidth(2).strokeColor(TEAL).stroke();
    doc.y += 14;

    // Franja de sección: azul con letras blancas, para separarla del contenido
    const seccion = (texto) => {
      doc.y += 6;
      const y = doc.y;
      doc.rect(M, y, ancho, 22).fill(AZUL);
      doc.font('Helvetica-Bold').fontSize(10.5).fillColor('#FFFFFF').text(texto.toUpperCase(), M + 10, y + 6.5, { width: ancho - 20, characterSpacing: 0.6 });
      doc.y = y + 22 + 10;
    };

    // Campos en dos columnas; los largos ocupan todo el ancho
    const campos = (lista) => {
      const items = lista.filter(([, v]) => v !== undefined);
      let i = 0;
      while (i < items.length) {
        const [e1, v1, completo] = items[i];
        const sig = items[i + 1];
        const y = doc.y;
        const medir = (v, w) => doc.font('Helvetica-Bold').fontSize(11.5).heightOfString(String(v || '—'), { width: w });
        const pintar = (e, v, x, w) => {
          doc.font('Helvetica').fontSize(7.5).fillColor(GRIS).text(e.toUpperCase(), x, y, { width: w, characterSpacing: 0.8 });
          doc.font('Helvetica-Bold').fontSize(11.5).fillColor(TEXTO).text(String(v || '—'), x, y + 11, { width: w });
        };
        if (completo || !sig || sig[2]) {
          pintar(e1, v1, M, ancho);
          doc.y = y + 11 + medir(v1, ancho) + 10;
          i += 1;
        } else {
          pintar(e1, v1, M, COL);
          pintar(sig[0], sig[1], M + COL + 20, COL);
          doc.y = y + 11 + Math.max(medir(v1, COL), medir(sig[1], COL)) + 10;
          i += 2;
        }
      }
    };

    // ---- Datos generales
    seccion('Datos del solicitante');
    campos([
      ['Nombre completo', s.empleado],
      ['Fecha de trámite', momento(s.creada_en)],
    ]);

    // ---- I. Trámite solicitado
    seccion('I. Trámite solicitado');
    const dias = (n) => (n == null ? '—' : `${n} ${n === 1 ? 'día' : 'días'}`);
    const trámite = [['Tipo de trámite', TIPOS[s.tipo] || s.tipo]];
    if (s.tipo === 'vacaciones') {
      trámite.push(
        ['Días a gozar', dias(s.dias)],
        ['Fecha de inicio', dia(s.fecha_desde)],
        ['Fecha final', dia(s.fecha_hasta)],
        ['Fecha de vuelta a labores', dia(s.vuelta)],
      );
    } else if (s.tipo === 'correccion') {
      trámite.push(
        ['Fecha del marcaje', dia(s.fecha_desde)],
        ['Marcaje', MARCAJES[s.marcaje_tipo] || s.marcaje_tipo],
        ['Hora correcta', s.hora_desde],
      );
    } else if (s.tipo === 'cambio_dia') {
      trámite.push(['Día de asueto que trabaja', dia(s.fecha_desde)], ['Día de descanso a cambio', dia(s.fecha_descanso)]);
    } else {
      const rango = s.fecha_hasta !== s.fecha_desde;
      trámite.push([rango ? 'Desde' : 'Fecha', dia(s.fecha_desde)]);
      if (rango) trámite.push(['Hasta', dia(s.fecha_hasta)]);
      if (s.hora_desde) trámite.push(['Horario', `${s.hora_desde} a ${s.hora_hasta}`]);
      if (s.tipo === 'cambio_turno') {
        trámite.push([
          'Cambio solicitado',
          s.turno ? `${s.turno.nombre} (${s.turno.hora_entrada} – ${s.turno.hora_salida})` : s.companero ? `Intercambio de turno con ${s.companero}` : '—',
          true,
        ]);
      }
    }
    if (s.tipo === 'comision' || s.tipo === 'cambio_turno') {
      const cubre = s.nota || (s.tipo === 'cambio_turno' ? s.companero : null);
      trámite.push(['Quién cubrirá el turno', cubre], ['Cuándo o cómo será pagado el cambio', s.pago]);
    }
    campos(trámite);

    // ---- II. Razón
    seccion('II. Razón que motiva la solicitud y detalles a considerar');
    const texto = s.motivo || 'Sin detalle.';
    const alto = doc.font('Helvetica').fontSize(11).heightOfString(texto, { width: ancho - 24 }) + 20;
    doc.roundedRect(M, doc.y, ancho, alto, 6).fillAndStroke('#F3F6F9', LINEA);
    doc.font('Helvetica').fontSize(11).fillColor(TEXTO).text(texto, M + 12, doc.y + 10, { width: ancho - 24 });
    doc.y += alto + 4;

    // ---- III. Autorización
    seccion('III. Autorización del trámite solicitado');
    const filas = [
      ['Estado', s.estado === 'aprobada' ? 'APROBADA' : String(s.estado).toUpperCase()],
      ['Autorizado por', s.resuelta_por],
      ['Fecha y hora de autorización', momento(s.resuelta_en), true],
    ];
    if (s.retroactiva) filas.push(['Observación', 'Registrada con fecha pasada.', true]);
    if (s.nota_resolucion) filas.push(['Comentario del autorizador', s.nota_resolucion, true]);
    campos(filas);

    // ---- Pie
    const yPie = doc.page.height - M - 40;
    doc.moveTo(M, yPie).lineTo(M + ancho, yPie).lineWidth(0.8).strokeColor(LINEA).stroke();
    doc.font('Helvetica').fontSize(8).fillColor(GRIS).text(
      `Solicitud n.º ${s.id}  ·  ${empresa} Asistencia. La autorización consta en el registro íntegro (bitácora) del sistema, que no puede modificarse. Este documento reemplaza las firmas del formato en papel.`,
      M, yPie + 8, { width: ancho, align: 'center', lineBreak: true, height: 30 }
    );
    doc.end();
  });
}

module.exports = { generarConstancia };
