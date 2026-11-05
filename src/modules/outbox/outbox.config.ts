import {
  IsInt,
  Max,
  Min,
  validateSync
} from 'class-validator';

import {
  plainToInstance,
  Type
} from 'class-transformer';

import { registerAs } from '@nestjs/config';

class OutboxEnvironment {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  OUTBOX_MAX_PAYLOAD_BYTES = 900 * 1024;
}

export default registerAs('outbox', () => {
  const env = plainToInstance(OutboxEnvironment, process.env);

  const errors = validateSync(env);

  if (errors.length > 0) {
    const messages = errors.flatMap((error) => Object.values(error.constraints ?? {}));

    throw new Error(`Invalid outbox config:\n- ${messages.join('\n- ')}`);
  }

  return { maxPayloadBytes: env.OUTBOX_MAX_PAYLOAD_BYTES };
});
