import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { ListUsersQueryDto } from './list-users-query.dto.js';

describe('ListUsersQueryDto', () => {
  it('defaults to the first page with 20 results', () => {
    const query = plainToInstance(ListUsersQueryDto, {});

    expect(query).toMatchObject({
      page: 1,
      limit: 20
    });
    expect(validateSync(query)).toEqual([]);
  });

  it.each(['1', '10000'])('accepts page %s after converting it to a number', (page) => {
    const query = plainToInstance(ListUsersQueryDto, { page });

    expect(query.page).toBe(Number(page));
    expect(validateSync(query)).toEqual([]);
  });

  it.each(['10001', '1e100'])('rejects page %s above the maximum', (page) => {
    const errors = validateSync(plainToInstance(ListUsersQueryDto, { page }));

    expect(errors).toEqual(
      expect.arrayContaining([expect.objectContaining({
        property: 'page',
        constraints: expect.objectContaining({ max: expect.any(String) })
      })]),
    );
  });

  describe('optional filters', () => {
    it('allows search and status to be omitted', () => {
      const query = plainToInstance(ListUsersQueryDto, {});

      expect(query.search).toBeUndefined();
      expect(query.status).toBeUndefined();
      expect(validateSync(query)).toEqual([]);
    });

    const cases = [
      {
        scenario: 'the minimum limit',
        params: { limit: '1' },
        expected: { limit: 1 }
      },
      {
        scenario: 'the maximum limit',
        params: { limit: '100' },
        expected: { limit: 100 }
      },
      {
        scenario: 'an empty search',
        params: { search: '' },
        expected: { search: '' }
      },
      {
        scenario: 'a 100-character search',
        params: { search: 'a'.repeat(100) },
        expected: { search: 'a'.repeat(100) }
      },
      {
        scenario: 'the active status',
        params: { status: 'active' },
        expected: { status: 'active' }
      },
      {
        scenario: 'the disabled status',
        params: { status: 'disabled' },
        expected: { status: 'disabled' }
      },
    ] satisfies {
      scenario: string;
      params: Record<string, unknown>;
      expected: Partial<ListUsersQueryDto>;
    }[];

    it.each(cases)('accepts $scenario', ({ params, expected }) => {
      const query = plainToInstance(ListUsersQueryDto, params);

      expect(query).toMatchObject(expected);
      expect(validateSync(query)).toEqual([]);
    });
  });

  describe('invalid filters', () => {
    const cases = [
      {
        scenario: 'a limit below one',
        params: { limit: '0' },
        expected: {
          property: 'limit',
          constraint: 'min'
        }
      },
      {
        scenario: 'a limit above 100',
        params: { limit: '101' },
        expected: {
          property: 'limit',
          constraint: 'max'
        }
      },
      {
        scenario: 'a fractional limit',
        params: { limit: '1.5' },
        expected: {
          property: 'limit',
          constraint: 'isInt'
        }
      },
      {
        scenario: 'a nonnumeric limit',
        params: { limit: 'abc' },
        expected: {
          property: 'limit',
          constraint: 'isInt'
        }
      },
      {
        scenario: 'a 101-character search',
        params: { search: 'a'.repeat(101) },
        expected: {
          property: 'search',
          constraint: 'maxLength'
        }
      },
      {
        scenario: 'a numeric search',
        params: { search: 42 },
        expected: {
          property: 'search',
          constraint: 'isString'
        }
      },
      {
        scenario: 'an array search',
        params: { search: ['alice'] },
        expected: {
          property: 'search',
          constraint: 'isString'
        }
      },
      {
        scenario: 'an unknown status',
        params: { status: 'pending' },
        expected: {
          property: 'status',
          constraint: 'isIn'
        }
      },
      {
        scenario: 'an array status',
        params: { status: ['active'] },
        expected: {
          property: 'status',
          constraint: 'isIn'
        }
      },
    ] satisfies {
      scenario: string;
      params: Record<string, unknown>;
      expected: {
        property: 'limit' | 'search' | 'status';
        constraint: 'min' | 'max' | 'isInt' | 'maxLength' | 'isString' | 'isIn';
      };
    }[];

    it.each(cases)('rejects $scenario', ({ params, expected }) => {
      const errors = validateSync(plainToInstance(ListUsersQueryDto, params));

      expect(errors).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            property: expected.property,
            constraints: expect.objectContaining({ [expected.constraint]: expect.any(String) })
          }),
        ]),
      );
    });
  });
});
