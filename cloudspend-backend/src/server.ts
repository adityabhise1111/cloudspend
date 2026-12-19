import { createApp } from './app';
import { env } from './config/env';
import { connectToDB } from './db/db';

async function bootstrap() {
  await connectToDB();
  const app = createApp();

  app.listen(env.PORT, () => {
    console.log(`CloudSpend backend listening on port ${env.PORT} (${env.NODE_ENV})`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start CloudSpend backend:', err);
  process.exit(1);
});
