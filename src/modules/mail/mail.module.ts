import { Module } from '@nestjs/common';
import { MailAdapter } from './mail.adapter.js';
import { MailService } from './mail.service.js';
import { ResendMailAdapter } from './providers/resend/resend-mail.adapter.js';
import { ResendMailClient } from './providers/resend/resend-mail.client.js';

@Module({
  providers: [
    MailService,
    {
      provide: MailAdapter,
      useClass: ResendMailAdapter
    },
    ResendMailClient,
  ],
  exports: [MailService],
})
export class MailModule {}
