const test = require('node:test');
const assert = require('node:assert');
const { enviarCorreo } = require('./correo');

const ENV = { ...process.env };
const restaurar = () => { process.env = { ...ENV }; };

test('sin configuración no envía ni falla', async () => {
  delete process.env.BREVO_API_KEY;
  delete process.env.CORREO_REMITENTE;
  const r = await enviarCorreo({ para: [{ email: 'a@b.com' }], asunto: 'x', texto: 'y' });
  assert.deepStrictEqual(r, { enviado: false, motivo: 'sin_configurar' });
  restaurar();
});

test('envía a Brevo con la clave en el encabezado y sin ponerla en el cuerpo', async () => {
  process.env.BREVO_API_KEY = 'clave-de-prueba';
  process.env.CORREO_REMITENTE = 'avisos@ejemplo.com';
  const original = global.fetch;
  let llamada;
  global.fetch = async (url, opts) => { llamada = { url, opts }; return { ok: true, status: 201 }; };
  try {
    const r = await enviarCorreo({ para: [{ email: 'e@ejemplo.com', nombre: 'Ana' }], asunto: 'Hola', texto: 'Cuerpo' });
    assert.strictEqual(r.enviado, true);
    assert.strictEqual(llamada.url, 'https://api.brevo.com/v3/smtp/email');
    assert.strictEqual(llamada.opts.headers['api-key'], 'clave-de-prueba');
    const cuerpo = JSON.parse(llamada.opts.body);
    assert.strictEqual(cuerpo.sender.email, 'avisos@ejemplo.com');
    assert.deepStrictEqual(cuerpo.to, [{ email: 'e@ejemplo.com', name: 'Ana' }]);
    assert.ok(!llamada.opts.body.includes('clave-de-prueba'));
  } finally {
    global.fetch = original;
    restaurar();
  }
});

test('si Brevo falla o no hay red, devuelve enviado:false sin lanzar', async () => {
  process.env.BREVO_API_KEY = 'k';
  process.env.CORREO_REMITENTE = 'a@b.com';
  const original = global.fetch;
  const log = console.error;
  console.error = () => {};
  try {
    global.fetch = async () => ({ ok: false, status: 401 });
    assert.strictEqual((await enviarCorreo({ para: [{ email: 'e@e.com' }], asunto: 'a', texto: 'b' })).enviado, false);
    global.fetch = async () => { throw new Error('sin red'); };
    assert.strictEqual((await enviarCorreo({ para: [{ email: 'e@e.com' }], asunto: 'a', texto: 'b' })).enviado, false);
  } finally {
    global.fetch = original;
    console.error = log;
    restaurar();
  }
});

test('sin destinatarios no envía', async () => {
  process.env.BREVO_API_KEY = 'k';
  process.env.CORREO_REMITENTE = 'a@b.com';
  const r = await enviarCorreo({ para: [], asunto: 'a', texto: 'b' });
  assert.strictEqual(r.motivo, 'sin_destinatarios');
  restaurar();
});
