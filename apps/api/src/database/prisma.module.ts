import { Global, Module, type MiddlewareConsumer, type NestModule } from '@nestjs/common';
import { actorContextMiddleware } from '../platform/actor-context';
import { AUDIT_TRAIL, UNIT_OF_WORK } from '../platform/persistence';
import { PrismaAuditTrail, PrismaUnitOfWork } from './prisma-persistence';
import { PrismaService } from './prisma.service';
import { TransactionRunner } from './transaction-runner';

/**
 * Global: every module's `infrastructure/` may inject PrismaService / TransactionRunner (only repositories do), and every
 * use case the one UNIT_OF_WORK and AUDIT_TRAIL (platform/persistence ports, ADR-0014).
 * Every HTTP request gets its actor context here (ADR-0019): the row-level security settings of its queries.
 */
@Global()
@Module({
  providers: [
    PrismaService,
    TransactionRunner,
    { provide: UNIT_OF_WORK, useClass: PrismaUnitOfWork },
    { provide: AUDIT_TRAIL, useClass: PrismaAuditTrail },
  ],
  exports: [PrismaService, TransactionRunner, UNIT_OF_WORK, AUDIT_TRAIL],
})
export class PrismaModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(actorContextMiddleware).forRoutes('*');
  }
}
