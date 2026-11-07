# Kafka and Debezium

Run the commands in this guide from the project root.

Compose runs Kafka and a Kafka Connect worker with Debezium installed. PostgreSQL
starts with logical replication enabled (`wal_level=logical`) and a 1 GB limit on
WAL retained by replication slots (`max_slot_wal_keep_size=1GB`). Applying these
settings to an existing stack briefly restarts PostgreSQL while preserving its
volume.

`scripts/bootstrap.mjs` builds the project, then runs the remaining `.mjs` files
in `scripts/init/` sequentially in filename order, stopping if a step fails.
Use a three-digit numeric prefix (`001.database.mjs`, `010.debezium.mjs`,
`015.outbox.mjs`, `050.storage.mjs`) to define their order and leave room for additional steps.
`050.storage.mjs` handles [S3 resource setup](storage.md) after outbox initialization. After
`001.database.mjs` finishes migrations and seeding, `010.debezium.mjs` creates a
dedicated replication login if missing. It grants the login access to the database
and the `public` schema.
This happens automatically during `npm run start:dev`, works with existing
databases, and is safe to repeat. The script closes its own database connection
when done.

To repeat replication setup after building the project and initializing the
database, run:

```bash
node --env-file-if-exists=.env ./scripts/init/010.debezium.mjs
```

Bootstrap and individual initialization scripts require `NODE_ENV=development`
in the environment or local `.env`. Other values, including an unset `NODE_ENV`,
are rejected before loading application configuration or connecting to resources.
E2E fixtures set development mode only for initializer subprocesses against their
isolated services.

| Client | Kafka bootstrap address |
| --- | --- |
| Application running on the host | `localhost:9092` |
| Services on the Compose network | `kafka:29092` |

Kafka Connect's management API is available at `http://localhost:8083`. Check the
worker and installed connectors with:

```bash
docker compose ps
curl --fail --silent http://localhost:8083/connector-plugins
curl --fail --silent 'http://localhost:8083/connectors?expand=status'
```

The setup provides the worker and database replication prerequisites. No connector
configuration is supplied or registered automatically, and initialization does
not create a publication or replication slot, or start event capture. A healthy
Kafka Connect worker confirms that its management API responds, not that data is
being captured.

Inspect worker startup and connection failures with:

```bash
docker compose logs --tail=100 kafka-connect
```

Connect uses the `backend-connect-configs`, `backend-connect-offsets`, and
`backend-connect-status` internal topics on the persistent Kafka volume.
The replication login persists on the PostgreSQL volume.

This local stack uses development credentials, plaintext connections and one
broker with replication factor one. Connect's management port is bound to
localhost.

See the [Debezium PostgreSQL connector](https://debezium.io/documentation/reference/stable/connectors/postgresql.html)
and [Kafka Connect image](https://github.com/debezium/container-images/blob/main/connect/3.7/README.md)
documentation.
