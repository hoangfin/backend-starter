import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { UpdateUserDto } from './update-user.dto.js';

describe('UpdateUserDto', () => {
  it('allows the name to be omitted', () => {
    expect(validateSync(plainToInstance(UpdateUserDto, {}))).toEqual([]);
  });

  it('allows a valid name', () => {
    expect(validateSync(plainToInstance(UpdateUserDto, { name: 'Alice' }))).toEqual([]);
  });

  const whitespaceOnlyNames = [
    {
      scenario: 'spaces',
      params: { name: '   ' }
    },
    {
      scenario: 'tabs and newlines',
      params: { name: '\t\n' }
    },
    {
      scenario: 'Unicode whitespace',
      params: { name: '\u00a0\u3000' }
    },
  ] satisfies {
    scenario: string;
    params: Pick<UpdateUserDto, 'name'>;
  }[];

  it.each(whitespaceOnlyNames)('rejects a name containing only $scenario', ({ params }) => {
    const errors = validateSync(plainToInstance(UpdateUserDto, params));

    expect(errors).toEqual(
      expect.arrayContaining([expect.objectContaining({
        property: 'name',
        constraints: expect.objectContaining({ matches: expect.any(String) })
      })]),
    );
  });

  it('rejects null instead of treating it as an omitted name', () => {
    const errors = validateSync(plainToInstance(UpdateUserDto, { name: null }));

    expect(errors).toEqual(
      expect.arrayContaining([expect.objectContaining({
        property: 'name',
        constraints: expect.objectContaining({ isString: expect.any(String) })
      })]),
    );
  });
});
