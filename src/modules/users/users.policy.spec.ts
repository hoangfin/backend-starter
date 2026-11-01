import {
  Test,
  type TestingModule
} from '@nestjs/testing';

import { vi } from 'vitest';
import { type AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface.js';
import { UsersPolicy } from './users.policy.js';
import { UsersRepository } from './users.repository.js';
import { User } from './entities/user.entity.js';

describe('UsersPolicy', () => {
  let moduleRef: TestingModule;
  let usersPolicy: UsersPolicy;

  const usersRepository = {
    isAdministrator: vi.fn<UsersRepository['isAdministrator']>(),
    isActive: vi.fn<UsersRepository['isActive']>(),
    findById: vi.fn<UsersRepository['findById']>()
  };

  const currentUser: AuthenticatedUser = { id: 'f918353a-b11b-44b0-9e30-f96c2238a216' };
  const otherUser: AuthenticatedUser = { id: '07bfa2c8-b3ed-4fd6-8ccd-ad65ece330f9' };

  beforeEach(async () => {
    vi.resetAllMocks();

    moduleRef = await Test
      .createTestingModule({
        providers: [
          UsersPolicy,
          {
            provide: UsersRepository,
            useValue: usersRepository
          }
        ]
      })
      .compile();

    usersPolicy = moduleRef.get(UsersPolicy);
  });

  afterEach(async () => {
    await moduleRef.close();
  });

  function createAccount(overrides: Partial<User> = {}): User {
    return Object.assign(new User(), {
      id: currentUser.id,
      email: 'current@example.com',
      ...overrides
    });
  }

  const administratorAbilities = ['create', 'list'] as const;

  it.each(administratorAbilities)('%s denies an anonymous caller', async (ability) => {
    await expect(usersPolicy[ability](null)).resolves.toBe(false);
  });

  it.each(administratorAbilities)('%s allows a current active administrator', async (ability) => {
    usersRepository.isAdministrator.mockImplementation(async (id) => id === currentUser.id);

    await expect(usersPolicy[ability](currentUser)).resolves.toBe(true);
    await expect(usersPolicy[ability](otherUser)).resolves.toBe(false);
  });

  it.each(administratorAbilities)('%s denies a caller when only another account has administrator access', async (ability) => {
    usersRepository.isAdministrator.mockImplementation(async (id) => id === otherUser.id);

    await expect(usersPolicy[ability](currentUser)).resolves.toBe(false);
  });

  it.each(administratorAbilities)('%s propagates lookup failures instead of reporting a denial', async (ability) => {
    const outage = new Error('Connection lost');
    usersRepository.isAdministrator.mockRejectedValue(outage);

    await expect(usersPolicy[ability](currentUser)).rejects.toBe(outage);
  });

  it('permits profile changes only while the current account is active', async () => {
    usersRepository.isActive.mockImplementation(async (id) => id === currentUser.id);

    await expect(usersPolicy.updateSelf(currentUser)).resolves.toBe(true);
    await expect(usersPolicy.updateSelf(otherUser)).resolves.toBe(false);
    await expect(usersPolicy.updateSelf(null)).resolves.toBe(false);
  });

  const statusCases = [
    {
      status: 'active',
      disabledBy: null,
      expected: true
    },
    {
      status: 'disabled',
      disabledBy: 'self',
      expected: true
    },
    {
      status: 'disabled',
      disabledBy: 'admin',
      expected: false
    }
  ] as const;

  it.each(statusCases)('permits self status changes for $status/$disabledBy: $expected', async (entry) => {
    const account = createAccount({
      status: entry.status,
      disabledBy: entry.disabledBy
    });

    usersRepository.findById.mockImplementation(async (id) => id === account.id
      ? account
      : null);

    await expect(usersPolicy.manageOwnStatus(currentUser)).resolves.toBe(entry.expected);
    await expect(usersPolicy.manageOwnStatus(otherUser)).resolves.toBe(false);
  });

  it('denies self status changes for anonymous and missing accounts', async () => {
    usersRepository.findById.mockResolvedValue(null);

    await expect(usersPolicy.manageOwnStatus(null)).resolves.toBe(false);
    await expect(usersPolicy.manageOwnStatus(currentUser)).resolves.toBe(false);
  });

  const administratorStatusAbilities = ['disable', 'restore'] as const;

  it.each(administratorStatusAbilities)('%s permits only a current administrator targeting another account', async (ability) => {
    usersRepository.isAdministrator.mockImplementation(async (id) => id === currentUser.id);

    await expect(usersPolicy[ability](currentUser, otherUser.id)).resolves.toBe(true);
    await expect(usersPolicy[ability](currentUser, currentUser.id)).resolves.toBe(false);
    await expect(usersPolicy[ability](otherUser, currentUser.id)).resolves.toBe(false);
    await expect(usersPolicy[ability](null, otherUser.id)).resolves.toBe(false);
  });

  const uuidSpellingCases: Array<{
    scenario: string;
    params: {
      actorId: string;
      targetId: string;
    };
  }> = [
    {
      scenario: 'an uppercase actor UUID',
      params: {
        actorId: currentUser.id.toUpperCase(),
        targetId: currentUser.id
      }
    },
    {
      scenario: 'an uppercase target UUID',
      params: {
        actorId: currentUser.id,
        targetId: currentUser.id.toUpperCase()
      }
    },
    {
      scenario: 'an actor UUID without hyphens',
      params: {
        actorId: currentUser.id.replaceAll('-', ''),
        targetId: currentUser.id
      }
    },
    {
      scenario: 'a target UUID without hyphens',
      params: {
        actorId: currentUser.id,
        targetId: currentUser.id.replaceAll('-', '')
      }
    },
    {
      scenario: 'an actor UUID surrounded by braces',
      params: {
        actorId: `{${currentUser.id}}`,
        targetId: currentUser.id
      }
    },
    {
      scenario: 'a target UUID surrounded by braces',
      params: {
        actorId: currentUser.id,
        targetId: `{${currentUser.id}}`
      }
    },
    {
      scenario: 'mixed UUID spellings',
      params: {
        actorId: `{${currentUser.id.toUpperCase()}}`,
        targetId: currentUser.id.replaceAll('-', '')
      }
    }
  ];

  const selfTargetCases = administratorStatusAbilities.flatMap((ability) => uuidSpellingCases.map((entry) => ({
    ability,
    ...entry
  })));

  it.each(selfTargetCases)('$ability denies self-targeting with $scenario', async ({ ability, params }) => {
    usersRepository.isAdministrator.mockImplementation(async (id) => id === params.actorId);

    await expect(usersPolicy[ability]({ id: params.actorId }, params.targetId)).resolves.toBe(false);
  });
});
