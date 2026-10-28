import { Migration } from '@mikro-orm/migrations';

export class Migration20261027120000_outbox_heartbeat extends Migration {
  override async up(): Promise<void> {
    this.addSql(`
      create table "outbox_heartbeat" (
        "id" integer not null,
        "updated_at" timestamptz not null,
        constraint "outbox_heartbeat_pkey" primary key ("id")
      );
    `);
  }

  override async down(): Promise<void> {
    this.addSql('drop table if exists "outbox_heartbeat";');
  }
}
