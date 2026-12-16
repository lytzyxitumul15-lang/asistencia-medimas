const test = require('node:test');
const assert = require('node:assert');
const { validarAdjunto, detectarTipo, limpiarNombre, MAX_BYTES } = require('./adjuntos');

const b64 = (bytes) => Buffer.from(bytes).toString('base64');
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3];
const JPG = [0xff, 0xd8, 0xff, 0xe0, 1, 2, 3];
const PDF = Buffer.from('%PDF-1.4 contenido').toString('base64');

test('reconoce PNG, JPG y PDF por sus primeros bytes', () => {
  assert.strictEqual(detectarTipo(Buffer.from(PNG)).mime, 'image/png');
  assert.strictEqual(detectarTipo(Buffer.from(JPG)).mime, 'image/jpeg');
  assert.strictEqual(detectarTipo(Buffer.from('%PDF-1.7')).mime, 'application/pdf');
});

test('acepta un PDF válido y calcula su huella', () => {
  const r = validarAdjunto({ nombre: 'cita.pdf', datos_base64: PDF });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.adjunto.mime, 'application/pdf');
  assert.strictEqual(r.adjunto.sha256.length, 64);
  assert.strictEqual(r.adjunto.nombre, 'cita.pdf');
});

test('rechaza un ejecutable aunque diga ser un PDF', () => {
  const exe = b64([0x4d, 0x5a, 0x90, 0x00, 0x03]);
  const r = validarAdjunto({ nombre: 'virus.pdf', datos_base64: exe });
  assert.strictEqual(r.ok, false);
});

test('rechaza archivos de más de 5 MB', () => {
  const grande = Buffer.concat([Buffer.from(JPG), Buffer.alloc(MAX_BYTES)]).toString('base64');
  const r = validarAdjunto({ nombre: 'foto.jpg', datos_base64: grande });
  assert.strictEqual(r.ok, false);
  assert.match(r.error, /5 MB/);
});

test('rechaza base64 inválido y archivo vacío', () => {
  assert.strictEqual(validarAdjunto({ datos_base64: '%%%' }).ok, false);
  assert.strictEqual(validarAdjunto({ datos_base64: '' }).ok, false);
  assert.strictEqual(validarAdjunto(null).ok, false);
});

test('limpia el nombre: sin rutas ni símbolos, con la extensión real', () => {
  assert.strictEqual(limpiarNombre('../../etc/passwd.exe', 'pdf'), 'etcpasswd.pdf');
  assert.strictEqual(limpiarNombre('Cita médica #1.png', 'png'), 'Cita médica 1.png');
  assert.strictEqual(limpiarNombre('', 'jpg'), 'adjunto.jpg');
});
