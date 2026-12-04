import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import { mountAgencyRoutes } from './agency-routes.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.AGENCY_PORT || 5680;

app.use(cors());
app.use(express.json({ limit: '100mb' }));
app.use(express.urlencoded({ extended: true, limit: '100mb' }));

// Servir también media local para vistas previas en el panel
app.use('/media', express.static(path.join(__dirname, 'media')));

mountAgencyRoutes(app, null);

app.get('/', (req, res) => {
  res.redirect('/agency');
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`🚀 Karen Studio Puente Local activo en: http://localhost:${PORT}`);
  console.log(`   - Portal: http://localhost:${PORT}/agency`);
  console.log(`   - Cliente: http://localhost:${PORT}/client`);
  console.log(`   - Admin & Bots: http://localhost:${PORT}/admin`);
});
