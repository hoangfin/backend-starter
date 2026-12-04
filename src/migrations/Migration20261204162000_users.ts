import { Migration } from '@mikro-orm/migrations';

export class Migration20261204162000_users extends Migration {
  override async up(): Promise<void> {
    if (await this.hasOriginalUsersMigration()) {
      this.upgradeExistingUsers();
      return;
    }

    this.addSql(`
      create table "user" (
        "id" uuid not null primary key,
        "email" varchar(255) not null,
        "email_verified" boolean not null default false,
        "password_hash" text,
        "name" varchar(255),
        "avatar_key" text,
        "status" text not null default 'active',
        "disabled_by" text,
        "disabled_at" timestamptz,
        "role" text not null default 'user',
        "created_at" timestamptz not null,
        "updated_at" timestamptz not null,
        constraint "user_email_unique" unique ("email"),
        constraint "user_email_check" check (email = lower(email)),
        constraint "user_status_check" check ("status" in ('active', 'disabled')),
        constraint "user_disabled_by_check" check ("disabled_by" in ('self', 'admin')),
        constraint "user_status_disabled_by_check"
          check ((status = 'active' and disabled_by is null and disabled_at is null)
            or (status = 'disabled' and disabled_by is not null)),
        constraint "user_role_check" check ("role" in ('user', 'admin'))
      );
    `);

    this.addSql(`
      create table "user_identity" (
        "id" uuid not null primary key,
        "user_id" uuid not null,
        "provider" varchar(255) not null,
        "subject" varchar(255) not null,
        "created_at" timestamptz not null,
        constraint "user_identity_provider_subject_unique" unique ("provider", "subject"),
        constraint "user_identity_user_id_foreign" foreign key ("user_id") references "user" ("id") on delete cascade
      );
    `);

    this.addSql('create index "user_identity_user_id_index" on "user_identity" ("user_id");');
  }

  override async down(): Promise<void> {
    // Keep tables that were created by the original migration.
    if (await this.hasOriginalUsersMigration()) {
      return;
    }

    this.addSql('drop table if exists "user_identity";');
    this.addSql('drop table if exists "user";');
  }

  private async hasOriginalUsersMigration(): Promise<boolean> {
    const [result] = await this.execute(`
      select exists (
        select 1 from "mikro_orm_migrations"
        where "name" in (
          'Migration20261006170005_users',
          'Migration20261006170005_users.js',
          'Migration20261006170005_users.ts'
        )
      ) as applied;
    `);

    return result?.applied === true;
  }

  private upgradeExistingUsers(): void {
    this.addSql(`
      alter table "user"
        add column if not exists "disabled_by" text,
        add column if not exists "disabled_at" timestamptz;
    `);

    this.addSql(`
      update "user" set "disabled_by" = 'admin'
      where "status" = 'disabled' and "disabled_by" is null;
    `);

    this.addSql(`
      do $$
      begin
        if not exists (
          select 1 from pg_constraint
          where conrelid = '"user"'::regclass and conname = 'user_disabled_by_check'
        ) then
          alter table "user" add constraint "user_disabled_by_check"
            check ("disabled_by" in ('self', 'admin'));
        end if;

        if not exists (
          select 1 from pg_constraint
          where conrelid = '"user"'::regclass and conname = 'user_status_disabled_by_check'
        ) then
          alter table "user" add constraint "user_status_disabled_by_check"
            check ((status = 'active' and disabled_by is null and disabled_at is null)
              or (status = 'disabled' and disabled_by is not null));
        end if;
      end;
      $$;
    `);
  }
}
