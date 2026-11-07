import { type SendMailInput } from './mail.interface.js';

export abstract class MailAdapter {
  abstract send(input: SendMailInput): Promise<void>;
}
