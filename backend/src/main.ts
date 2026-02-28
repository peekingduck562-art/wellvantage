import { NestFactory } from '@nestjs/core';
import { Logger, ValidationPipe } from '@nestjs/common';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { PrismaService } from './shared/prisma/prisma.service';
import { PrismaExceptionFilter } from './graphql/prisma-exception.filter';

/**
 * Bootstraps the NestJS application.
 * Configures CORS, global validation pipe, Prisma shutdown hooks, and starts the HTTP server.
 */
async function bootstrap() {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create(AppModule);

  // Security headers
  app.use(helmet());

  // Restrict CORS to the configured frontend origin
  const allowedOrigin = process.env.FRONTEND_URL || '*';
  app.enableCors({ origin: allowedOrigin, methods: ['GET', 'POST'], credentials: true });

  // Reject unknown fields and coerce plain objects to typed DTOs
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
  );

  // Map Prisma DB errors to clean GraphQL error responses
  app.useGlobalFilters(new PrismaExceptionFilter());

  // Wire Prisma shutdown hooks so $disconnect fires on SIGTERM / beforeExit
  const prismaService = app.get(PrismaService);
  await prismaService.enableShutdownHooks(app);

  const port = process.env.PORT || 8000;
  await app.listen(port);
  logger.log(`Server running on http://localhost:${port}`);
  logger.log(`GraphQL: http://localhost:${port}/graphql`);
}

bootstrap();
