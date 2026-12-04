import { ConfigService } from '@nestjs/config';
import { AppsScriptMailProvider } from '../dist/modules/mail/providers/apps-script-mail.provider.js';
import { SmtpMailProvider } from '../dist/modules/mail/providers/smtp-mail.provider.js';
import { MailService } from '../dist/modules/mail/mail.service.js';

const driver = (process.env.MAIL_DRIVER || '').toLowerCase().trim();
const appsScriptUrl = (process.env.APPS_SCRIPT_MAIL_URL || '').trim();
const useAppsScript = driver === 'apps-script' || (!driver && Boolean(appsScriptUrl));
const recipient = process.argv[2] || process.env.SMTP_USER;

console.log('--- Checkpoint Mail Verification Script ---');
console.log(`Driver:   ${useAppsScript ? 'apps-script (HTTPS Port 443)' : driver || 'smtp'}`);
if (useAppsScript) {
  console.log(`Endpoint: ${appsScriptUrl || '(not set)'}`);
} else {
  const host = process.env.SMTP_HOST || 'smtp.gmail.com';
  const port = Number(process.env.SMTP_PORT) || 465;
  const secure = process.env.SMTP_SECURE === 'true' || port === 465;
  console.log(`Host:     ${host}:${port} (secure: ${secure})`);
  console.log(`User:     ${process.env.SMTP_USER || '(not set)'}`);
  console.log(`From:     ${process.env.SMTP_FROM || process.env.SMTP_USER || '(not set)'}`);
}
console.log(`To:       ${recipient || '(not set)'}`);
console.log('-------------------------------------------\n');

if (!recipient) {
  console.error('Error: Pass a recipient email (e.g. npm run mail:test -- you@example.com).');
  process.exitCode = 1;
}

const config = new ConfigService(process.env);
const provider = useAppsScript
  ? new AppsScriptMailProvider(config)
  : new SmtpMailProvider(config);
const mailService = new MailService(provider);

async function main() {
  try {
    console.log('[1/2] Verifying mail provider connection & credentials...');
    const verification = await mailService.verifyConnection();
    if (!verification.connected) {
      throw new Error(verification.message);
    }
    console.log(`      ${verification.message}\n`);

    console.log(`[2/2] Sending themed Ticket Confirmation preview to "${recipient}"...`);
    const result = await mailService.sendTicketConfirmation(recipient, {
      attendeeName: 'Checkpoint Preview',
      eventTitle: 'Campus Tech Summit 2026',
      ticketCode: 'CHK-48213907752',
      qrPayload: 'CHK-48213907752',
      venueName: 'Grand Auditorium',
      startDate: 'Dec 10, 2026, 9:00 AM',
    });

    if (!result.success) {
      throw new Error(result.error || 'Unknown mail error');
    }

    console.log('      Email successfully dispatched!');
    console.log(`      Message ID: ${result.messageId}`);
    console.log('\nAll checks passed! Your email service is ready.');
  } catch (err) {
    console.error('\nTransmission failed:');
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
  }
}

if (recipient) {
  main();
}
