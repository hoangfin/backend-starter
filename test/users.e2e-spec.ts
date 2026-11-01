import {
  ListObjectsV2Command,
  S3Client
} from '@aws-sdk/client-s3';

import {
  type ExecutionContext,
  Injectable,
  type INestApplication
} from '@nestjs/common';

import {
  AuthenticationProvider,
  AuthenticationRegistry,
  type AuthenticationResult,
  PasswordHasher
} from '@nestjs/authentication';

import { randomUUID } from 'node:crypto';
import { MikroORM } from '@mikro-orm/postgresql';
import { Test } from '@nestjs/testing';
import sharp from 'sharp';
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

    return typeof id === 'undefined' || id === null
      ? null
      : { user: { id } };
  }
}

interface TestUserInput {
  email?: string;
  name?: string;
  passwordHash?: string | null;
  role?: 'user' | 'admin';
  status?: 'active' | 'disabled';
  disabledBy?: 'self' | 'admin' | null;
}

describe('Users (e2e)', () => {
  let app: INestApplication<App>;
  const passwordHasher = new PasswordHasher({ logN: 10 });

  beforeAll(async () => {
    const moduleRef = await Test
      .createTestingModule({
        imports: [AppModule],
        providers: [TestAuthProvider]
      })
      .overrideProvider(PasswordHasher)
      .useValue(passwordHasher)
      .compile();

    app = moduleRef.createNestApplication();
    await configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  async function createUser(input: TestUserInput = {}): Promise<string> {
    const id = randomUUID();

    await app.get(MikroORM).em
      .getConnection()
      .execute(
        `insert into "user" (id, email, name, password_hash, role, status, disabled_by, email_verified, created_at, updated_at)
         values (?, ?, ?, ?, ?, ?, ?, true, current_timestamp, current_timestamp)`,
        [
          id,
          input.email ?? `${id}@example.com`,
          input.name ?? 'Ada',
          input.passwordHash ?? null,
          input.role ?? 'user',
          input.status ?? 'active',
          input.disabledBy ?? (input.status === 'disabled'
            ? 'admin'
            : null)
        ]
      );

    return id;
  }

  it('exposes explicit disable and restore actions without account deletion', async () => {
    const { body } = await request(app.getHttpServer())
      .get('/api/docs-json')
      .expect(200);

    expect(body.paths['/api/v1/users/me']).not.toHaveProperty('delete');
    expect(body.paths['/api/v1/users/me/disable'].post.responses['204']).toBeDefined();
    expect(body.paths['/api/v1/users/me/restore'].post.responses['204']).toBeDefined();
    expect(body.paths).not.toHaveProperty('/api/v1/users/{id}');
    expect(body.paths['/api/v1/admin/users/{id}/disable'].post.responses['204']).toBeDefined();
    expect(body.paths['/api/v1/admin/users/{id}/restore'].post.responses['204']).toBeDefined();
  });

  it('reads the current profile without credentials, role or storage keys', async () => {
    const id = await createUser({ passwordHash: await passwordHasher.hash('old-password') });

    const { body } = await request(app.getHttpServer())
      .get('/api/v1/users/me')
      .set('x-test-user-id', id)
      .expect(200);

    expect(body).toStrictEqual({
      id,
      email: `${id}@example.com`,
      emailVerified: true,
      name: 'Ada',
      avatarUrl: null,
      status: 'active'
    });
  });

  const userIdEndpointCases: { scenario: string; input: TestUserInput }[] = [
    {
      scenario: 'regular user',
      input: {}
    },
    {
      scenario: 'administrator',
      input: { role: 'admin' }
    }
  ];

  it.each(userIdEndpointCases)('does not expose user-ID profile routes for a $scenario', async ({ input }) => {
    const actorId = await createUser(input);
    const otherId = await createUser();

    await request(app.getHttpServer())
      .get(`/api/v1/users/${otherId}`)
      .set('x-test-user-id', actorId)
      .expect(404);

    await request(app.getHttpServer())
      .patch(`/api/v1/users/${otherId}`)
      .set('x-test-user-id', actorId)
      .send({ name: 'Changed' })
      .expect(404);

    await request(app.getHttpServer())
      .get('/api/v1/users/me')
      .set('x-test-user-id', actorId)
      .expect(200)
      .expect(({ body }) => {
        expect(body.id).toBe(actorId);
      });
  });

  it('updates only the current profile and persists the name', async () => {
    const id = await createUser();

    await request(app.getHttpServer())
      .patch('/api/v1/users/me')
      .set('x-test-user-id', id)
      .send({ name: 'Updated name' })
      .expect(200)
      .expect(({ body }) => {
        expect(body).toMatchObject({
          id,
          name: 'Updated name',
          emailVerified: true
        });
      });

    await request(app.getHttpServer())
      .get('/api/v1/users/me')
      .set('x-test-user-id', id)
      .expect(200)
      .expect(({ body }) => {
        expect(body.name).toBe('Updated name');
      });
  });

  it('lets a self-disabled user read basic information and restore access', async () => {
    const id = await createUser();

    await request(app.getHttpServer())
      .post('/api/v1/users/me/disable')
      .set('x-test-user-id', id)
      .expect(204);

    await request(app.getHttpServer())
      .get('/api/v1/users/me')
      .set('x-test-user-id', id)
      .expect(200)
      .expect(({ body }) => {
        expect(body).toMatchObject({
          id,
          status: 'disabled'
        });

        expect(body).not.toHaveProperty('disabledBy');
        expect(body).not.toHaveProperty('disabledAt');
      });

    await request(app.getHttpServer())
      .patch('/api/v1/users/me')
      .set('x-test-user-id', id)
      .send({ name: 'Blocked edit' })
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/v1/users/me/restore')
      .set('x-test-user-id', id)
      .expect(204);

    await request(app.getHttpServer())
      .get('/api/v1/users/me')
      .set('x-test-user-id', id)
      .expect(200)
      .expect(({ body }) => {
        expect(body).toMatchObject({
          id,
          status: 'active'
        });
      });

    await request(app.getHttpServer())
      .patch('/api/v1/users/me')
      .set('x-test-user-id', id)
      .send({ name: 'Allowed edit' })
      .expect(200);
  });

  it('requires an administrator to restore an administrator-disabled account', async () => {
    const administrator = await createUser({ role: 'admin' });
    const id = await createUser();

    await request(app.getHttpServer())
      .post(`/api/v1/admin/users/${id}/disable`)
      .set('x-test-user-id', administrator)
      .expect(204);

    await request(app.getHttpServer())
      .get('/api/v1/users/me')
      .set('x-test-user-id', id)
      .expect(200)
      .expect(({ body }) => {
        expect(body.status).toBe('disabled');
        expect(body).not.toHaveProperty('disabledBy');
        expect(body).not.toHaveProperty('disabledAt');
      });

    const results = await Promise.all([
      request(app.getHttpServer())
        .post('/api/v1/users/me/restore')
        .set('x-test-user-id', id),

      request(app.getHttpServer())
        .post('/api/v1/users/me/disable')
        .set('x-test-user-id', id),

      request(app.getHttpServer())
        .put('/api/v1/users/me/email')
        .set('x-test-user-id', id)
        .send({ email: 'new@example.com' }),

      request(app.getHttpServer())
        .put('/api/v1/users/me/password')
        .set('x-test-user-id', id)
        .send({
          currentPassword: 'old',
          newPassword: 'new-password'
        }),

      request(app.getHttpServer())
        .put('/api/v1/users/me/avatar')
        .set('x-test-user-id', id),

      request(app.getHttpServer())
        .delete('/api/v1/users/me/avatar')
        .set('x-test-user-id', id)
    ]);

    expect(results.map((response) => response.status)).toEqual([403, 403, 403, 403, 403, 403]);

    await request(app.getHttpServer())
      .post(`/api/v1/admin/users/${id}/restore`)
      .set('x-test-user-id', administrator)
      .expect(204);

    await request(app.getHttpServer())
      .get('/api/v1/users/me')
      .set('x-test-user-id', id)
      .expect(200)
      .expect(({ body }) => {
        expect(body).toMatchObject({
          status: 'active'
        });
      });
  });

  const administratorStatusActions = ['disable', 'restore'] as const;

  it.each(administratorStatusActions)('restricts administrator %s to another account and validates its ID', async (action) => {
    const administrator = await createUser({ role: 'admin' });
    const user = await createUser();

    await request(app.getHttpServer())
      .post(`/api/v1/admin/users/${administrator}/${action}`)
      .set('x-test-user-id', administrator)
      .expect(403);

    await request(app.getHttpServer())
      .post(`/api/v1/admin/users/${administrator}/${action}`)
      .set('x-test-user-id', user)
      .expect(403);

    await request(app.getHttpServer())
      .post(`/api/v1/admin/users/not-a-uuid/${action}`)
      .set('x-test-user-id', administrator)
      .expect(400);

    await request(app.getHttpServer())
      .post(`/api/v1/admin/users/${randomUUID()}/${action}`)
      .set('x-test-user-id', administrator)
      .expect(404);
  });

  const invalidProfileCases: { scenario: string; body: Record<string, unknown> }[] = [
    {
      scenario: 'a caller-controlled disable timestamp',
      body: { disabledAt: '2026-10-30T10:15:00.000Z' }
    },
    {
      scenario: 'a caller-controlled disabling authority',
      body: { disabledBy: 'self' }
    },
    {
      scenario: 'null name',
      body: { name: null }
    },
    {
      scenario: 'blank name',
      body: { name: '   ' }
    },
    {
      scenario: 'role escalation',
      body: { role: 'admin' }
    },
    {
      scenario: 'email change through profile update',
      body: { email: 'other@example.com' }
    }
  ];

  it.each(invalidProfileCases)('rejects $scenario', async ({ body }) => {
    const id = await createUser();

    await request(app.getHttpServer())
      .patch('/api/v1/users/me')
      .set('x-test-user-id', id)
      .send(body)
      .expect(400);
  });

  it('changes the email and clears verification, and rejects an occupied address', async () => {
    const id = await createUser();
    const occupied = `${randomUUID()}@example.com`;
    await createUser({ email: occupied });
    const replacement = `${randomUUID()}@example.com`;

    await request(app.getHttpServer())
      .put('/api/v1/users/me/email')
      .set('x-test-user-id', id)
      .send({ email: replacement.toUpperCase() })
      .expect(200)
      .expect(({ body }) => {
        expect(body).toMatchObject({
          id,
          email: replacement,
          emailVerified: false
        });
      });

    await request(app.getHttpServer())
      .put('/api/v1/users/me/email')
      .set('x-test-user-id', id)
      .send({ email: occupied })
      .expect(409);
  });

  it('requires the current password and stores a verifiable replacement hash', async () => {
    const oldHash = await passwordHasher.hash('old-password');
    const id = await createUser({ passwordHash: oldHash });

    await request(app.getHttpServer())
      .put('/api/v1/users/me/password')
      .set('x-test-user-id', id)
      .send({
        currentPassword: 'wrong-password',
        newPassword: 'new-password'
      })
      .expect(400);

    await request(app.getHttpServer())
      .put('/api/v1/users/me/password')
      .set('x-test-user-id', id)
      .send({
        currentPassword: 'old-password',
        newPassword: 'new-password'
      })
      .expect(204)
      .expect('');

    const rows = await app.get(MikroORM).em
      .getConnection()
      .execute<{ password_hash: string }[]>('select password_hash from "user" where id = ?', [id]);

    expect(rows).toHaveLength(1);
    await expect(passwordHasher.verify('new-password', rows[0]?.password_hash)).resolves.toBe(true);
    await expect(passwordHasher.verify('old-password', rows[0]?.password_hash)).resolves.toBe(false);
  });

  it('does not set a password on a passwordless account', async () => {
    const id = await createUser();

    await request(app.getHttpServer())
      .put('/api/v1/users/me/password')
      .set('x-test-user-id', id)
      .send({
        currentPassword: 'anything',
        newPassword: 'new-password'
      })
      .expect(400);
  });

  it('allows an administrator to list, filter and paginate users', async () => {
    const id = await createUser({ role: 'admin' });
    const search = randomUUID();
    const first = await createUser({ name: `${search} A` });
    const second = await createUser({ name: `${search} B` });

    await createUser({
      name: `${search} C`,
      status: 'disabled'
    });

    const firstPage = await request(app.getHttpServer())
      .get('/api/v1/admin/users')
      .set('x-test-user-id', id)
      .query({
        search,
        status: 'active',
        page: 1,
        limit: 1
      })
      .expect(200);

    const secondPage = await request(app.getHttpServer())
      .get('/api/v1/admin/users')
      .set('x-test-user-id', id)
      .query({
        search,
        status: 'active',
        page: 2,
        limit: 1
      })
      .expect(200);

    expect(firstPage.body).toMatchObject({
      mode: 'page',
      total: 2,
      page: 1,
      limit: 1,
      totalPages: 2,
      hasNextPage: true,
      hasPreviousPage: false
    });

    expect(secondPage.body).toMatchObject({
      mode: 'page',
      total: 2,
      page: 2,
      limit: 1,
      totalPages: 2,
      hasNextPage: false,
      hasPreviousPage: true
    });
    expect(firstPage.body.items).toHaveLength(1);
    expect(secondPage.body.items).toHaveLength(1);
    expect(new Set([firstPage.body.items[0].id, secondPage.body.items[0].id])).toEqual(new Set([first, second]));
    expect(Object.keys(firstPage.body.items[0]).sort()).toEqual(
      ['avatarUrl', 'email', 'emailVerified', 'id', 'name', 'status']
    );
  });

  it('allows an admin to create a named user and rejects duplicate emails', async () => {
    const id = await createUser({ role: 'admin' });
    const email = `${randomUUID()}@example.com`;

    await request(app.getHttpServer())
      .post('/api/v1/admin/users')
      .set('x-test-user-id', id)
      .send({
        email: email.toUpperCase(),
        name: 'New user'
      })
      .expect(201)
      .expect(({ body }) => {
        expect(body).toStrictEqual({
          id: expect.any(String),
          email,
          name: 'New user',
          emailVerified: false,
          avatarUrl: null,
          status: 'active'
        });
      });

    await request(app.getHttpServer())
      .post('/api/v1/admin/users')
      .set('x-test-user-id', id)
      .send({
        email,
        name: 'Duplicate'
      })
      .expect(409);
  });

  it('denies creation after the current administrator role is revoked', async () => {
    const id = await createUser({ role: 'admin' });

    await request(app.getHttpServer())
      .get('/api/v1/admin/users')
      .set('x-test-user-id', id)
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/admin/users')
      .set('x-test-user-id', id)
      .send({
        email: `${randomUUID()}@example.com`,
        name: 'Before revocation'
      })
      .expect(201);

    await app.get(MikroORM).em
      .getConnection()
      .execute('update "user" set role = ? where id = ?', ['user', id]);

    await request(app.getHttpServer())
      .get('/api/v1/admin/users')
      .set('x-test-user-id', id)
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/v1/admin/users')
      .set('x-test-user-id', id)
      .send({
        email: `${randomUUID()}@example.com`,
        name: 'After revocation'
      })
      .expect(403)
      .expect(({ body }) => {
        expect(body.message).toBe('Forbidden');
      });
  });

  const forbiddenCreateCases: { scenario: string; input: TestUserInput }[] = [
    {
      scenario: 'regular user',
      input: {}
    },
    {
      scenario: 'disabled admin',
      input: {
        role: 'admin',
        status: 'disabled'
      }
    }
  ];

  it.each(forbiddenCreateCases)('denies listing and creation by a $scenario', async ({ input }) => {
    const id = await createUser(input);

    await request(app.getHttpServer())
      .get('/api/v1/admin/users')
      .set('x-test-user-id', id)
      .query({ search: id })
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/v1/admin/users')
      .set('x-test-user-id', id)
      .send({
        email: `${randomUUID()}@example.com`,
        name: 'New user'
      })
      .expect(403);
  });

  it('rejects invalid pagination and returns an empty page for an unmatched search', async () => {
    const id = await createUser({ role: 'admin' });

    await request(app.getHttpServer())
      .get('/api/v1/admin/users')
      .set('x-test-user-id', id)
      .query({
        page: 0,
        limit: 101
      })
      .expect(400);

    await request(app.getHttpServer())
      .get('/api/v1/admin/users')
      .set('x-test-user-id', id)
      .query({ search: randomUUID() })
      .expect(200)
      .expect(({ body }) => {
        expect(body).toStrictEqual({
          mode: 'page',
          items: [],
          total: 0,
          page: 1,
          limit: 20,
          totalPages: 0,
          hasNextPage: false,
          hasPreviousPage: false
        });
      });
  });

  it('returns 404 for a current user that no longer exists', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/users/me')
      .set('x-test-user-id', randomUUID())
      .expect(404)
      .expect(({ body }) => {
        expect(body.message).toBe('User not found');
      });
  });

  it('documents the list response, creation body and password status in Swagger', async () => {
    const { body } = await request(app.getHttpServer()).get('/api/docs-json').expect(200);

    expect(body.paths['/api/v1/admin/users'].get.responses['200'].content['application/json'].schema).toEqual({
      $ref: '#/components/schemas/ListUsersResponseDto'
    });

    expect(body.components.schemas.ListUsersResponseDto.properties.items).toEqual({
      type: 'array',
      items: { $ref: '#/components/schemas/UserResponseDto' }
    });

    expect(body.paths['/api/v1/admin/users'].post.requestBody.content['application/json'].schema).toEqual({
      $ref: '#/components/schemas/CreateUserDto'
    });

    expect(body.paths['/api/v1/users/me/password'].put.responses['204']).toBeDefined();
  });

  it('requires authentication for listing, creation and self-service routes', async () => {
    const responses = await Promise.all([
      request(app.getHttpServer()).get('/api/v1/admin/users'),

      request(app.getHttpServer())
        .post('/api/v1/admin/users')
        .send({
          email: 'new@example.com',
          name: 'New'
        }),

      request(app.getHttpServer()).get('/api/v1/users/me'),

      request(app.getHttpServer())
        .patch('/api/v1/users/me')
        .send({ name: 'New' }),

      request(app.getHttpServer())
        .put('/api/v1/users/me/email')
        .send({ email: 'new@example.com' }),

      request(app.getHttpServer())
        .put('/api/v1/users/me/password')
        .send({
          currentPassword: 'old',
          newPassword: 'new-password'
        }),

      request(app.getHttpServer()).post('/api/v1/users/me/disable'),
      request(app.getHttpServer()).post('/api/v1/users/me/restore'),
      request(app.getHttpServer()).post(`/api/v1/admin/users/${randomUUID()}/disable`),
      request(app.getHttpServer()).post(`/api/v1/admin/users/${randomUUID()}/restore`)
    ]);

    expect(responses.map((response) => response.status)).toEqual([401, 401, 401, 401, 401, 401, 401, 401, 401, 401]);
  });

  describe('Avatar', () => {
    let s3: S3Client;

    beforeAll(() => {
      s3 = new S3Client({
        endpoint: process.env.S3_ENDPOINT,
        region: process.env.S3_REGION,
        forcePathStyle: true
      });
    });

    afterAll(() => {
      s3.destroy();
    });

    function image(format: 'jpeg' | 'png' | 'gif', width = 64, height = 64): Promise<Buffer> {
      return sharp({
        create: {
          width,
          height,
          channels: 3,
          background: '#3366cc'
        }
      })
        .toFormat(format)
        .toBuffer();
    }

    function putAvatar(userId: string, file: Buffer, contentType: string): request.Test {
      return request(app.getHttpServer())
        .put('/api/v1/users/me/avatar')
        .set('x-test-user-id', userId)
        .attach('file', file, {
          filename: 'avatar',
          contentType
        });
    }

    async function storedAvatarKeys(userId: string): Promise<Array<string>> {
      const { Contents = [] } = await s3.send(
        new ListObjectsV2Command({
          Bucket: process.env.S3_BUCKET,
          Prefix: `public/avatars/${userId}/`
        })
      );

      return Contents.flatMap(({ Key }) => (Key
        ? [Key]
        : []));
    }

    it('PUT stores a 512px WebP without the EXIF data and returns its public URL', async () => {
      const userId = await createUser();

      const photo = await sharp(await image('jpeg', 800, 600))
        .withExif({ IFD0: { Copyright: 'Taken at home' } })
        .jpeg()
        .toBuffer();

      const { body } = await putAvatar(userId, photo, 'image/jpeg').expect(200);

      expect(body).toMatchObject({
        id: userId,
        avatarUrl: expect.any(String)
      });
      expect(body.avatarUrl).toMatch(
        new RegExp(`^${process.env.STORAGE_PUBLIC_BASE_URL}/public/avatars/${userId}/[0-9a-f-]{36}\\.webp$`)
      );

      const served = await fetch(body.avatarUrl);

      expect(served.status).toBe(200);
      expect(served.headers.get('content-type')).toBe('image/webp');
      expect(served.headers.get('cache-control')).toContain('immutable');

      const metadata = await sharp(Buffer.from(await served.arrayBuffer())).metadata();

      expect(metadata).toMatchObject({
        format: 'webp',
        width: 512,
        height: 512
      });
      expect(metadata.exif).toBeUndefined();
    });

    it('PUT replaces the avatar and deletes the previous file', async () => {
      const userId = await createUser();
      const png = await image('png');

      const first = await putAvatar(userId, png, 'image/png').expect(200);
      const second = await putAvatar(userId, png, 'image/png').expect(200);

      expect(second.body.avatarUrl).not.toBe(first.body.avatarUrl);
      expect((await fetch(first.body.avatarUrl)).status).toBe(404);
      expect((await fetch(second.body.avatarUrl)).status).toBe(200);
      expect(await storedAvatarKeys(userId)).toHaveLength(1);
    });

    it('DELETE removes the avatar and its file', async () => {
      const userId = await createUser();

      const { body: uploaded } = await putAvatar(userId, await image('png'), 'image/png').expect(200);

      const { body } = await request(app.getHttpServer())
        .delete('/api/v1/users/me/avatar')
        .set('x-test-user-id', userId)
        .expect(200);

      expect(body).toMatchObject({
        id: userId,
        avatarUrl: null
      });
      expect((await fetch(uploaded.avatarUrl)).status).toBe(404);
    });

    it('DELETE succeeds for a user without an avatar', async () => {
      const userId = await createUser();

      await request(app.getHttpServer())
        .delete('/api/v1/users/me/avatar')
        .set('x-test-user-id', userId)
        .expect(200)
        .expect(({ body }) => {
          expect(body).toMatchObject({
            id: userId,
            avatarUrl: null
          });
        });
    });

    it('PUT rejects a file whose content is not an image, whatever type it claims', async () => {
      const userId = await createUser();

      await putAvatar(userId, Buffer.from('not an image'), 'image/png').expect(400);

      expect(await storedAvatarKeys(userId)).toEqual([]);
    });

    it('PUT rejects image types other than JPEG, PNG and WebP', async () => {
      const userId = await createUser();

      await putAvatar(userId, await image('gif'), 'image/gif').expect(400);
    });

    it('PUT rejects an image with more pixels than allowed', async () => {
      const userId = await createUser();

      await putAvatar(userId, await image('png', 7100, 7100), 'image/png').expect(400);

      expect(await storedAvatarKeys(userId)).toEqual([]);
    });

    it('PUT rejects a file over 10 MB with 413', async () => {
      const userId = await createUser();

      await putAvatar(userId, Buffer.alloc(10 * 1024 * 1024 + 1), 'image/png').expect(413);
    });

    it('PUT rejects a request without a file', async () => {
      const userId = await createUser();

      await request(app.getHttpServer())
        .put('/api/v1/users/me/avatar')
        .set('x-test-user-id', userId)
        .expect(400);
    });

    const missingAccountAvatarCases: Array<{
      method: 'PUT' | 'DELETE';
      run: (userId: string) => Promise<request.Response>;
    }> = [
      {
        method: 'PUT',
        run: async (userId) => putAvatar(userId, await image('png'), 'image/png')
      },
      {
        method: 'DELETE',
        run: async (userId) => request(app.getHttpServer())
          .delete('/api/v1/users/me/avatar')
          .set('x-test-user-id', userId)
      }
    ];

    it.each(missingAccountAvatarCases)('$method denies avatar changes for a missing account without storing a file', async ({ run }) => {
      const userId = randomUUID();

      const response = await run(userId);

      expect(response.status).toBe(403);
      expect(response.body).toMatchObject({
        statusCode: 403,
        message: 'Forbidden'
      });

      expect(await storedAvatarKeys(userId)).toEqual([]);
    });

    it('responds 401 when no user is authenticated', async () => {
      await request(app.getHttpServer())
        .put('/api/v1/users/me/avatar')
        .attach('file', await image('png'), {
          filename: 'avatar',
          contentType: 'image/png'
        })
        .expect(401);

      await request(app.getHttpServer()).delete('/api/v1/users/me/avatar').expect(401);
    });
  });
});
