import 'dotenv/config';
import { createApp } from './app.js';
import { connectToDatabase } from './db/connect.js';

const app = createApp();
const port = Number(process.env.PORT) || 8080;
const host = '0.0.0.0';

async function start(): Promise<void> {
  await connectToDatabase();
  app.listen(port, host, () => {
    console.log(`RescueBridge server listening on http://${host}:${port}`);
  });
}

start().catch((err) => {
  console.error('[server] Fatal startup error:', err);
  process.exit(1);
});
