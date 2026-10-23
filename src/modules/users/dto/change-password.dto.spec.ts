import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { ChangePasswordDto } from './change-password.dto.js';

function createInput(
  overrides: Partial<ChangePasswordDto> = {},
): Pick<ChangePasswordDto, 'currentPassword' | 'newPassword'> {
  return {
    currentPassword: 'current-password',
    newPassword: 'new-password',
    ...overrides
  };
}

describe('ChangePasswordDto', () => {
  it.each([
    {
      scenario: 'valid passwords',
      input: createInput()
    },
    {
      scenario: 'a one-character current password',
      input: createInput({ currentPassword: 'a' })
    },
    {
      scenario: 'a 128-character current password',
      input: createInput({ currentPassword: 'a'.repeat(128) })
    },
    {
      scenario: 'an eight-character new password',
      input: createInput({ newPassword: 'a'.repeat(8) })
    },
    {
      scenario: 'a 128-character new password',
      input: createInput({ newPassword: 'a'.repeat(128) })
    },
  ])('accepts $scenario', ({ input }) => {
    expect(validateSync(plainToInstance(ChangePasswordDto, input))).toEqual([]);
  });

  it('rejects an omitted current password', () => {
    const errors = validateSync(
      plainToInstance(ChangePasswordDto, { newPassword: 'new-password' }),
    );

    expect(errors).toEqual(
      expect.arrayContaining([expect.objectContaining({
        property: 'currentPassword',
        constraints: expect.objectContaining({ isString: expect.any(String) })
      })]),
    );
  });

  it('rejects an omitted new password', () => {
    const errors = validateSync(
      plainToInstance(ChangePasswordDto, { currentPassword: 'current-password' }),
    );

    expect(errors).toEqual(
      expect.arrayContaining([expect.objectContaining({
        property: 'newPassword',
        constraints: expect.objectContaining({ isString: expect.any(String) })
      })]),
    );
  });

  it.each([
    {
      scenario: 'a null current password',
      input: { currentPassword: null },
      property: 'currentPassword',
      constraint: 'isString'
    },
    {
      scenario: 'a numeric current password',
      input: { currentPassword: 42 },
      property: 'currentPassword',
      constraint: 'isString'
    },
    {
      scenario: 'an array current password',
      input: { currentPassword: ['current-password'] },
      property: 'currentPassword',
      constraint: 'isString'
    },
    {
      scenario: 'an empty current password',
      input: { currentPassword: '' },
      property: 'currentPassword',
      constraint: 'minLength'
    },
    {
      scenario: 'a 129-character current password',
      input: { currentPassword: 'a'.repeat(129) },
      property: 'currentPassword',
      constraint: 'maxLength'
    },
    {
      scenario: 'a null new password',
      input: { newPassword: null },
      property: 'newPassword',
      constraint: 'isString'
    },
    {
      scenario: 'a numeric new password',
      input: { newPassword: 42 },
      property: 'newPassword',
      constraint: 'isString'
    },
    {
      scenario: 'an array new password',
      input: { newPassword: ['new-password'] },
      property: 'newPassword',
      constraint: 'isString'
    },
    {
      scenario: 'an empty new password',
      input: { newPassword: '' },
      property: 'newPassword',
      constraint: 'minLength'
    },
    {
      scenario: 'a seven-character new password',
      input: { newPassword: 'a'.repeat(7) },
      property: 'newPassword',
      constraint: 'minLength'
    },
    {
      scenario: 'a 129-character new password',
      input: { newPassword: 'a'.repeat(129) },
      property: 'newPassword',
      constraint: 'maxLength'
    },
  ])('rejects $scenario', ({ input, property, constraint }) => {
    const errors = validateSync(plainToInstance(ChangePasswordDto, {
      ...createInput(),
      ...input
    }));

    expect(errors).toEqual(
      expect.arrayContaining([expect.objectContaining({
        property,
        constraints: expect.objectContaining({ [constraint]: expect.any(String) })
      })]),
    );
  });

  it('rejects unknown fields through the validation pipe', async () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true
    });

    await expect(
      pipe.transform(
        {
          ...createInput(),
          isAdmin: true
        },
        {
          type: 'body',
          metatype: ChangePasswordDto
        },
      ),
    ).rejects.toMatchObject({
      response: {
        statusCode: 400,
        message: expect.arrayContaining(['property isAdmin should not exist'])
      }
    });
  });
});
