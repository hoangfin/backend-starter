import 'reflect-metadata';

import {
  BadRequestException,
  InternalServerErrorException
} from '@nestjs/common';

import {
  Test,
  type TestingModule
} from '@nestjs/testing';

import { EntityManager } from '@mikro-orm/postgresql';
import { type IntegrationEvent } from '../../common/events/integration-event.js';
import { OutboxRepository } from './outbox.repository.js';
import { OutboxService } from './outbox.service.js';
import outboxConfig from './outbox.config.js';

function createEvent(overrides: Partial<IntegrationEvent> = {}): IntegrationEvent {
  return {
    id: '42a80c72-e305-48b0-bd2e-b9c4ee09edc8',
    occurredAt: new Date('2026-01-01T12:00:00.000Z'),
    aggregateType: 'test',
    aggregateId: 'aggregate-1',
    type: 'TestCreated',
    version: 1,
    payload: { text: 'original' },
    ...overrides
  };
}

describe('OutboxService', () => {
  let moduleRef: TestingModule;
  let service: OutboxService;

  const entityManager = {
    isInTransaction: vi.fn<EntityManager['isInTransaction']>()
  } satisfies Pick<EntityManager, 'isInTransaction'>;

  const repository = {
    measurePayloadBytes: vi.fn<OutboxRepository['measurePayloadBytes']>(),
    enqueue: vi.fn<OutboxRepository['enqueue']>()
  } satisfies Pick<OutboxRepository, 'measurePayloadBytes' | 'enqueue'>;

  beforeEach(async () => {
    vi.resetAllMocks();
    entityManager.isInTransaction.mockReturnValue(true);
    repository.measurePayloadBytes.mockResolvedValue(100);

    moduleRef = await Test
      .createTestingModule({
        providers: [
          OutboxService,
          {
            provide: EntityManager,
            useValue: entityManager
          },
          {
            provide: OutboxRepository,
            useValue: repository
          },
          {
            provide: outboxConfig.KEY,
            useValue: { maxPayloadBytes: 100 }
          }
        ]
      })
      .compile();

    service = moduleRef.get(OutboxService);
  });

  afterEach(async () => {
    await moduleRef.close();
  });

  it('requires an existing transaction before accessing persistence', async () => {
    entityManager.isInTransaction.mockReturnValue(false);

    await expect(service.publish(createEvent())).rejects.toBeInstanceOf(InternalServerErrorException);
    expect(repository.measurePayloadBytes).not.toHaveBeenCalled();
    expect(repository.enqueue).not.toHaveBeenCalled();
  });

  it('rejects invalid routing metadata before accessing persistence', async () => {
    await expect(service.publish(createEvent({ aggregateType: 'invalid.topic' })))
      .rejects.toBeInstanceOf(BadRequestException);

    expect(repository.measurePayloadBytes).not.toHaveBeenCalled();
    expect(repository.enqueue).not.toHaveBeenCalled();
  });

  it('enqueues a snapshot at the configured byte limit before caller mutation', async () => {
    const payload = { nested: { text: 'original' } };
    const occurredAt = new Date('2026-01-01T12:00:00.000Z');

    const event = createEvent({
      payload,
      occurredAt
    });

    const publication = service.publish(event);
    payload.nested.text = 'changed';
    occurredAt.setUTCFullYear(2030);
    await publication;

    expect(repository.enqueue).toHaveBeenCalledWith({
      id: event.id,
      occurredAt: new Date('2026-01-01T12:00:00.000Z'),
      aggregateType: event.aggregateType,
      aggregateId: event.aggregateId,
      type: event.type,
      version: event.version,
      payload: { nested: { text: 'original' } }
    });
  });

  it('rejects a payload above the database-measured limit without enqueueing it', async () => {
    repository.measurePayloadBytes.mockResolvedValue(101);

    await expect(service.publish(createEvent())).rejects.toMatchObject({
      status: 400,
      cause: expect.objectContaining({ message: 'Event payload exceeds the configured limit of 100 bytes.' })
    });

    expect(repository.enqueue).not.toHaveBeenCalled();
  });

  it('preserves serialization failures as bad-request causes', async () => {
    const cause = new Error('Serializer failed');

    const event = createEvent({
      payload: {
        toJSON: () => {
          throw cause;
        }
      }
    });

    await expect(service.publish(event)).rejects.toMatchObject({
      status: 400,
      cause
    });

    expect(repository.measurePayloadBytes).not.toHaveBeenCalled();
    expect(repository.enqueue).not.toHaveBeenCalled();
  });

  it('rejects a serialized payload that is not an object', async () => {
    const event = createEvent({ payload: { toJSON: () => 'text' } });

    await expect(service.publish(event)).rejects.toBeInstanceOf(BadRequestException);
    expect(repository.enqueue).not.toHaveBeenCalled();
  });

  it('preserves database measurement failures as internal-server-error causes', async () => {
    const cause = new Error('Database unavailable');
    repository.measurePayloadBytes.mockRejectedValue(cause);

    await expect(service.publish(createEvent())).rejects.toMatchObject({
      status: 500,
      cause
    });

    expect(repository.enqueue).not.toHaveBeenCalled();
  });

  it('preserves persistence failures as internal-server-error causes', async () => {
    const cause = new Error('Persistence failed');

    repository.enqueue.mockImplementation(() => {
      throw cause;
    });

    await expect(service.publish(createEvent())).rejects.toMatchObject({
      status: 500,
      cause
    });
  });
});
