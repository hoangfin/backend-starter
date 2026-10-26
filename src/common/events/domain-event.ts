import { randomUUID } from 'node:crypto';

export abstract class DomainEvent {
  readonly id: string = randomUUID();
  readonly occurredAt: Date = new Date();
  abstract readonly type: string;
  abstract readonly payload: object;
}
