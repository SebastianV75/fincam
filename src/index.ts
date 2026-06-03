import 'dotenv/config';

import { createApp } from './app';
import { prisma } from './config/database';

const port = Number(process.env.PORT ?? 3000);

async function bootstrap(): Promise<void> {
  await prisma.$connect();

  const app = createApp(prisma);

  app.listen(port, () => {
    console.log(`Fincam API listening on port ${port}`);
  });
}

bootstrap().catch(async (error) => {
  console.error('Failed to start Fincam API.', error);
  await prisma.$disconnect();
  process.exit(1);
});
