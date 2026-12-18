import { randomUUID } from 'node:crypto';
import type { Clock } from '../clock';
import type { JsonObject } from '../json';
import type {
  DomainEvent,
  EventBus,
  EventDefinition,
  EventHandler,
  Unsubscribe,
} from './domain-event';

/** Where a failing handler is reported (Nest's Logger in production, a spy in tests). */
export interface EventBusErrorSink {
  handlerFailed(eventName: string, eventId: string, error: unknown): void;
}

type AnyHandler = (event: DomainEvent<JsonObject>) => Promise<void> | void;

/** ADR-0014: synchronous in-process dispatch; handlers run one after the other in subscription order. */
export class InProcessEventBus implements EventBus {
  private readonly handlers = new Map<string, AnyHandler[]>();

  constructor(
    private readonly clock: Clock,
    private readonly errors: EventBusErrorSink,
  ) {}

  subscribe<TPayload extends JsonObject>(
    event: EventDefinition<TPayload>,
    handler: EventHandler<TPayload>,
  ): Unsubscribe {
    const wrapped = handler as AnyHandler;
    const list = this.handlers.get(event.name) ?? [];
    this.handlers.set(event.name, [...list, wrapped]);
    return () => {
      const current = this.handlers.get(event.name) ?? [];
      this.handlers.set(
        event.name,
        current.filter((h) => h !== wrapped),
      );
    };
  }

  async publish<TPayload extends JsonObject>(
    event: EventDefinition<TPayload>,
    payload: TPayload,
  ): Promise<void> {
    await this.dispatch(event, payload);
  }

  async publishOrFail<TPayload extends JsonObject>(
    event: EventDefinition<TPayload>,
    payload: TPayload,
  ): Promise<void> {
    const [first] = await this.dispatch(event, payload);
    if (first !== undefined) throw first;
  }

  /** Runs every handler, whatever the others do; returns what failed (already reported). */
  private async dispatch<TPayload extends JsonObject>(
    event: EventDefinition<TPayload>,
    payload: TPayload,
  ): Promise<readonly Error[]> {
    const failures: Error[] = [];
    const envelope: DomainEvent<JsonObject> = Object.freeze({
      eventId: randomUUID(),
      name: event.name,
      occurredAt: this.clock.now().toISOString(),
      payload: structuredClone(payload),
    });
    for (const handler of this.handlers.get(event.name) ?? []) {
      try {
        await handler(envelope);
      } catch (error) {
        this.errors.handlerFailed(envelope.name, envelope.eventId, error);
        failures.push(error instanceof Error ? error : new Error(String(error)));
      }
    }
    return failures;
  }
}
