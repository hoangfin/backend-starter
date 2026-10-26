import { randomUUID } from 'node:crypto';

export abstract class IntegrationEvent {
  readonly id: string = randomUUID();
  readonly occurredAt: Date = new Date();
  abstract readonly type: string;
  abstract readonly aggregateType: string;
  abstract readonly aggregateId: string;
  abstract readonly version: number;
  abstract readonly payload: object;
}
