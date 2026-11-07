export interface BaseMailOptions {
  from: string;
}

export interface ResendMailOptions extends BaseMailOptions {
  provider: 'resend';
  options: {
    apiKey: string;
    baseUrl?: string;
    timeoutMs?: number;
  };
}

export type MailOptions = ResendMailOptions;

export interface SendMailInput {
  to: string;
  subject: string;
  text: string;
  messageId: string;
}
