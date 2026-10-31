import { Migration } from '@mikro-orm/migrations';

export class Migration20261006170005_users extends Migration {
  override name = 'Migration20261006170005_users';

  override up(): void | Promise<void> {
    this.addSql(
      `create table "user" ("id" uuid not null, "email" varchar(255) not null, "email_verified" boolean not null default false, "password_hash" text null, "name" varchar(255) null, "avatar_key" text null, "status" text not null default 'active', "disabled_by" text null, "disabled_at" timestamptz null, "role" text not null default 'user', "created_at" timestamptz not null, "updated_at" timestamptz not null, primary key ("id"));`,
    );
    this.addSql(
      `alter table "user" add constraint "user_email_unique" unique ("email");`,
    );
    this.addSql(
      `alter table "user" add constraint "user_email_check" check (email = lower(email));`,
    );
    this.addSql(
      `alter table "user" add constraint "user_status_check" check ("status" in ('active', 'disabled'));`,
    );

    this.addSql(
      `alter table "user" add constraint "user_disabled_by_check" check ("disabled_by" in ('self', 'admin'));`,
    );
    this.addSql(
      `alter table "user" add constraint "user_status_disabled_by_check" check ((status = 'active' and disabled_by is null and disabled_at is null) or (status = 'disabled' and disabled_by is not null));`,
    );

    this.addSql(
      `alter table "user" add constraint "user_role_check" check ("role" in ('user', 'admin'));`,
    );

    this.addSql(
      `create table "user_identity" ("id" uuid not null, "user_id" uuid not null, "provider" varchar(255) not null, "subject" varchar(255) not null, "created_at" timestamptz not null, primary key ("id"));`,
    );
    this.addSql(
      `create index "user_identity_user_id_index" on "user_identity" ("user_id");`,
    );
    this.addSql(
      `alter table "user_identity" add constraint "user_identity_provider_subject_unique" unique ("provider", "subject");`,
    );

    this.addSql(
      `alter table "user_identity" add constraint "user_identity_user_id_foreign" foreign key ("user_id") references "user" ("id") on delete cascade;`,
    );
  }

  override down(): void {
    this.addSql('drop table if exists "user_identity";');
    this.addSql('drop table if exists "user";');
  }
}
