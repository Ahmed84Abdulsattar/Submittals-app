import { Global, Logger, Module } from '@nestjs/common';
import { CLOCK, type Clock } from '../clock';
import { EVENT_BUS } from './domain-event';
import { InProcessEventBus } from './in-process-event-bus';

const logger = new Logger('EventBus');

/** Global: inject `@Inject(EVENT_BUS) bus: EventBus` in use cases (publish) and module wiring (subscribe). */
@Global()
@Module({
  providers: [
    {
      provide: EVENT_BUS,
      inject: [CLOCK],
      useFactory: (clock: Clock) =>
        new InProcessEventBus(clock, {
          handlerFailed: (name, eventId, error) =>
            logger.error(
              `Handler of ${name} (${eventId}) failed`,
              error instanceof Error ? error.stack : String(error),
            ),
        }),
    },
  ],
  exports: [EVENT_BUS],
})
export class EventsModule {}
