import { Global, Module, type MiddlewareConsumer, type NestModule } from '@nestjs/common';
import { actorContextMiddleware } from '../platform/actor-context';
import { PrismaService } from './prisma.service';
import { TransactionRunner } from './transaction-runner';

/**
 * Global: every module's `infrastructure/` may inject PrismaService / TransactionRunner (only repositories do).
 * Every HTTP request gets its actor context here (ADR-0019): the row-level security settings of its queries.
 */
@Global()
@Module({
  providers: [PrismaService, TransactionRunner],
  exports: [PrismaService, TransactionRunner],
})
export class PrismaModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(actorContextMiddleware).forRoutes('*');
  }
}
