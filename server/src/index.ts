import express from 'express';
import http from 'http';
import fs from 'fs';
import path from 'path';
import cors from 'cors';
import dotenv from 'dotenv';
import { Server as SocketIOServer } from 'socket.io';

dotenv.config();

import authRoutes from './routes/authRoutes.js';
import petRoutes from './routes/petRoutes.js';
import sightingRoutes from './routes/sightingRoutes.js';
import stripeRoutes from './routes/stripeRoutes.js';
import paymentRoutes from './routes/paymentRoutes.js';
import adminRoutes from './routes/adminRoutes.js';
import veterinaryRoutes from './routes/veterinaryRoutes.js';
import storeRoutes from './routes/storeRoutes.js';
import subscriptionRoutes from './routes/subscriptionRoutes.js';
import notificationRoutes from './routes/notificationRoutes.js';

import { authMiddleware } from './middleware/auth.js';
import { gzipCompressionMiddleware } from './middleware/compression.js';
import {
  securityHeadersMiddleware,
  createCorsOptions,
  isOriginAllowed,
} from './middleware/security.js';
import { initSocketService } from './services/socketService.js';
import { handleStripeWebhook } from './controllers/stripeController.js';
import { checkDatabaseHealth, prisma } from './services/prisma.js';
import { ensureSeedData } from './services/seed.js';
import { initWebPush } from './services/pushService.js';
import { getStorageConfigStatus } from './services/storageService.js';
import { getEmailServiceStatus } from './services/emailService.js';

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

const server = http.createServer(app);
const PORT = process.env.PORT || 5001;

// Socket.io for Real-time Geofence Radar Waves
const io = new SocketIOServer(server, {
  cors: {
    origin: (origin, callback) => {
      if (isOriginAllowed(origin)) {
        callback(null, true);
      } else {
        callback(new Error('Origin not allowed by UbicaDog Socket CORS policy'));
      }
    },
    methods: ['GET', 'POST', 'PATCH', 'DELETE'],
  },
});

initSocketService(io);

// Security, CORS & Compression Middleware
app.use(securityHeadersMiddleware);
app.use(cors(createCorsOptions()));
app.use(gzipCompressionMiddleware());

// Lightweight latency observability header for profiling saves/queries
app.use((req, res, next) => {
  const startedAt = process.hrtime.bigint();
  const originalWriteHead = res.writeHead.bind(res);
  res.writeHead = ((...args: Parameters<typeof res.writeHead>) => {
    if (!res.headersSent) {
      const elapsedMs = Number(process.hrtime.bigint() - startedAt) / 1_000_000;
      res.setHeader('X-Response-Time', `${elapsedMs.toFixed(1)}ms`);
    }
    return originalWriteHead(...args);
  }) as typeof res.writeHead;
  next();
});

// Raw body parser specifically for Stripe Webhook before express.json and authMiddleware
app.post('/api/stripe/webhook', express.raw({ type: 'application/json' }), handleStripeWebhook);

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Ultra-lightweight wakeup endpoint (zero DB queries) for fast Render cold-start warmup
app.get('/api/ping', (req, res) => {
  res.json({
    status: 'PONG',
    timestamp: new Date().toISOString(),
  });
});

app.use(authMiddleware);

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/pets', petRoutes);
app.use('/api/sightings', sightingRoutes);
app.use('/api/stripe', stripeRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/veterinaries', veterinaryRoutes);
app.use('/api/stores', storeRoutes);
app.use('/api/subscriptions', subscriptionRoutes);
app.use('/api/notifications', notificationRoutes);

app.get('/api/health', async (req, res) => {
  const dbHealthy = await checkDatabaseHealth();
  const storageStatus = getStorageConfigStatus();
  const emailStatus = getEmailServiceStatus();
  res.status(dbHealthy ? 200 : 503).json({
    status: dbHealthy ? 'ONLINE' : 'DEGRADED',
    service: 'UbicaDog Backend Radar & Directory Engine',
    database: dbHealthy ? 'POSTGRESQL_CONNECTED' : 'POSTGRESQL_DISCONNECTED',
    mediaStorage: storageStatus.mode,
    emailProvider: emailStatus.provider,
    timestamp: new Date().toISOString(),
  });
});

// Unified Full-Stack Monorepo Mode (for Hostinger VPS / AWS Lightsail / single Docker container)
const clientDistCandidates = [
  process.env.CLIENT_DIST_PATH ? path.resolve(process.env.CLIENT_DIST_PATH) : '',
  path.resolve(process.cwd(), '..', 'client', 'dist'),
  path.resolve(process.cwd(), 'client', 'dist'),
].filter(Boolean);

const resolvedClientDist =
  process.env.SERVE_STATIC_CLIENT === 'true'
    ? clientDistCandidates.find((dir) => fs.existsSync(path.join(dir, 'index.html')))
    : undefined;

if (resolvedClientDist) {
  app.use(
    '/assets',
    express.static(path.join(resolvedClientDist, 'assets'), {
      maxAge: '365d',
      immutable: true,
    })
  );
  app.use(
    express.static(resolvedClientDist, {
      maxAge: '1h',
      setHeaders: (res, filePath) => {
        if (
          filePath.endsWith('sw.js') ||
          filePath.endsWith('manifest.json') ||
          filePath.endsWith('index.html')
        ) {
          res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        }
      },
    })
  );

  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/socket.io')) {
      return next();
    }
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    return res.sendFile(path.join(resolvedClientDist, 'index.html'));
  });
}

async function bootstrapDatabase() {
  if (!process.env.DATABASE_URL) {
    console.error('❌ [Database] Variable DATABASE_URL no configurada. Define DATABASE_URL en .env o en Render.');
    return;
  }

  try {
    await prisma.$connect();
    await Promise.all([ensureSeedData(), initWebPush()]);
    console.log('🗄️  [Database] PostgreSQL conectado y servicios base inicializados.');
  } catch (err) {
    console.error('❌ [Database] No se pudo conectar a PostgreSQL:', err);
    console.error('💡 Sugerencia local: ejecuta "docker compose up -d" en la raíz del proyecto.');
  }
}

server.listen(PORT, () => {
  const storageStatus = getStorageConfigStatus();
  const emailStatus = getEmailServiceStatus();
  console.log(`===============================================`);
  console.log(`🐾 UbicaDog Server running on port ${PORT}`);
  console.log(`🛰️  Real-time Radar Socket.io active`);
  console.log(`🖼️  Media Storage mode: ${storageStatus.mode}`);
  console.log(`✉️  Email Provider mode: ${emailStatus.provider}`);
  if (resolvedClientDist) {
    console.log(`🌐 Unified SPA Frontend served from ${resolvedClientDist}`);
  }
  console.log(`💳 Payment Gateways active (Mercado Pago Chile & Flow.cl)`);
  console.log(`🛡️  Security headers, rate limits & /api/admin mounted`);
  console.log(`===============================================`);
  void bootstrapDatabase();
});
