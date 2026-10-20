import { randomUUID } from 'node:crypto';

import {
  Controller,
  Get,
  type INestApplication
} from '@nestjs/common';

import { Test } from '@nestjs/testing';
import { Can } from '@nestjs/authorization';
import request from 'supertest';
import { type App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';

@Controller('authentication-probe')
class AuthenticationProbeController {
  @Can.Anyone()
  @Get()
  read(): string {
    return 'Authenticated';
  }
}

describe('Authentication (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleRef = await Test
      .createTestingModule({
        imports: [AppModule],
        controllers: [AuthenticationProbeController]
      })
      .compile();

    app = moduleRef.createNestApplication();
    await configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('protects routes by default when no credential provider is configured', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/authentication-probe')
      .expect(401)
      .expect(({ body }) => {
        expect(body).toMatchObject({
          statusCode: 401,
          errorCode: 'missing_credentials'
        });
      });
  });

  it('does not authenticate the test-only user header in the production module', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/authentication-probe')
      .set('x-test-user-id', randomUUID())
      .expect(401)
      .expect(({ body }) => {
        expect(body).toMatchObject({
          statusCode: 401,
          errorCode: 'missing_credentials'
        });
      });
  });
});
