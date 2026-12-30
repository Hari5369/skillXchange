const env = require('./config/env');
const connectDb = require('./config/db');
const app = require('./app');
const { startVideoCleanupScheduler } = require('./services/videoLifecycleService');

process.on('unhandledRejection', (err) => {
  console.error('Unhandled rejection:', err.message);
  process.exit(1);
});

async function start() {
  try {
    await connectDb();
    const scheduler = startVideoCleanupScheduler(30000);
    const server = app.listen(env.port, () => {
      console.log(`Server listening on port ${env.port} (${env.nodeEnv})`);
    });

    const shutdown = () => {
      scheduler.stop();
      server.close(() => process.exit(0));
    };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
  } catch (err) {
    console.error('Failed to start server:', err.message);
    process.exit(1);
  }
}

start();
