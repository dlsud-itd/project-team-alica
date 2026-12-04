import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MailService } from './mail.service.js';
import { MailController } from './mail.controller.js';
import { MAIL_PROVIDER } from './mail.constants.js';
import { AppsScriptMailProvider } from './providers/apps-script-mail.provider.js';
import { SmtpMailProvider } from './providers/smtp-mail.provider.js';
import { MockMailProvider } from './providers/mock-mail.provider.js';

@Module({
  controllers: [MailController],
  providers: [
    {
      provide: MAIL_PROVIDER,
      useFactory: (config: ConfigService) => {
        const driver = (config.get<string>('MAIL_DRIVER') || '').toLowerCase().trim();
        const smtpUser = config.get<string>('SMTP_USER');
        const appsScriptUrl = config.get<string>('APPS_SCRIPT_MAIL_URL');
        const nodeEnv = config.get<string>('NODE_ENV');

        // Use mock provider if explicitly configured, or in test environment when no mail driver credentials exist
        if (driver === 'mock' || (nodeEnv === 'test' && !smtpUser && !appsScriptUrl)) {
          return new MockMailProvider();
        }

        if (driver === 'apps-script' || (!driver && appsScriptUrl)) {
          return new AppsScriptMailProvider(config);
        }

        return new SmtpMailProvider(config);
      },
      inject: [ConfigService],
    },
    MailService,
  ],
  exports: [MailService, MAIL_PROVIDER],
})
export class MailModule {}
