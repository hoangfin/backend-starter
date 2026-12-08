import { Seeder } from '@mikro-orm/seeder';

export class DatabaseSeeder extends Seeder {
  override run(): Promise<void> {
    return Promise.resolve();
  }
}
