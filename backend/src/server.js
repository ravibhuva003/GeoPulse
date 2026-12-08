import http from 'http';
import { Server as SocketIOServer } from 'socket.io';
import { env, validateProductionEnv } from './config/env.js';
import { connectDB, disconnectDB } from './config/db.js';
import { createApp } from './app.js';
import { registerSocketHandlers } from './socket/socketHandler.js';
import { startLifecycleJobs, syncExpiredLinksAndSessions } from './services/lifecycleService.js';

async function bootstrap() {
  validateProductionEnv();
  await connectDB();

  const app = createApp();
  const server = http.createServer(app);

  const io = new SocketIOServer(server, {
    cors: {
      origin: env.clientUrls.includes('*') ? true : env.clientUrls,
      methods: ['GET', 'POST'],
      credentials: true,
    },
  });

  app.set('io', io);
  registerSocketHandlers(io);

  await syncExpiredLinksAndSessions(io);
  const stopLifecycleJobs = startLifecycleJobs(io);

  server.listen(env.port, () => {
    console.log(`LiveShare API + Socket.IO server listening on port ${env.port}`);
  });

  const shutdown = async () => {
    console.log('Shutting down server...');
    stopLifecycleJobs();
    io.close();
    server.close(async () => {
      await disconnectDB();
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

bootstrap().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
