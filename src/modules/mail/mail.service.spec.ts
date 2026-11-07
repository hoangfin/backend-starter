import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import { MailAdapter } from './mail.adapter.js';
import { type SendMailInput } from './mail.interface.js';
import { MailService } from './mail.service.js';

describe('MailService', () => {
  it('awaits provider-neutral delivery and preserves its stable message ID', async () => {
    const send = vi.fn<MailAdapter['send']>().mockResolvedValue();
    const mailAdapter: MailAdapter = { send };

    const moduleRef = await Test.createTestingModule({
      providers: [MailService, { provide: MailAdapter, useValue: mailAdapter }],
    }).compile();

    const input: SendMailInput = {
      to: 'recipient@example.com',
      subject: 'Verify your email',
      text: 'Open the verification link',
      messageId: '<stable-job@example.com>',
    };

    try {
      await expect(moduleRef.get(MailService).send(input)).resolves.toBeUndefined();
      expect(send).toHaveBeenCalledExactlyOnceWith(input);
    } finally {
      await moduleRef.close();
    }
  });
});
