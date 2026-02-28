import { INestApplication, Injectable, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '../../../prisma/generated';

/**
 * Prisma database service.
 * Wraps PrismaClient and hooks into the NestJS module lifecycle.
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit {
  /** Connects to the database when the NestJS module initializes. */
  async onModuleInit() {
    await this.$connect();
  }

  /**
   * Registers a `beforeExit` listener to gracefully close the NestJS app on process exit.
   * Call this from `bootstrap()` after the app is fully initialized.
   */
  async enableShutdownHooks(app: INestApplication) {
    process.on('beforeExit', async () => {
      await app.close();
    });
  }
}
