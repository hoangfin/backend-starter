import {
  Test,
  type TestingModule
} from '@nestjs/testing';

import {
  createServer,
  type RequestListener
} from 'node:http';

import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import { MikroOrmModule } from '@mikro-orm/nestjs';
import { MikroORM } from '@mikro-orm/postgresql';
import { IntegrationEvent } from '../src/common/events/integration-event.js';
import { OutboxModule } from '../src/infrastructure/outbox/outbox.module.js';
import { OutboxException } from '../src/infrastructure/outbox/outbox.exception.js';
import { OutboxService } from '../src/infrastructure/outbox/outbox.service.js';
import config from '../src/mikro-orm.config.js';

const execFileAsync = promisify(execFile);
const maxPayloadBytes = 256 * 1024;

interface TestEventInput {
  id?: string;
  occurredAt?: Date;
  type?: string;
  payload?: object;
  aggregateType?: string;
  aggregateId?: string;
  version?: number;
}

class TestEvent extends IntegrationEvent {
  override readonly id: string;
  override readonly occurredAt: Date;
  readonly type: string;
  readonly aggregateType: string;
  readonly aggregateId: string;
  readonly version: number;
  readonly payload: object;

  constructor(input: TestEventInput = {}) {
    super();
    this.id = input.id ?? randomUUID();
    this.occurredAt = input.occurredAt ?? new Date();
    this.type = input.type ?? 'TestCreated';
    this.aggregateType = input.aggregateType ?? `test-${randomUUID()}`;
    this.aggregateId = input.aggregateId ?? randomUUID();
    this.version = input.version ?? 1;

    this.payload = input.payload ?? {
      label: 'original',
      nullable: null,
      items: []
    };
  }
}

interface StoredEvent {
  id: string;
  aggregateid: string;
  payload: object;
}

interface OversizedPayloadCase {
  scenario: string;
  payload: object;
}

interface InvalidEventCase {
  scenario: string;
  input: TestEventInput;
}

interface InvalidPayloadCase {
  scenario: string;
  buildPayload(): object;
}

interface CircularPayload {
  self?: CircularPayload;
}

interface Gate {
  promise: Promise<void>;
  open(): void;
}

interface PayloadSize {
  bytes: number;
}

function createGate(): Gate {
  let open: () => void = () => {
    throw new Error('Gate is not initialized.');
  };

  const promise = new Promise<void>((resolve) => {
    open = resolve;
  });

  return {
    promise,
    open
  };
}

interface InitializationOutput {
  stdout: string;
  stderr: string;
}

interface ConnectorInitializationOptions {
  connectUrl: URL;
  connectorName: string;
  configuration: Record<string, string>;
  timeoutMs: number;
  pollIntervalMs: number;
}

interface ConnectorStatus {
  connector: { state: string };
  tasks: Array<{
    id: number;
    state: string;
    trace?: string;
  }>;
}

interface ConnectorResponseCase {
  status: number;
}

async function withConnectServer(handler: RequestListener, run: (url: string) => Promise<void>): Promise<void> {
  const server = createServer(handler);

  try {
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });

    const address = server.address();

    if (address === null || typeof address === 'string') {
      throw new Error('The local Connect test server did not bind a port.');
    }

    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    server.closeAllConnections();

    await new Promise<void>((resolve, reject) => server.close((error) => {
      if (error) {
        reject(error);
        return;
      }

      resolve();
    }));
  }
}

function initializeOutbox(url: string, environment: NodeJS.ProcessEnv = {}): Promise<InitializationOutput> {
  return execFileAsync(process.execPath, ['./scripts/init/015.outbox.mjs'], {
    env: {
      ...process.env,
      ...environment,
      KAFKA_CONNECT_URL: url
    },
    timeout: 15_000
  });
}

function runOutboxConnector(options: ConnectorInitializationOptions): Promise<InitializationOutput> {
  return execFileAsync(process.execPath, [
    '--input-type=module',
    '--eval',
    `
      import { ensureOutboxConnector } from './scripts/init/015.outbox.mjs';
      const options = JSON.parse(process.argv[1]);
      await ensureOutboxConnector({
        ...options,
        connectUrl: new URL(options.connectUrl)
      });
    `,
    JSON.stringify(options)
  ], { timeout: 5_000 });
}

async function withInitializationDatabase(run: (orm: MikroORM, databaseUrl: string) => Promise<void>): Promise<void> {
  const sourceUrl = process.env.DATABASE_URL;

  if (!sourceUrl) {
    throw new Error('PostgreSQL must be started by global setup.');
  }

  const name = `outbox_init_${randomUUID().replaceAll('-', '')}`;
  const databaseUrl = new URL(sourceUrl);
  databaseUrl.pathname = `/${name}`;
  const admin = await MikroORM.init(config);

  try {
    await admin.em.execute(`create database "${name}"`);

    const orm = await MikroORM.init({
      ...config,
      clientUrl: databaseUrl.href
    });

    try {
      await orm.em.execute(`
        create table public.outbox_event (id uuid primary key);
        create table public.outbox_heartbeat (id integer primary key, updated_at timestamptz not null);
      `);
      await run(orm, databaseUrl.href);
    } finally {
      await orm.close();
    }
  } finally {
    try {
      await admin.em.execute(`drop database if exists "${name}" with (force)`);
    } finally {
      await admin.close();
    }
  }
}

async function consumeEvent(topic: string): Promise<Array<string>> {
  const containerId = process.env.TEST_KAFKA_CONTAINER_ID;

  if (!containerId) {
    throw new Error('The Kafka test container was not started by global setup.');
  }

  const { stdout } = await execFileAsync('docker', [
    'exec', containerId, '/opt/kafka/bin/kafka-console-consumer.sh',
    '--bootstrap-server', 'kafka:29092',
    '--topic', topic,
    '--from-beginning', '--max-messages', '1', '--timeout-ms', '30000',
    '--formatter-property', 'print.key=true',
    '--formatter-property', 'print.headers=true',
    '--formatter-property', 'key.separator=\t'
  ], { timeout: 40_000 });

  const fields = stdout.trim().split('\t');

  expect(fields).toHaveLength(3);
  return fields;
}

describe('Outbox (e2e)', () => {
  let moduleRef: TestingModule;
  let orm: MikroORM;
  let publisher: OutboxService;

  beforeAll(async () => {
    vi.stubEnv('OUTBOX_MAX_PAYLOAD_BYTES', String(maxPayloadBytes));

    moduleRef = await Test.createTestingModule({
      imports: [
        MikroOrmModule.forRoot({
          ...config,
          registerRequestContext: false
        }),
        OutboxModule
      ]
    }).compile();

    orm = moduleRef.get(MikroORM);
    publisher = moduleRef.get(OutboxService);

    await orm.em
      .getConnection()
      .execute(`
      create table outbox_test_aggregate (id uuid primary key);
    `);
  });

  afterAll(async () => {
    try {
      await moduleRef?.close();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  async function findEvent(id: string): Promise<Array<StoredEvent>> {
    return orm.em
      .getConnection()
      .execute<Array<StoredEvent>>('select id, aggregateid, payload from outbox_event where id = ?', [id]);
  }

  it('rejects publication without an active transaction', async () => {
    await expect(publisher.publish(new TestEvent())).rejects.toBeInstanceOf(OutboxException);
  });

  it('commits the business write and a snapshot of the event payload together', async () => {
    const payload = {
      label: 'original',
      nullable: null,
      items: []
    };

    const event = new TestEvent({ payload });

    await orm.em.transactional(async (em) => {
      await em.execute('insert into outbox_test_aggregate (id) values (?)', [event.aggregateId]);
      await publisher.publish(event);
      payload.label = 'changed after publishing';
    });

    expect(await findEvent(event.id)).toEqual([{
      id: event.id,
      aggregateid: event.aggregateId,
      payload: {
        label: 'original',
        nullable: null,
        items: []
      }
    }]);

    const aggregates = await orm.em.execute('select id from outbox_test_aggregate where id = ?', [event.aggregateId]);
    expect(aggregates).toEqual([{ id: event.aggregateId }]);
  });

  it('rolls back both writes even after flushing the outbox row', async () => {
    const event = new TestEvent();

    await expect(orm.em.transactional(async (em) => {
      await em.execute('insert into outbox_test_aggregate (id) values (?)', [event.aggregateId]);
      await publisher.publish(event);
      await em.flush();

      expect(await em.execute('select id from outbox_event where id = ?', [event.id]))
        .toEqual([{ id: event.id }]);

      throw new Error('Abort the business operation');
    })).rejects.toThrow('Abort the business operation');

    expect(await findEvent(event.id)).toEqual([]);

    const aggregates = await orm.em.execute('select id from outbox_test_aggregate where id = ?', [event.aggregateId]);
    expect(aggregates).toEqual([]);
  });

  it('commits multiple events with the business write', async () => {
    const first = new TestEvent();
    const second = new TestEvent({ aggregateId: first.aggregateId });

    await orm.em.transactional(async (em) => {
      await em.execute('insert into outbox_test_aggregate (id) values (?)', [first.aggregateId]);
      await publisher.publish(first);
      await publisher.publish(second);
    });

    expect(await findEvent(first.id)).toHaveLength(1);
    expect(await findEvent(second.id)).toHaveLength(1);
    expect(await orm.em.execute('select id from outbox_test_aggregate where id = ?', [first.aggregateId]))
      .toEqual([{ id: first.aggregateId }]);
  });

  it('rolls back earlier events and business writes when a later event is rejected', async () => {
    const first = new TestEvent();
    const invalid = new TestEvent({ aggregateType: 'invalid.topic' });

    await expect(orm.em.transactional(async (em) => {
      await em.execute('insert into outbox_test_aggregate (id) values (?)', [first.aggregateId]);
      await publisher.publish(first);
      await em.flush();
      await publisher.publish(invalid);
    })).rejects.toBeInstanceOf(OutboxException);

    expect(await findEvent(first.id)).toEqual([]);
    expect(await findEvent(invalid.id)).toEqual([]);
    expect(await orm.em.execute('select id from outbox_test_aggregate where id = ?', [first.aggregateId]))
      .toEqual([]);
  });

  it('rejects a duplicate event ID without changing the committed event', async () => {
    const original = new TestEvent();

    await orm.em.transactional(async () => {
      await publisher.publish(original);
    });

    const duplicate = new TestEvent({
      id: original.id,
      payload: { label: 'replacement' }
    });

    await expect(orm.em.transactional(async (em) => {
      await em.execute('insert into outbox_test_aggregate (id) values (?)', [duplicate.aggregateId]);
      await publisher.publish(duplicate);
      await em.flush();
    })).rejects.toMatchObject({ code: '23505' });

    expect(await findEvent(original.id)).toEqual([{
      id: original.id,
      aggregateid: original.aggregateId,
      payload: original.payload
    }]);

    expect(await orm.em.execute('select id from outbox_test_aggregate where id = ?', [duplicate.aggregateId]))
      .toEqual([]);
  });

  it('rejects a duplicate event ID after the first event is flushed in the same transaction', async () => {
    const original = new TestEvent();
    const duplicate = new TestEvent({
      id: original.id,
      payload: { label: 'replacement' }
    });

    await expect(orm.em.transactional(async (em) => {
      await em.execute('insert into outbox_test_aggregate (id) values (?)', [original.aggregateId]);
      await publisher.publish(original);
      await em.flush();
      await publisher.publish(duplicate);
      await em.flush();
    })).rejects.toMatchObject({ code: '23505' });

    expect(await findEvent(original.id)).toEqual([]);
    expect(await orm.em.execute('select id from outbox_test_aggregate where id = ?', [original.aggregateId]))
      .toEqual([]);
  });

  it('rejects duplicate event IDs before either insert is flushed', async () => {
    const original = new TestEvent();

    const duplicate = new TestEvent({
      id: original.id,
      payload: { label: 'replacement' }
    });

    await expect(orm.em.transactional(async (em) => {
      await em.execute('insert into outbox_test_aggregate (id) values (?)', [original.aggregateId]);
      await publisher.publish(original);
      await publisher.publish(duplicate);
    })).rejects.toMatchObject({ code: '23505' });

    expect(await findEvent(original.id)).toEqual([]);
    expect(await orm.em.execute('select id from outbox_test_aggregate where id = ?', [original.aggregateId]))
      .toEqual([]);
  });

  it('rolls back a flushed event when a later business write violates a constraint', async () => {
    const event = new TestEvent();

    await expect(orm.em.transactional(async (em) => {
      await em.execute('insert into outbox_test_aggregate (id) values (?)', [event.aggregateId]);
      await publisher.publish(event);
      await em.flush();

      expect(await em.execute('select id from outbox_event where id = ?', [event.id]))
        .toEqual([{ id: event.id }]);

      await em.execute('insert into outbox_test_aggregate (id) values (?)', [event.aggregateId]);
    })).rejects.toMatchObject({ code: '23505' });

    expect(await findEvent(event.id)).toEqual([]);
    expect(await orm.em.execute('select id from outbox_test_aggregate where id = ?', [event.aggregateId]))
      .toEqual([]);
  });

  it('rolls back the business write when the outbox insert fails at commit', async () => {
    const event = new TestEvent({ id: 'invalid-uuid' });

    await expect(orm.em.transactional(async (em) => {
      await em.execute('insert into outbox_test_aggregate (id) values (?)', [event.aggregateId]);
      await publisher.publish(event);
    })).rejects.toMatchObject({ code: '22P02' });

    expect(await orm.em.execute('select id from outbox_event where aggregateid = ?', [event.aggregateId]))
      .toEqual([]);
    expect(await orm.em.execute('select id from outbox_test_aggregate where id = ?', [event.aggregateId]))
      .toEqual([]);
  });

  it('isolates concurrent transactions when one commits and the other rolls back', async () => {
    const committed = new TestEvent();
    const rolledBack = new TestEvent();
    const firstStaged = createGate();
    const secondStaged = createGate();

    const results = await Promise.allSettled([
      orm.em.transactional(async (em) => {
        try {
          await em.execute('insert into outbox_test_aggregate (id) values (?)', [committed.aggregateId]);
          await publisher.publish(committed);
          await em.flush();
          firstStaged.open();
          await secondStaged.promise;
        } finally {
          firstStaged.open();
        }
      }),
      orm.em.transactional(async (em) => {
        try {
          await firstStaged.promise;

          expect(await em.execute('select id from outbox_event where id = ?', [committed.id]))
            .toEqual([]);

          await em.execute('insert into outbox_test_aggregate (id) values (?)', [rolledBack.aggregateId]);
          await publisher.publish(rolledBack);
          await em.flush();
          throw new Error('Abort the concurrent transaction');
        } finally {
          secondStaged.open();
        }
      })
    ]);

    expect(results[0].status).toBe('fulfilled');
    expect(results[1]).toMatchObject({
      status: 'rejected',
      reason: new Error('Abort the concurrent transaction')
    });

    expect(await findEvent(committed.id)).toHaveLength(1);
    expect(await findEvent(rolledBack.id)).toEqual([]);
    expect(await orm.em.execute('select id from outbox_test_aggregate where id in (?, ?)', [
      committed.aggregateId,
      rolledBack.aggregateId
    ])).toEqual([{ id: committed.aggregateId }]);
  });

  it('snapshots nested payload values and the occurrence time before later mutation', async () => {
    const payload = {
      nested: { label: 'original' },
      items: [{ count: 1 }]
    };

    const occurredAt = new Date('2026-01-01T12:00:00.000Z');

    const event = new TestEvent({
      payload,
      occurredAt
    });

    await orm.em.transactional(async () => {
      await publisher.publish(event);
      payload.nested.label = 'changed';
      payload.items[0].count = 2;
      payload.items.push({ count: 3 });
      occurredAt.setUTCFullYear(2030);
    });

    expect(await findEvent(event.id)).toEqual([{
      id: event.id,
      aggregateid: event.aggregateId,
      payload: {
        nested: { label: 'original' },
        items: [{ count: 1 }]
      }
    }]);

    expect(await orm.em.execute('select occurred_at = ?::timestamptz as preserved from outbox_event where id = ?', [
      '2026-01-01T12:00:00.000Z',
      event.id
    ])).toEqual([{ preserved: true }]);
  });

  it('preserves the occurrence time when it changes while publication is pending', async () => {
    const occurredAt = new Date('2026-01-01T12:00:00.000Z');
    const event = new TestEvent({ occurredAt });

    await orm.em.transactional(async () => {
      const publication = publisher.publish(event);
      occurredAt.setUTCFullYear(2030);
      await publication;
    });

    expect(await orm.em.execute('select occurred_at = ?::timestamptz as preserved from outbox_event where id = ?', [
      '2026-01-01T12:00:00.000Z',
      event.id
    ])).toEqual([{ preserved: true }]);
  });

  const invalidEvents: Array<InvalidEventCase> = [
    {
      scenario: 'a topic separator in the aggregate type',
      input: { aggregateType: 'invalid.topic' }
    },
    {
      scenario: 'an empty aggregate type',
      input: { aggregateType: '' }
    },
    {
      scenario: 'an aggregate type longer than 236 characters',
      input: { aggregateType: 'a'.repeat(237) }
    },
    {
      scenario: 'an empty aggregate ID',
      input: { aggregateId: '' }
    },
    {
      scenario: 'an aggregate ID longer than 255 characters',
      input: { aggregateId: 'a'.repeat(256) }
    },
    {
      scenario: 'an empty event type',
      input: { type: '' }
    },
    {
      scenario: 'an event type longer than 255 characters',
      input: { type: 'a'.repeat(256) }
    },
    {
      scenario: 'a zero version',
      input: { version: 0 }
    },
    {
      scenario: 'a negative version',
      input: { version: -1 }
    },
    {
      scenario: 'a fractional version',
      input: { version: 1.5 }
    },
    {
      scenario: 'an overflowing integer version',
      input: { version: 2_147_483_648 }
    },
    {
      scenario: 'a nonfinite version',
      input: { version: Number.NaN }
    }
  ];

  it.each(invalidEvents)('rejects $scenario', async (input) => {
    const event = new TestEvent(input.input);

    await expect(orm.em.transactional(async () => {
      await publisher.publish(event);
    })).rejects.toThrow('Event routing metadata or version is invalid.');

    expect(await findEvent(event.id)).toEqual([]);
  });

  it('accepts maximum routing lengths and the maximum PostgreSQL integer version', async () => {
    const event = new TestEvent({
      aggregateType: 'a'.repeat(236),
      aggregateId: 'a'.repeat(255),
      type: 'a'.repeat(255),
      version: 2_147_483_647,
      payload: {}
    });

    await orm.em.transactional(async () => {
      await publisher.publish(event);
    });

    expect(await findEvent(event.id)).toEqual([{
      id: event.id,
      aggregateid: event.aggregateId,
      payload: {}
    }]);

    expect(await orm.em.execute('select aggregatetype, type, version from outbox_event where id = ?', [event.id]))
      .toEqual([{
        aggregatetype: event.aggregateType,
        type: event.type,
        version: event.version
      }]);
  });

  const invalidPayloads: Array<InvalidPayloadCase> = [
    {
      scenario: 'a top-level Map',
      buildPayload: () => new Map([['label', 'original']])
    },
    {
      scenario: 'a top-level Set',
      buildPayload: () => new Set(['original'])
    },
    {
      scenario: 'a nested Map',
      buildPayload: () => ({ nested: { values: new Map([['label', 'original']]) } })
    },
    {
      scenario: 'a Set inside an array',
      buildPayload: () => ({ items: [new Set(['original'])] })
    },
    {
      scenario: 'NaN',
      buildPayload: () => ({ nested: { count: Number.NaN } })
    },
    {
      scenario: 'positive infinity',
      buildPayload: () => ({ count: Number.POSITIVE_INFINITY })
    },
    {
      scenario: 'negative infinity',
      buildPayload: () => ({ count: Number.NEGATIVE_INFINITY })
    },
    {
      scenario: 'BigInt',
      buildPayload: () => ({ nested: { count: 1n } })
    },
    {
      scenario: 'a function',
      buildPayload: () => ({ nested: { value: () => 'ignored' } })
    },
    {
      scenario: 'a symbol',
      buildPayload: () => ({ nested: { value: Symbol('ignored') } })
    },
    {
      scenario: 'an undefined property',
      buildPayload: () => {
        const source: { value?: string } = {};

        return { nested: { value: source.value } };
      }
    },
    {
      scenario: 'a circular reference',
      buildPayload: () => {
        const payload: CircularPayload = {};
        payload.self = payload;
        return payload;
      }
    },
    {
      scenario: 'a top-level array',
      buildPayload: () => []
    },
    {
      scenario: 'a null JSON result',
      buildPayload: () => ({ toJSON: () => null })
    },
    {
      scenario: 'a primitive JSON result',
      buildPayload: () => ({ toJSON: () => 'value' })
    },
    {
      scenario: 'a throwing serializer',
      buildPayload: () => ({
        toJSON: () => {
          throw new Error('Serializer failed');
        }
      })
    }
  ];

  it.each(invalidPayloads)('rejects a payload containing $scenario and rolls back the business write', async (input) => {
    const event = new TestEvent({ payload: input.buildPayload() });

    await expect(orm.em.transactional(async (em) => {
      await em.execute('insert into outbox_test_aggregate (id) values (?)', [event.aggregateId]);
      await publisher.publish(event);
    })).rejects.toMatchObject({
      code: 'OUTBOX_PUBLICATION_FAILED',
      cause: expect.any(Error)
    });

    expect(await findEvent(event.id)).toEqual([]);
    expect(await orm.em.execute('select id from outbox_test_aggregate where id = ?', [event.aggregateId]))
      .toEqual([]);
  });

  it('preserves the PostgreSQL JSON error and rolls back a payload containing a null character', async () => {
    const event = new TestEvent({ payload: { text: '\u0000' } });

    await expect(orm.em.transactional(async (em) => {
      await em.execute('insert into outbox_test_aggregate (id) values (?)', [event.aggregateId]);
      await publisher.publish(event);
    })).rejects.toMatchObject({
      code: 'OUTBOX_PUBLICATION_FAILED',
      cause: expect.objectContaining({ code: '22P05' })
    });

    expect(await findEvent(event.id)).toEqual([]);
    expect(await orm.em.execute('select id from outbox_test_aggregate where id = ?', [event.aggregateId]))
      .toEqual([]);
  });

  const sizeBoundaries = [
    {
      scenario: 'one byte below the limit',
      difference: -1
    },
    {
      scenario: 'exactly at the limit',
      difference: 0
    },
    {
      scenario: 'one byte above the limit',
      difference: 1
    }
  ];

  it.each(sizeBoundaries)('enforces the JSONB size boundary $scenario', async (input) => {
    const text = '"\\\n';
    const [base] = await orm.em.execute<Array<PayloadSize>>(
      'select octet_length(?::jsonb::text) as bytes',
      [JSON.stringify({ text })]
    );

    const payload = { text: text + 'x'.repeat(maxPayloadBytes + input.difference - base.bytes) };

    const [size] = await orm.em.execute<Array<PayloadSize>>(
      'select octet_length(?::jsonb::text) as bytes',
      [JSON.stringify(payload)]
    );

    expect(size.bytes).toBe(maxPayloadBytes + input.difference);

    const event = new TestEvent({ payload });

    const publication = orm.em.transactional(async (em) => {
      await em.execute('insert into outbox_test_aggregate (id) values (?)', [event.aggregateId]);
      await publisher.publish(event);
    });

    if (input.difference > 0) {
      await expect(publication).rejects.toMatchObject({ code: 'OUTBOX_PUBLICATION_FAILED' });
      expect(await findEvent(event.id)).toEqual([]);
      expect(await orm.em.execute('select id from outbox_test_aggregate where id = ?', [event.aggregateId]))
        .toEqual([]);
      return;
    }

    await publication;

    expect(await findEvent(event.id)).toEqual([{
      id: event.id,
      aggregateid: event.aggregateId,
      payload
    }]);
    expect(await orm.em.execute('select id from outbox_test_aggregate where id = ?', [event.aggregateId]))
      .toEqual([{ id: event.aggregateId }]);
  });

  const oversizedCases: Array<OversizedPayloadCase> = [
    {
      scenario: 'a two-megabyte payload',
      payload: { text: 'x'.repeat(2_000_000) }
    },
    {
      scenario: 'a payload whose UTF-8 bytes exceed the configured limit',
      payload: { text: 'é'.repeat(maxPayloadBytes / 2) }
    },
    {
      scenario: 'a payload expanded beyond the limit by PostgreSQL JSONB formatting',
      payload: {
        values: Array.from({ length: Math.ceil(maxPayloadBytes / 300) }, () => 1e-300)
      }
    }
  ];

  it.each(oversizedCases)('rejects $scenario and rolls back the business write', async (input) => {
    const event = new TestEvent({ payload: input.payload });

    await expect(orm.em.transactional(async (em) => {
      await em.execute('insert into outbox_test_aggregate (id) values (?)', [event.aggregateId]);
      await publisher.publish(event);
    })).rejects.toMatchObject({
      code: 'OUTBOX_PUBLICATION_FAILED',
      cause: expect.objectContaining({
        message: `Event payload exceeds the configured limit of ${maxPayloadBytes} bytes.`
      })
    });

    expect(await findEvent(event.id)).toEqual([]);

    const aggregates = await orm.em.execute('select id from outbox_test_aggregate where id = ?', [event.aggregateId]);
    expect(aggregates).toEqual([]);
  });

  it('delivers an event at the payload limit after rejecting an oversized event', async () => {
    const rejected = new TestEvent({ payload: { text: 'x'.repeat(2_000_000) } });

    await expect(orm.em.transactional(async () => {
      await publisher.publish(rejected);
    })).rejects.toBeInstanceOf(OutboxException);

    expect(await findEvent(rejected.id)).toEqual([]);

    const event = new TestEvent({
      payload: { text: 'é'.repeat((maxPayloadBytes - Buffer.byteLength('{"text": ""}')) / 2) }
    });

    const expectedPayload = JSON.stringify(event.payload);
    const rolledBack = new TestEvent({ aggregateType: event.aggregateType });

    await expect(orm.em.transactional(async (em) => {
      await publisher.publish(rolledBack);
      await em.flush();
      throw new Error('Rolled back before the committed event');
    })).rejects.toThrow('Rolled back before the committed event');

    await orm.em.transactional(async () => {
      await publisher.publish(event);
    });

    const containerId = process.env.TEST_KAFKA_CONTAINER_ID;

    if (!containerId) {
      throw new Error('The Kafka test container was not started by global setup.');
    }

    const { stdout } = await execFileAsync('docker', [
      'exec', containerId, '/opt/kafka/bin/kafka-console-consumer.sh',
      '--bootstrap-server', 'kafka:29092',
      '--topic', `outbox.event.${event.aggregateType}`,
      '--from-beginning', '--max-messages', '1', '--timeout-ms', '30000',
      '--formatter-property', 'print.key=true',
      '--formatter-property', 'print.headers=true',
      '--formatter-property', 'key.separator=\t'
    ], { timeout: 45_000 });

    const [headers, key, value] = stdout
      .trim()
      .split('\t');

    expect(headers).toContain(`id:${event.id}`);
    expect(headers).toContain(`type:${event.type}`);
    expect(headers).toContain('version:1');
    const occurredAt = /(?:^|,)occurredAt:([^,]+)/.exec(headers)?.[1];
    expect(occurredAt).toBeDefined();
    expect(new Date(occurredAt ?? '').toISOString()).toBe(event.occurredAt.toISOString());
    expect(key).toBe(event.aggregateId);
    expect(JSON.parse(value)).toEqual(JSON.parse(expectedPayload));

    const response = await fetch(`${process.env.KAFKA_CONNECT_URL}/connectors/backend-outbox/status`);
    expect(response.ok).toBe(true);
    expect(await response.json()).toMatchObject({
      connector: { state: 'RUNNING' },
      tasks: [expect.objectContaining({ state: 'RUNNING' })]
    });
  }, 60_000);
});

describe('Outbox connector lifecycle (integration)', () => {
  const configuration: Record<string, string> = {
    'connector.class': 'io.debezium.connector.postgresql.PostgresConnector',
    'tasks.max': '1',
    'heartbeat.interval.ms': '10000'
  };

  const running: ConnectorStatus = {
    connector: { state: 'RUNNING' },
    tasks: [{
      id: 0,
      state: 'RUNNING'
    }]
  };

  async function withConnectorServer(
    handler: RequestListener,
    run: (options: ConnectorInitializationOptions, calls: Array<string>) => Promise<void>
  ): Promise<void> {
    const calls: Array<string> = [];

    await withConnectServer((request, response) => {
      calls.push(`${request.method} ${request.url}`);
      response.setHeader('Content-Type', 'application/json');
      handler(request, response);
    }, async (url) => {
      await run({
        connectUrl: new URL(url),
        connectorName: 'backend-outbox',
        configuration,
        timeoutMs: 2_000,
        pollIntervalMs: 5
      }, calls);
    });
  }

  it('checks an unchanged connector without updating or restarting it', async () => {
    await withConnectorServer((request, response) => {
      const body = request.url?.endsWith('/config')
        ? {
          ...configuration,
          name: 'backend-outbox'
        }
        : running;

      response.end(JSON.stringify(body));
    }, async (options, calls) => {
      await runOutboxConnector(options);

      expect(calls).toEqual([
        'GET /connectors/backend-outbox/config',
        'GET /connectors/backend-outbox/status'
      ]);
    });
  });

  it('waits for STOPPED and every old task before replacing and resuming', async () => {
    let updated = false;
    let stopRequested = false;
    let stopPolls = 0;
    let taskPolls = 0;
    let resumed = false;

    await withConnectorServer((request, response) => {
      if (request.method === 'GET' && request.url?.endsWith('/config')) {
        const body = updated
          ? configuration
          : {
            ...configuration,
            'heartbeat.interval.ms': '0'
          };

        response.end(JSON.stringify(body));
      } else if (request.url?.endsWith('/tasks/0/status')) {
        taskPolls += 1;

        response.end(JSON.stringify({
          id: 0,
          state: taskPolls === 1
            ? 'RUNNING'
            : 'UNASSIGNED'
        }));
      } else if (request.url?.endsWith('/tasks')) {
        response.end(JSON.stringify([{
          id: {
            connector: 'backend-outbox',
            task: 0
          },
          config: {}
        }]));
      } else if (request.url?.endsWith('/stop')) {
        stopRequested = true;

        response
          .writeHead(204)
          .end();
      } else if (request.method === 'PUT' && request.url?.endsWith('/config')) {
        expect(stopRequested).toBe(true);
        expect(taskPolls).toBeGreaterThanOrEqual(2);
        updated = true;
        response.end('{}');
      } else if (request.url?.endsWith('/resume')) {
        expect(updated).toBe(true);
        resumed = true;

        response
          .writeHead(202)
          .end();
      } else {
        stopPolls += 1;

        const body = resumed || stopPolls === 1
          ? running
          : {
            connector: { state: 'STOPPED' },
            tasks: []
          };

        response.end(JSON.stringify(body));
      }
    }, async (options, calls) => {
      await runOutboxConnector(options);
      expect(resumed).toBe(true);
      expect(calls.filter((call) => call.startsWith('PUT ') && call.endsWith('/config'))).toHaveLength(1);
    });
  });

  it('tolerates a stale FAILED task before the replacement runs', async () => {
    let created = false;
    let polls = 0;

    await withConnectorServer((request, response) => {
      if (request.method === 'GET' && request.url?.endsWith('/config')) {
        response.statusCode = created
          ? 200
          : 404;

        response.end(JSON.stringify(created
          ? configuration
          : {}));
      } else if (request.method === 'PUT') {
        created = true;
        response.end('{}');
      } else {
        polls += 1;

        const body = polls === 1
          ? {
            connector: { state: 'RUNNING' },
            tasks: [{
              id: 0,
              state: 'FAILED',
              trace: 'old failure'
            }]
          }
          : running;

        response.end(JSON.stringify(body));
      }
    }, async (options) => {
      await runOutboxConnector(options);
      expect(polls).toBe(2);
    });
  });

  it('waits for a nonempty task list and every task to run', async () => {
    let polls = 0;

    const statuses: Array<ConnectorStatus> = [
      {
        connector: { state: 'RUNNING' },
        tasks: []
      },
      {
        connector: { state: 'RUNNING' },
        tasks: [
          {
            id: 0,
            state: 'RUNNING'
          },
          {
            id: 1,
            state: 'UNASSIGNED'
          }
        ]
      },
      running
    ];

    await withConnectorServer((request, response) => {
      if (request.url?.endsWith('/config')) {
        response.end(JSON.stringify(configuration));
        return;
      }

      const status = statuses[Math.min(polls, statuses.length - 1)];
      polls += 1;
      response.end(JSON.stringify(status));
    }, async (options) => {
      await runOutboxConnector(options);
      expect(polls).toBe(3);
    });
  });

  it('rejects invalid configuration immediately', async () => {
    await withConnectorServer((request, response) => {
      response.statusCode = request.method === 'GET'
        ? 404
        : 400;

      response.end(JSON.stringify({ message: 'Invalid connector configuration' }));
    }, async (options, calls) => {
      await expect(runOutboxConnector(options)).rejects.toThrow(/configuration \(HTTP 400\).*Invalid connector configuration/);
      expect(calls).toHaveLength(2);
    });
  });

  it('waits until the deadline for persistent failure and reports its trace', async () => {
    let polls = 0;

    await withConnectorServer((request, response) => {
      if (request.url?.endsWith('/config')) {
        response.end(JSON.stringify(configuration));
        return;
      }

      polls += 1;

      response.end(JSON.stringify({
        connector: { state: 'RUNNING' },
        tasks: [{
          id: 0,
          state: 'FAILED',
          trace: 'permission denied for replication slot'
        }]
      }));
    }, async (options) => {
      await expect(runOutboxConnector({
        ...options,
        timeoutMs: 300
      })).rejects.toThrow(/Timed out.*permission denied for replication slot/s);

      expect(polls).toBeGreaterThan(1);
    });
  });

  it('preserves the failure trace when the final status request times out', async () => {
    let polls = 0;

    await withConnectorServer((request, response) => {
      if (request.url?.endsWith('/config')) {
        response.end(JSON.stringify(configuration));
        return;
      }

      polls += 1;

      if (polls === 1) {
        response.end(JSON.stringify({
          connector: { state: 'RUNNING' },
          tasks: [{
            id: 0,
            state: 'FAILED',
            trace: 'permission denied for replication slot'
          }]
        }));
      }
    }, async (options) => {
      await expect(runOutboxConnector({
        ...options,
        timeoutMs: 300
      })).rejects.toThrow(/Timed out.*permission denied for replication slot/s);

      expect(polls).toBe(2);
    });
  });

  it('stops an unchanged paused connector before resuming its tasks', async () => {
    let stopped = false;
    let resumed = false;

    await withConnectorServer((request, response) => {
      if (request.url?.endsWith('/config')) {
        response.end(JSON.stringify(configuration));
      } else if (request.url?.endsWith('/tasks')) {
        response.end(JSON.stringify([{
          id: { task: 0 },
          config: {}
        }]));
      } else if (request.url?.endsWith('/tasks/0/status')) {
        response.end(JSON.stringify({
          id: 0,
          state: 'UNASSIGNED'
        }));
      } else if (request.url?.endsWith('/stop')) {
        stopped = true;

        response
          .writeHead(204)
          .end();
      } else if (request.url?.endsWith('/resume')) {
        expect(stopped).toBe(true);
        resumed = true;

        response
          .writeHead(202)
          .end();
      } else {
        const body = resumed
          ? running
          : {
            connector: {
              state: stopped
                ? 'STOPPED'
                : 'PAUSED'
            },
            tasks: stopped
              ? []
              : [{
                id: 0,
                state: 'PAUSED'
              }]
          };

        response.end(JSON.stringify(body));
      }
    }, async (options, calls) => {
      await runOutboxConnector(options);
      expect(resumed).toBe(true);
      expect(calls).not.toContain('PUT /connectors/backend-outbox/config');
    });
  });

  const transientRegistrationResponses: Array<ConnectorResponseCase> = [
    { status: 408 },
    { status: 409 },
    { status: 429 },
    { status: 503 }
  ];

  it.each(transientRegistrationResponses)('retries registration after HTTP $status', async (input) => {
    let registered = false;
    let attempts = 0;

    await withConnectorServer((request, response) => {
      if (request.method === 'GET' && request.url?.endsWith('/config')) {
        response.statusCode = registered
          ? 200
          : 404;

        response.end(JSON.stringify(registered
          ? configuration
          : {}));
      } else if (request.method === 'PUT') {
        attempts += 1;
        registered = attempts > 1;

        response.statusCode = registered
          ? 200
          : input.status;

        response.end('{}');
      } else {
        response.end(JSON.stringify(running));
      }
    }, async (options) => {
      await runOutboxConnector(options);
      expect(attempts).toBe(2);
    });
  });

  const transientReadinessResponses: Array<ConnectorResponseCase> = [
    { status: 404 },
    ...transientRegistrationResponses
  ];

  it.each(transientReadinessResponses)('retries readiness after HTTP $status', async (input) => {
    let polls = 0;

    await withConnectorServer((request, response) => {
      if (request.url?.endsWith('/config')) {
        response.end(JSON.stringify(configuration));
        return;
      }

      polls += 1;

      response.statusCode = polls === 1
        ? input.status
        : 200;

      response.end(JSON.stringify(running));
    }, async (options) => {
      await runOutboxConnector(options);
      expect(polls).toBe(2);
    });
  });

  const rejectedReadinessResponses: Array<ConnectorResponseCase> = [
    { status: 401 },
    { status: 403 }
  ];

  it.each(rejectedReadinessResponses)('rejects readiness HTTP $status immediately', async (input) => {
    await withConnectorServer((request, response) => {
      response.statusCode = request.url?.endsWith('/config')
        ? 200
        : input.status;

      response.end(JSON.stringify(configuration));
    }, async (options, calls) => {
      await expect(runOutboxConnector(options)).rejects.toThrow(`status request (HTTP ${input.status})`);
      expect(calls).toHaveLength(2);
    });
  });
});

describe('Outbox initialization (e2e)', () => {
  it('stops and resumes an existing connector when its configuration changes', async () => {
    const url = process.env.KAFKA_CONNECT_URL;

    if (!url) {
      throw new Error('Kafka Connect must be started by global setup.');
    }

    const source = await fetch(`${url}/connectors/backend-outbox/config`, { signal: AbortSignal.timeout(5_000) });
    expect(source.ok).toBe(true);
    const original: unknown = await source.json();

    if (original === null || typeof original !== 'object' || Array.isArray(original)) {
      throw new Error('Kafka Connect returned an invalid connector configuration.');
    }

    try {
      const changed = await fetch(`${url}/connectors/backend-outbox/config`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...original,
          'heartbeat.interval.ms': '9000'
        }),
        signal: AbortSignal.timeout(5_000)
      });

      expect(changed.ok).toBe(true);

      await vi.waitFor(async () => {
        const response = await fetch(`${url}/connectors/backend-outbox/config`, { signal: AbortSignal.timeout(5_000) });
        expect(await response.json()).toMatchObject({ 'heartbeat.interval.ms': '9000' });
      }, { timeout: 10_000, interval: 200 });

      await initializeOutbox(url);
      const response = await fetch(`${url}/connectors/backend-outbox/tasks`, { signal: AbortSignal.timeout(5_000) });
      expect(response.ok).toBe(true);

      expect(await response.json()).toMatchObject([{
        config: { 'heartbeat.interval.ms': '10000' }
      }]);
    } finally {
      const restored = await fetch(`${url}/connectors/backend-outbox/config`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(original),
        signal: AbortSignal.timeout(5_000)
      });

      expect(restored.ok).toBe(true);

      const resumed = await fetch(`${url}/connectors/backend-outbox/resume`, {
        method: 'PUT',
        signal: AbortSignal.timeout(5_000)
      });

      expect(resumed.ok).toBe(true);
    }
  }, 40_000);

  it('bounds database lock waits during publication setup', async () => {
    await withInitializationDatabase(async (orm, databaseUrl) => {
      await orm.em.transactional(async (em) => {
        await em.execute('lock table public.outbox_event in access exclusive mode');

        await expect(initializeOutbox('http://127.0.0.1:1', { DATABASE_URL: databaseUrl })).rejects.toMatchObject({
          code: 1,
          killed: false,
          stderr: expect.stringContaining('canceling statement due to lock timeout')
        });
      });
    });
  }, 30_000);

  it('bounds database statement execution during publication setup', async () => {
    await withInitializationDatabase(async (orm, databaseUrl) => {
      await orm.em.execute(`
        create function outbox_test_slow_grant() returns event_trigger language plpgsql as $$
        begin
          perform pg_sleep(30);
        end
        $$;

        create event trigger outbox_test_slow_grant
          on ddl_command_start when tag in ('GRANT')
          execute function outbox_test_slow_grant();
      `);

      await expect(initializeOutbox('http://127.0.0.1:1', { DATABASE_URL: databaseUrl })).rejects.toMatchObject({
        code: 1,
        killed: false,
        stderr: expect.stringContaining('canceling statement due to statement timeout')
      });
    });
  }, 30_000);

  it('upgrades the publication and permits the replication account to update a single heartbeat row', async () => {
    await withInitializationDatabase(async (orm, databaseUrl) => {
      await orm.em.execute('create publication outbox_publication for table public.outbox_event');
      const submitted: Array<Record<string, string>> = [];

      await withConnectServer((request, response) => {
        response.setHeader('Content-Type', 'application/json');

        if (request.method === 'PUT') {
          let body = '';
          request.setEncoding('utf8');
          request.on('data', (chunk: string) => { body += chunk; });

          request.on('end', () => {
            const parsed: unknown = JSON.parse(body);

            if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
              response.writeHead(400).end();
              return;
            }

            const configuration: Record<string, string> = Object.fromEntries(
              Object.entries(parsed).map(([key, value]) => {
                if (typeof value !== 'string') {
                  throw new Error('Connector settings must be strings.');
                }

                return [key, value];
              })
            );

            submitted.push(configuration);
            response.end(JSON.stringify(configuration));
          });

          return;
        }

        if (request.url?.endsWith('/config')) {
          response.statusCode = submitted.length === 0
            ? 404
            : 200;

          response.end(JSON.stringify(submitted[0] ?? {}));
          return;
        }

        response.end(JSON.stringify({
          connector: { state: 'RUNNING' },
          tasks: [{ id: 0, state: 'RUNNING' }]
        }));
      }, async (url) => {
        await initializeOutbox(url, { DATABASE_URL: databaseUrl });
      });

      expect(submitted).toHaveLength(1);
      expect(submitted[0]['heartbeat.interval.ms']).toBe('10000');
      expect(submitted[0]['table.include.list']).toBe('public\\.outbox_event');

      expect(await orm.em.execute(`
        select tablename from pg_publication_tables
        where pubname = 'outbox_publication' order by tablename
      `)).toEqual([{ tablename: 'outbox_event' }, { tablename: 'outbox_heartbeat' }]);

      const replicationUrl = new URL(databaseUrl);
      replicationUrl.username = 'dev-only-debezium-user';
      replicationUrl.password = 'dev-only-debezium-password';

      const replication = await MikroORM.init({
        ...config,
        clientUrl: replicationUrl.href
      });

      try {
        await replication.em.execute(submitted[0]['heartbeat.action.query']);
        await replication.em.execute(submitted[0]['heartbeat.action.query']);
        expect(await replication.em.execute('select id from public.outbox_heartbeat')).toEqual([{ id: 1 }]);
      } finally {
        await replication.close();
      }
    });
  }, 30_000);
});

describe('Outbox relay recovery (e2e)', () => {
  let moduleRef: TestingModule;
  let orm: MikroORM;
  let publisher: OutboxService;
  let connectUrl: string;

  beforeAll(async () => {
    const url = process.env.KAFKA_CONNECT_URL;

    if (!url) {
      throw new Error('Kafka Connect must be started by global setup.');
    }

    connectUrl = url;

    moduleRef = await Test.createTestingModule({
      imports: [
        MikroOrmModule.forRoot({
          ...config,
          registerRequestContext: false
        }),
        OutboxModule
      ]
    }).compile();

    orm = moduleRef.get(MikroORM);
    publisher = moduleRef.get(OutboxService);
  });

  afterAll(async () => {
    await moduleRef?.close();
  });

  it('advances the replication slot while only unrelated tables receive writes', async () => {
    await vi.waitFor(async () => {
      expect(await orm.em.execute('select id from public.outbox_heartbeat')).toEqual([{ id: 1 }]);
    }, { timeout: 30_000, interval: 200 });

    const [heartbeat] = await orm.em.execute<Array<{ updated_at: Date }>>(
      'select updated_at from public.outbox_heartbeat where id = 1'
    );

    await orm.em.execute('create table outbox_test_idle (id uuid primary key)');

    try {
      await orm.em.execute('insert into outbox_test_idle (id) values (?)', [randomUUID()]);
      const [target] = await orm.em.execute<Array<{ lsn: string }>>('select pg_current_wal_lsn()::text as lsn');

      await vi.waitFor(async () => {
        const progress = await orm.em.execute(`
          select slot_name from pg_replication_slots
          where slot_name = 'backend_outbox' and active and confirmed_flush_lsn >= ?::pg_lsn
        `, [target.lsn]);

        expect(progress).toEqual([{ slot_name: 'backend_outbox' }]);

        expect(await orm.em.execute('select id from public.outbox_heartbeat where updated_at > ?', [heartbeat.updated_at]))
          .toEqual([{ id: 1 }]);
      }, { timeout: 30_000, interval: 200 });
    } finally {
      await orm.em.execute('drop table outbox_test_idle');
    }
  }, 65_000);

  async function request(path: string, options: RequestInit = {}): Promise<Response> {
    return fetch(new URL(path, connectUrl), {
      ...options,
      signal: AbortSignal.timeout(5_000)
    });
  }

  it('delivers an event committed while an isolated connector is stopped after it resumes', async () => {
    const suffix = randomUUID().replaceAll('-', '');
    const name = `outbox-recovery-${suffix}`;
    const slot = `recovery_${suffix}`;
    const source = await request('/connectors/backend-outbox/config');
    expect(source.ok).toBe(true);
    const original: unknown = await source.json();

    if (original === null || typeof original !== 'object' || Array.isArray(original)) {
      throw new Error('Kafka Connect returned an invalid connector configuration.');
    }

    const connectorConfig: Record<string, string> = Object.fromEntries(
      Object.entries(original).map(([key, value]) => {
        if (typeof value !== 'string') {
          throw new Error(`Connector configuration ${key} is not a string.`);
        }

        return [key, value];
      })
    );

    connectorConfig['name'] = name;
    connectorConfig['slot.name'] = slot;
    connectorConfig['slot.drop.on.stop'] = 'false';
    connectorConfig['snapshot.mode'] = 'no_data';
    connectorConfig['topic.prefix'] = name;
    connectorConfig['predicates.isOutbox.pattern'] = `${name}\\.public\\.outbox_event`;
    connectorConfig['transforms.outbox.route.topic.replacement'] = 'recovery.${routedByValue}';

    async function expectRunning(): Promise<void> {
      await vi.waitFor(async () => {
        const response = await request(`/connectors/${name}/status`);
        expect(response.ok).toBe(true);
        const status: unknown = await response.json();

        expect(status).toMatchObject({
          connector: { state: 'RUNNING' },
          tasks: [expect.objectContaining({ state: 'RUNNING' })]
        });
      }, { timeout: 30_000, interval: 200 });
    }

    try {
      const registration = await request(`/connectors/${name}/config`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(connectorConfig)
      });

      expect(registration.ok).toBe(true);
      await expectRunning();

      const warmup = new TestEvent();

      await orm.em.transactional(async () => {
        await publisher.publish(warmup);
      });

      const [warmupHeaders] = await consumeEvent(`recovery.${warmup.aggregateType}`);
      expect(warmupHeaders).toContain(`id:${warmup.id}`);

      const stopped = await request(`/connectors/${name}/stop`, { method: 'PUT' });
      expect(stopped.ok).toBe(true);

      await vi.waitFor(async () => {
        const response = await request(`/connectors/${name}/status`);
        const status: unknown = await response.json();
        expect(status).toMatchObject({ connector: { state: 'STOPPED' } });

        expect(await orm.em.execute('select active from pg_replication_slots where slot_name = ?', [slot]))
          .toEqual([{ active: false }]);
      }, { timeout: 30_000, interval: 200 });

      const pending = new TestEvent({
        occurredAt: new Date('2026-01-01T12:00:00.000Z'),
        version: 2,
        payload: { label: 'committed while stopped' }
      });

      await orm.em.transactional(async () => {
        await publisher.publish(pending);
      });

      expect(await orm.em.execute('select id from outbox_event where id = ?', [pending.id]))
        .toEqual([{ id: pending.id }]);

      const resumed = await request(`/connectors/${name}/resume`, { method: 'PUT' });
      expect(resumed.ok).toBe(true);
      await expectRunning();

      const [headers, key, value] = await consumeEvent(`recovery.${pending.aggregateType}`);
      expect(headers).toContain(`id:${pending.id}`);
      expect(headers).toContain(`type:${pending.type}`);
      expect(headers).toContain('version:2');
      const occurredAt = /(?:^|,)occurredAt:([^,]+)/.exec(headers)?.[1];
      expect(new Date(occurredAt ?? '').toISOString()).toBe(pending.occurredAt.toISOString());
      expect(key).toBe(pending.aggregateId);
      expect(JSON.parse(value)).toEqual(pending.payload);
    } finally {
      const removed = await request(`/connectors/${name}`, { method: 'DELETE' });
      expect([204, 404]).toContain(removed.status);

      await vi.waitFor(async () => {
        const active = await orm.em.execute('select slot_name from pg_replication_slots where slot_name = ? and active', [slot]);
        expect(active).toEqual([]);
      }, { timeout: 30_000, interval: 200 });

      await orm.em.execute('select pg_drop_replication_slot(slot_name) from pg_replication_slots where slot_name = ?', [slot]);
    }
  }, 120_000);
});
