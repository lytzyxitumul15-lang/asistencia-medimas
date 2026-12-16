const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const sequelize = require('./config/db');
const authRoutes = require('./routes/auth');
const marcajesRoutes = require('./routes/marcajes');
const adminRoutes = require('./routes/admin');
const jobsRoutes = require('./routes/jobs');
const jornadasRoutes = require('./routes/jornadas');
const panelRoutes = require('./routes/panel');
const solicitudesRoutes = require('./routes/solicitudes');
const calendarioRoutes = require('./routes/calendario');
const path = require('path');

const app = express();

app.set('trust proxy', 1);
app.use(helmet());
// CORS_ORIGINS: direcciones del frontend permitidas, separadas por coma.
// Sin la variable (desarrollo local) se acepta cualquier origen.
const origenes = (process.env.CORS_ORIGINS || '')
  .split(',')
  .map((o) => o.trim().replace(/\/$/, ''))
  .filter(Boolean);
app.use(cors({
  ...(origenes.length ? { origin: origenes } : {}),
  exposedHeaders: ['Content-Disposition'],
}));
// Las solicitudes pueden traer un documento adjunto: su propio límite se aplica en la ruta, ya autenticada
app.use((req, res, next) =>
  req.path.startsWith('/api/solicitudes') ? next() : express.json({ limit: '100kb' })(req, res, next)
);

app.get('/health', async (req, res) => {
  try {
    await sequelize.query('SELECT 1');
    res.json({ ok: true, bd: true, hora: new Date().toISOString() });
  } catch (e) {
    console.error('Fallo en /health:', e.message);
    res.status(503).json({ ok: false, bd: false });
  }
});

app.use('/api/auth', authRoutes);
app.use('/api/marcajes', marcajesRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/jobs', jobsRoutes);
app.use('/api/jornadas', jornadasRoutes);
app.use('/api/panel', panelRoutes);
app.use('/api/solicitudes', solicitudesRoutes);
app.use('/api/calendario', calendarioRoutes);
app.use('/gps', express.static(path.join(__dirname, '..', 'public', 'gps')));

app.use((req, res) => {
  res.status(404).json({ error: 'Ruta no encontrada' });
});

app.use((err, req, res, next) => {
  if (err.codigo && err.estado) {
    return res
      .status(err.estado)
      .json({ error: err.message, codigo: err.codigo, ...err.extra });
  }
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'JSON inválido' });
  }
  console.error(err);
  res.status(500).json({ error: 'Error interno del servidor' });
});

module.exports = app;