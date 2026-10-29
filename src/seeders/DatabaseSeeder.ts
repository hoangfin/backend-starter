import { type EntityManager } from '@mikro-orm/postgresql';
import { Seeder } from '@mikro-orm/seeder';
import { UsersSeeder } from './UsersSeeder.js';

export class DatabaseSeeder extends Seeder {
  override run(em: EntityManager): Promise<void> {
    return this.call(em, [UsersSeeder]);
  }
}
