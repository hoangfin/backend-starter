import { Migration } from '@mikro-orm/migrations';

export class Migration20261025120000_outbox extends Migration {
  override async up(): Promise<void> {
    this.addSql(`
      create table "outbox_event" (
        "id" uuid not null,
        "aggregatetype" varchar(255) not null,
        "aggregateid" varchar(255) not null,
        "type" varchar(255) not null,
        "payload" jsonb not null,
        "version" integer not null,
        "occurred_at" timestamptz not null,
        constraint "outbox_event_pkey" primary key ("id")
      );
    `);
  }

  override async down(): Promise<void> {
    this.addSql('drop table if exists "outbox_event";');
  }
}
