import { setTimeout } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.env.NODE_ENV !== 'development') {
    throw new Error('Initialization requires NODE_ENV=development.');
  }

  const { MikroORM } = await import('@mikro-orm/postgresql');
  const { default: config } = await import('../../dist/mikro-orm.config.js');

  const connectUrl = new URL(process.env.KAFKA_CONNECT_URL ?? 'http://localhost:8083');
  const connectorName = 'backend-outbox';

  const orm = await MikroORM.init({
    ...config,
    preferTs: false,
    driverOptions: {
      ...config.driverOptions,
      connectionTimeoutMillis: 5_000,
      statement_timeout: 10_000,
      lock_timeout: 5_000
    }
  });

  let databaseName;

  try {
    console.log('Preparing the development outbox publication...');

    const connection = orm.em.getConnection();
    const [database] = await connection.execute('select current_database() as name');
    databaseName = database.name;

    await connection.execute(`
      GRANT SELECT ON TABLE public.outbox_event TO "dev-only-debezium-user";
      GRANT SELECT, INSERT, UPDATE ON TABLE public.outbox_heartbeat TO "dev-only-debezium-user";

      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'outbox_publication') THEN
          CREATE PUBLICATION outbox_publication FOR TABLE public.outbox_event, public.outbox_heartbeat;
        END IF;

        IF NOT EXISTS (
          SELECT 1 FROM pg_publication_tables
          WHERE pubname = 'outbox_publication' AND schemaname = 'public' AND tablename = 'outbox_event'
        ) THEN
          ALTER PUBLICATION outbox_publication ADD TABLE public.outbox_event;
        END IF;

        IF NOT EXISTS (
          SELECT 1 FROM pg_publication_tables
          WHERE pubname = 'outbox_publication' AND schemaname = 'public' AND tablename = 'outbox_heartbeat'
        ) THEN
          ALTER PUBLICATION outbox_publication ADD TABLE public.outbox_heartbeat;
        END IF;
      END
      $$;
    `);
  } finally {
    await orm.close();
  }

  const connectorConfig = {
    'connector.class': 'io.debezium.connector.postgresql.PostgresConnector',
    'tasks.max': '1',
    'database.hostname': 'postgres',
    'database.port': '5432',
    'database.user': 'dev-only-debezium-user',
    'database.password': 'dev-only-debezium-password',
    'database.dbname': databaseName,
    'topic.prefix': 'backend',
    'plugin.name': 'pgoutput',
    'slot.name': 'backend_outbox',
    'publication.name': 'outbox_publication',
    'publication.autocreate.mode': 'disabled',
    'table.include.list': 'public\\.outbox_event',
    'snapshot.mode': 'initial',
    'heartbeat.interval.ms': '10000',
    'heartbeat.action.query': 'INSERT INTO public.outbox_heartbeat (id, updated_at) VALUES (1, now()) ON CONFLICT (id) DO UPDATE SET updated_at = EXCLUDED.updated_at',
    'tombstones.on.delete': 'false',
    'key.converter': 'org.apache.kafka.connect.storage.StringConverter',
    'value.converter': 'org.apache.kafka.connect.storage.StringConverter',
    'transforms': 'outbox',
    'transforms.outbox.type': 'io.debezium.transforms.outbox.EventRouter',
    'transforms.outbox.predicate': 'isOutbox',
    'transforms.outbox.table.op.invalid.behavior': 'fatal',
    'transforms.outbox.table.fields.additional.placement': 'type:header:type,version:header:version,occurred_at:header:occurredAt',
    'predicates': 'isOutbox',
    'predicates.isOutbox.type': 'org.apache.kafka.connect.transforms.predicates.TopicNameMatches',
    'predicates.isOutbox.pattern': 'backend\\.public\\.outbox_event'
  };

  console.log('Registering the development outbox connector...');

  await ensureOutboxConnector({
    connectUrl,
    connectorName,
    configuration: connectorConfig
  });

  console.log('Development outbox connector and task are running.');
}

export async function ensureOutboxConnector({ connectUrl, connectorName, configuration, timeoutMs = 60_000, pollIntervalMs = 1_000 }) {
  const basePath = `/connectors/${encodeURIComponent(connectorName)}`;
  const deadline = Date.now() + timeoutMs;
  let lastError;

  function timedOut() {
    return new Error(`Timed out waiting for the outbox connector.${lastError ? ` ${lastError.message}` : ''}`, { cause: lastError });
  }

  async function pause() {
    if (Date.now() >= deadline) {
      throw timedOut();
    }

    await setTimeout(Math.min(pollIntervalMs, deadline - Date.now()));
  }

  async function request(path, options = {}, allowMissing = false) {
    if (Date.now() >= deadline) {
      throw timedOut();
    }

    try {
      const response = await fetch(new URL(`${basePath}${path}`, connectUrl), {
        ...options,
        signal: AbortSignal.timeout(Math.min(5_000, Math.max(1, deadline - Date.now())))
      });

      const body = await response.text();

      if (allowMissing && response.status === 404) {
        return null;
      }

      if (response.ok) {
        return body.length > 0 ? JSON.parse(body) : null;
      }

      const operation = path.endsWith('/status') ? 'status request' : 'configuration';
      const error = new Error(`Kafka Connect rejected the outbox ${operation} (HTTP ${response.status}): ${body}`);

      if (![404, 408, 409, 429].includes(response.status) && response.status < 500) {
        throw error;
      }

      lastError = error;
    } catch (error) {
      if (!(error instanceof TypeError) && error.name !== 'TimeoutError') {
        throw error;
      }

      if (Date.now() >= deadline && lastError) {
        throw timedOut();
      }

      lastError = error;
    }

    await pause();
    return request(path, options, allowMissing);
  }

  async function waitFor(condition) {
    if (Date.now() >= deadline) {
      throw timedOut();
    }

    if (await condition()) {
      return;
    }

    await pause();
    return waitFor(condition);
  }

  function matches(actual) {
    if (actual === null || typeof actual !== 'object' || Array.isArray(actual)) {
      return false;
    }

    const keys = Object.keys(actual).filter(key => key !== 'name');
    return keys.length === Object.keys(configuration).length && keys.every(key => actual[key] === configuration[key]);
  }

  async function readStatus() {
    const status = await request('/status');

    if (typeof status?.connector?.state !== 'string' || !Array.isArray(status.tasks)) {
      throw new Error('Kafka Connect returned an invalid outbox status.');
    }

    return status;
  }

  async function waitUntilRunning(resumeStopped) {
    let resumed = false;

    await waitFor(async () => {
      const status = await readStatus();

      const failed = [status.connector, ...status.tasks]
        .filter(instance => instance.state === 'FAILED');

      if (failed.length > 0) {
        lastError = new Error(`The outbox connector failed: ${failed.map(instance => instance.trace ?? 'No failure trace was supplied.').join('\n')}`);
      }

      if (resumeStopped && !resumed && ['STOPPED', 'PAUSED'].includes(status.connector.state)) {
        await stopPreviousInstance();
        await request('/resume', { method: 'PUT' });
        resumed = true;
        return false;
      }

      return status.connector.state === 'RUNNING' && status.tasks.length > 0 && status.tasks.every(task => task.state === 'RUNNING');
    });
  }

  async function stopPreviousInstance() {
    const tasks = await request('/tasks');

    if (!Array.isArray(tasks) || tasks.some(task => !Number.isInteger(task.id?.task))) {
      throw new Error('Kafka Connect returned an invalid outbox task list.');
    }

    const taskIds = [...new Set([0, ...tasks.map(task => task.id.task)])];
    await request('/stop', { method: 'PUT' });

    await waitFor(async () => {
      const status = await readStatus();

      if (status.connector.state !== 'STOPPED' || status.tasks.length !== 0) {
        return false;
      }

      // An empty task list alone can hide stale RUNNING records for the old task IDs.
      const states = await Promise.all(taskIds.map(id => request(`/tasks/${id}/status`, {}, true)));
      return states.every(task => task === null || ['UNASSIGNED', 'FAILED', 'DESTROYED'].includes(task.state));
    });
  }

  const existing = await request('/config', {}, true);

  if (matches(existing)) {
    await waitUntilRunning(true);
    return;
  }

  if (existing !== null) {
    await stopPreviousInstance();
  }

  await request('/config', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(configuration)
  });

  await waitFor(async () => matches(await request('/config')));

  if (existing !== null) {
    await request('/resume', { method: 'PUT' });
  }

  await waitUntilRunning(false);
}
