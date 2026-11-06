import {
  BullModule,
  getQueueToken,
  Processor,
  WorkerHost
} from '@nestjs/bullmq';

import {
  Job,
  Queue,
  QueueEvents
} from 'bullmq';

import {
  Test,
  type TestingModule
} from '@nestjs/testing';

import { randomUUID } from 'node:crypto';
import bullmqConfig from '../src/infrastructure/bullmq/bullmq.config.js';

const queueName = `setup-test-${randomUUID()}`;

@Processor(queueName)
class ProbeWorker extends WorkerHost {
  async process(job: Job<{ value: string }, string>): Promise<string> {
    if (job.attemptsMade === 0) {
      throw new Error('Intentional transient failure');
    }

    return job.data.value;
  }
}

describe('BullMQ Redis infrastructure (e2e)', () => {
  let producer: TestingModule;
  let consumer: TestingModule | null = null;
  let queue: Queue;
  let events: QueueEvents;

  beforeAll(async () => {
    producer = await Test.createTestingModule({
      imports: [
        BullModule.forRootAsync(bullmqConfig.asProvider()),
        BullModule.registerQueue({ name: queueName })
      ]
    }).compile();

    await producer.init();
    queue = producer.get(getQueueToken(queueName));
    await queue.waitUntilReady();

    events = new QueueEvents(queueName, {
      connection: { ...queue.opts.connection, maxRetriesPerRequest: null },
      prefix: queue.opts.prefix
    });

    await events.waitUntilReady();
  });

  afterAll(async () => {
    await consumer?.close();
    await events?.close();

    if (queue) {
      await queue.obliterate();
    }

    await producer?.close();
  });

  it('persists jobs before a worker starts, then retries and completes through Nest', async () => {
    const job = await queue.add('probe', { value: 'processed' }, {
      attempts: 2,
      backoff: { type: 'fixed', delay: 10 }
    });

    expect(await job.getState()).toBe('waiting');
    expect((await queue.getJob(job.id ?? 'missing'))?.data).toEqual({ value: 'processed' });

    consumer = await Test.createTestingModule({
      imports: [
        BullModule.forRootAsync(bullmqConfig.asProvider()),
        BullModule.registerQueue({
          name: queueName,
          connection: {
            ...queue.opts.connection,
            maxRetriesPerRequest: null
          }
        })
      ],
      providers: [ProbeWorker]
    }).compile();

    await consumer.init();
    expect(await job.waitUntilFinished(events, 10000)).toBe('processed');
    expect((await queue.getJob(job.id ?? 'missing'))?.attemptsMade).toBe(2);
    expect(await job.getState()).toBe('completed');
  }, 15000);
});
