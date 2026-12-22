import type { JsonObject } from '../json';

/**
 * A typed event name. The publishing module defines it once in its `application/events.ts` and exports it from
 * its `index.ts`; subscribers import it from there (ADR-0014). `TPayload` is a phantom type: it only exists at
 * compile time so `publish` and `subscribe` agree on the payload shape.
 */
export interface EventDefinition<TPayload extends JsonObject> {
  readonly name: string;
  /** Phantom marker, never set at runtime. */
  readonly __payload?: TPayload;
}

/** `export const SourceFilesGone = defineEvent<SourceFilesGonePayload>('integrations/sharepoint.SourceFilesGone');` */
export const defineEvent = <TPayload extends JsonObject>(name: string): EventDefinition<TPayload> => {
  if (!/^[a-z][a-z-]*(\/[a-z][a-z-]*)?\.[A-Z][A-Za-z]+$/.test(name)) {
    throw new TypeError(`Event name "${name}" must be "<module>.<PastTenseName>", e.g. integrations/sharepoint.SourceFilesGone`);
  }
  return Object.freeze({ name });
};

/** The envelope handlers receive. */
export interface DomainEvent<TPayload extends JsonObject> {
  readonly eventId: string;
  readonly name: string;
  /** ISO 8601 UTC timestamp. */
  readonly occurredAt: string;
  readonly payload: TPayload;
}

export type EventHandler<TPayload extends JsonObject> = (
  event: DomainEvent<TPayload>,
) => Promise<void> | void;

export type Unsubscribe = () => void;

/**
 * Port: publish after the publishing transaction has committed; handlers run in the same process.
 * A failing handler is logged and does not fail the publisher or the other handlers. Work that must not be lost
 * belongs in a job: the handler only enqueues it (JobQueue.send is durable).
 */
export interface EventBus {
  publish<TPayload extends JsonObject>(
    event: EventDefinition<TPayload>,
    payload: TPayload,
  ): Promise<void>;
  /**
   * Like `publish`, but rejects when a handler failed, after every handler ran. For a publisher that announces the same
   * thing again after a failure (the SharePoint poll keeps its place), so its handlers must bear a repeat.
   */
  publishOrFail<TPayload extends JsonObject>(
    event: EventDefinition<TPayload>,
    payload: TPayload,
  ): Promise<void>;
  subscribe<TPayload extends JsonObject>(
    event: EventDefinition<TPayload>,
    handler: EventHandler<TPayload>,
  ): Unsubscribe;
}

export const EVENT_BUS = Symbol('EVENT_BUS');
