import {
  Controller,
  type ExecutionContext,
  Get,
  Injectable,
  type INestApplication,
  Module
} from '@nestjs/common';

import {
  Authenticate,
  AuthenticationProvider,
  AuthenticationRegistry,
  type AuthenticationResult,
  CurrentUser
} from '@nestjs/authentication';

import {
  AuthorizationService,
  Can,
  Policy
} from '@nestjs/authorization';

import { Test } from '@nestjs/testing';
import request from 'supertest';
import { type App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { type AuthenticatedUser } from '../src/common/interfaces/authenticated-user.interface.js';
import { configureApp } from '../src/configure-app.js';

@Injectable()
class TestAuthProvider extends AuthenticationProvider<AuthenticatedUser> {
  constructor(authenticationRegistry: AuthenticationRegistry) {
    super();
    authenticationRegistry.registerProvider(this);
  }

  authenticate(context: ExecutionContext): AuthenticationResult<AuthenticatedUser> | null {
    const id = this.header(context, 'x-test-user-id');

    return id == null
      ? null
      : { user: { id } };
  }
}

@Policy()
class AuthorizationProbePolicy {
  read(user: AuthenticatedUser | null): boolean {
    return user?.id === 'allowed-user';
  }
}

@Injectable()
class AuthorizationProbeService {
  constructor(private readonly authorizationService: AuthorizationService) {}

  async read(user: AuthenticatedUser | null): Promise<string> {
    await this.authorizationService.authorize(AuthorizationProbePolicy, 'read', user);

    return 'Allowed';
  }
}

@Authenticate({ optional: true })
@Controller('authorization-probe')
class AuthorizationProbeController {
  constructor(private readonly authorizationProbeService: AuthorizationProbeService) {}

  @Get('undeclared')
  undeclared(): string {
    return 'Undeclared';
  }

  @Can(AuthorizationProbePolicy, 'read')
  @Get('policy')
  read(): string {
    return 'Allowed';
  }

  @Can.Anyone()
  @Authenticate({ optional: false })
  @Get('authenticated')
  authenticated(): string {
    return 'Authenticated';
  }

  @Can.Anyone()
  @Get('service')
  readThroughService(@CurrentUser() user: AuthenticatedUser | null): Promise<string> {
    return this.authorizationProbeService.read(user);
  }
}

@Module({
  controllers: [AuthorizationProbeController],
  providers: [AuthorizationProbePolicy, AuthorizationProbeService]
})
class AuthorizationProbeModule {}

describe('Authorization (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleRef = await Test
      .createTestingModule({
        imports: [AppModule, AuthorizationProbeModule],
        providers: [TestAuthProvider]
      })
      .compile();

    app = moduleRef.createNestApplication();
    await configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('denies a route without an authorization declaration even for an authenticated user', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/authorization-probe/undeclared')
      .set('x-test-user-id', 'allowed-user')
      .expect(403);
  });

  const policyCases: { route: string }[] = [
    { route: 'policy' },
    { route: 'service' }
  ];

  it.each(policyCases)('allows the permitted user through the $route check', async ({ route }) => {
    await request(app.getHttpServer())
      .get(`/api/v1/authorization-probe/${route}`)
      .set('x-test-user-id', 'allowed-user')
      .expect(200)
      .expect('Allowed');
  });

  it.each(policyCases)('returns 403 when the $route check denies an authenticated user', async ({ route }) => {
    await request(app.getHttpServer())
      .get(`/api/v1/authorization-probe/${route}`)
      .set('x-test-user-id', 'denied-user')
      .expect(403)
      .expect(({ body }) => {
        expect(body).toMatchObject({
          statusCode: 403,
          message: 'Forbidden'
        });
      });
  });

  it.each(policyCases)('returns 401 when the $route check denies a guest', async ({ route }) => {
    await request(app.getHttpServer())
      .get(`/api/v1/authorization-probe/${route}`)
      .expect(401)
      .expect(({ body }) => {
        expect(body).toMatchObject({
          statusCode: 401,
          message: 'Unauthorized'
        });
      });
  });

  it('keeps authentication required when authorization permits anyone', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/authorization-probe/authenticated')
      .expect(401);

    await request(app.getHttpServer())
      .get('/api/v1/authorization-probe/authenticated')
      .set('x-test-user-id', 'denied-user')
      .expect(200)
      .expect('Authenticated');
  });
});
