import { Module } from '@nestjs/common';
import { EventsController } from './events.controller.js';
import { EventsService } from './events.service.js';
import { PrismaModule } from '../../prisma/prisma.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { CertificatesModule } from '../certificates/certificates.module.js';
import { MailModule } from '../mail/mail.module.js';
import { GuestInvitationMailer } from './guest-invitation-mailer.service.js';

@Module({
  imports: [PrismaModule, AuthModule, CertificatesModule, MailModule],
  controllers: [EventsController],
  providers: [EventsService, GuestInvitationMailer],
  exports: [EventsService],
})
export class EventsModule {}
