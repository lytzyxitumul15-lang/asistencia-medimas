const express = require('express');
const crypto = require('crypto');
const { z } = require('zod');
const { Empresa } = require('../models');
const { cerrarDia } = require('../services/cierre');
const { fechaCierre, hoyGuatemala } = require('../services/fechas');

const router = express.Router();

function tokenValido(recibido) {
  const esperado = process.env.JOBS_TOKEN;
  if (!esperado || !recibido) return false;
  const a = crypto.createHash('sha256').update(String(recibido)).digest();
  const b = crypto.createHash('sha256').update(esperado).digest();
  return crypto.timingSafeEqual(a, b);
}

router.use((req, res, next) => {
  if (!process.env.JOBS_TOKEN) {
    return res.status(503).json({ error: 'Jobs deshabilitados' });
  }
  if (!tokenValido(req.get('x-job-token'))) {
    return res.status(401).json({ error: 'No autorizado' });
  }
  next();
});

const cierreSchema = z.object({
  fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

router.post('/cierre', async (req, res) => {
  const body = cierreSchema.safeParse(req.body ?? {});
  if (!body.success) {
    return res.status(400).json({ error: 'Fecha inválida' });
  }
  const fecha = body.data.fecha ?? fechaCierre();
  if (fecha > hoyGuatemala()) {
    return res.status(400).json({ error: 'No se puede cerrar un día futuro' });
  }

  const empresas = await Empresa.findAll({ attributes: ['id'] });
  let jornadas = 0;
  for (const e of empresas) {
    const r = await cerrarDia(e.id, fecha);
    jornadas += r.jornadas;
  }
  res.json({ ok: true, fecha, empresas: empresas.length, jornadas });
});

module.exports = router;