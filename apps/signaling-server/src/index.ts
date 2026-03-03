import 'dotenv/config';
import { createServer } from 'node:http';
import { Server as SocketIOServer } from 'socket.io';
import { RoomManager } from './rooms/RoomManager';
import { attachHandlers } from './socket';
import { logger } from './utils/logger';

const PORT = parseInt(process.env.PORT || '4000', 10);
const CORS_ORIGIN = process.env.CORS_ORIGIN || 'https://localhost';

const httpServer = createServer((req, res) => {
  if (req.url === '/health/live') {
    res.writeHead(200).end('ok');
    return;
  }
  if (req.url === '/health/ready') {
    const ready = httpServer.listening && io.engine != null;
    res.writeHead(ready ? 200 : 503).end(ready ? 'ready' : 'not ready');
    return;
  }
  res.writeHead(404).end();
});

const roomManager = new RoomManager();
const io = new SocketIOServer(httpServer, {
  cors: { origin: CORS_ORIGIN, credentials: true },
  pingTimeout: 20000,
  pingInterval: 25000,
});

attachHandlers(io, roomManager);

httpServer.listen(PORT, () => {
  logger.info(`Signaling server on :${PORT}`);
});

function shutdown() {
  logger.info('Shutting down...');
  io.disconnectSockets(true);
  io.close(() => {
    httpServer.close(() => process.exit(0));
  });
  setTimeout(() => process.exit(1), 5000);
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

export { httpServer, io, roomManager };
