import { Test, TestingModule } from '@nestjs/testing';
import { type NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { AppModule } from './../src/app.module.js';
import { configureApp } from './../src/configure-app.js';

describe('AppController (e2e)', () => {
  let app: NestExpressApplication;

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await configureApp(app);
    await app.init();
  });

  it('/api/v1 (GET)', () => {
    return request(app.getHttpServer()).get('/api/v1').expect(200).expect('Hello World!');
  });

  it.each(['/api/v1/users/me', '/api/v1/admin/users'])(
    'does not serve the inactive users route %s',
    async (path) => {
      await request(app.getHttpServer()).get(path).expect(404);
    }
  );

  it('limits each client IP to 100 requests per minute on each endpoint', async () => {
    app.set('trust proxy', 'loopback');
    await app.listen(0, '127.0.0.1');
    const client = request(await app.getUrl());
    const firstIp = '192.0.2.1';
    vi.useFakeTimers({ toFake: ['Date'] });

    const requests = Array.from({ length: 100 }, () =>
      client
        .get('/api/v1')
        .set('X-Forwarded-For', firstIp)
        .expect(200)
        .expect('X-RateLimit-Reset', '60')
    );

    await Promise.all(requests);
    vi.setSystemTime(Date.now() + 30_000);

    await client
      .get('/api/v1')
      .set('X-Forwarded-For', firstIp)
      .expect(429)
      .expect('Retry-After', '30');

    await client
      .get('/api/v1')
      .set('X-Forwarded-For', '192.0.2.2')
      .expect(200);

    await client
      .get('/api/v1/health/live')
      .set('X-Forwarded-For', firstIp)
      .expect(200);

    vi.setSystemTime(Date.now() + 30_000);

    await client
      .get('/api/v1')
      .set('X-Forwarded-For', firstIp)
      .expect(200);
  });

  afterEach(async () => {
    vi.useRealTimers();
    await app.close();
  });
});
