import { Injectable } from '@nestjs/common';
import { MailAdapter } from './mail.adapter.js';
import { type SendMailInput } from './mail.interface.js';

@Injectable()
export class MailService {
  constructor(private readonly mailAdapter: MailAdapter) {}

  async send(input: SendMailInput): Promise<void> {
    await this.mailAdapter.send(input);
  }
}
