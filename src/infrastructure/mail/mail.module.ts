import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MailAdapter } from './mail.adapter.js';
import resendMailConfig from './resend/resend-mail.config.js';
import { MailService } from './mail.service.js';
import { ResendMailAdapter } from './resend/resend-mail.adapter.js';
import { ResendMailClient } from './resend/resend-mail.client.js';

@Module({
  imports: [ConfigModule.forFeature(resendMailConfig)],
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
