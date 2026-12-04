import type { TicketConfirmationDetails } from './mail.interfaces.js';

export interface GuestInvitationTemplateDetails {
  eventTitle: string;
  email: string;
  fullName: string;
  temporaryPassword?: string;
  ticketCode: string;
  qrCodeCid: string;
}

export interface OrganizerInvitationTemplateDetails {
  eventTitle: string;
  email: string;
  fullName: string;
  temporaryPassword: string;
  invitedBy?: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function baseEmailWrapper(title: string, contentHtml: string): string {
  const safeTitle = escapeHtml(title);
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${safeTitle}</title>
</head>
<body style="margin: 0; padding: 0; background-color: #f1f5f3; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1a1a1a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: #f1f5f3; padding: 32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width: 560px; background-color: #ffffff; border-radius: 12px; border: 1px solid #e2e5e9; overflow: hidden;">
          <tr>
            <td style="height: 4px; background-color: #1d9e75; font-size: 0; line-height: 0;">&nbsp;</td>
          </tr>
          <tr>
            <td style="padding: 22px 28px; background-color: #0f6e56; border-bottom: 1px solid #0d5c46; text-align: left;">
              <div style="font-size: 18px; font-weight: 700; color: #ffffff; letter-spacing: 0.08em; line-height: 1.2;">CHECKPOINT</div>
              <div style="margin-top: 4px; font-size: 12px; color: #c9ebe0; letter-spacing: 0.02em;">Event Management &amp; Attendance</div>
            </td>
          </tr>
          <tr>
            <td style="padding: 28px;">
              ${contentHtml}
            </td>
          </tr>
          <tr>
            <td style="padding: 16px 28px; background-color: #f1f5f3; border-top: 1px solid #e2e5e9; text-align: center;">
              <p style="margin: 0; font-size: 12px; color: #6b6b6b; line-height: 1.5;">
                Automated message from Checkpoint. Please do not reply directly to this email.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function detailRow(label: string, valueHtml: string, isLast = false): string {
  const borderStyle = isLast ? '' : ' border-bottom: 1px solid #e2e5e9;';
  return `
            <tr>
              <td style="padding: 10px 0;${borderStyle}">
                <div style="font-size: 11px; text-transform: uppercase; letter-spacing: 0.06em; color: #5f5e5a; font-weight: 600;">${escapeHtml(label)}</div>
                <div style="font-size: 14px; color: #1a1a1a; font-weight: 600; margin-top: 3px; line-height: 1.4;">${valueHtml}</div>
              </td>
            </tr>`;
}

function ticketPassBlock(ticketCode: string, qrCodeCid?: string): string {
  const safeCode = escapeHtml(ticketCode);
  const safeCid = qrCodeCid ? escapeHtml(qrCodeCid) : '';

  const qrRow = safeCid
    ? `
            <tr>
              <td align="center" style="padding-top: 16px; text-align: center;">
                <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin: 0 auto; background-color: #ffffff; border: 1px solid #d5e5df; border-radius: 10px;">
                  <tr>
                    <td style="padding: 10px;">
                      <img src="cid:${safeCid}" alt="Event ticket QR code" width="200" height="200" style="display: block; width: 200px; height: 200px;">
                    </td>
                  </tr>
                </table>
              </td>
            </tr>`
    : '';

  return `
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: #ffffff; border: 1px solid #d5e5df; border-radius: 10px; margin-top: 16px;">
      <tr>
        <td style="padding: 20px;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
            <tr>
              <td align="center" style="text-align: center;">
                <div style="font-size: 11px; text-transform: uppercase; letter-spacing: 0.06em; color: #5f5e5a; font-weight: 600;">Ticket Code</div>
                <div style="display: inline-block; margin-top: 8px; padding: 8px 16px; background-color: #e1f5ee; border: 1px solid #bfe2d6; border-radius: 6px; color: #0f6e56; font-size: 16px; font-weight: 700; letter-spacing: 0.08em; font-family: 'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace;">
                  ${safeCode}
                </div>
              </td>
            </tr>${qrRow}
          </table>
        </td>
      </tr>
    </table>`;
}

export function getWelcomeEmailTemplate(fullName: string): { html: string; text: string } {
  const safeName = escapeHtml(fullName);
  const text = `Welcome to Checkpoint, ${fullName}!\n\nYour account is now active. You can browse upcoming campus events, register for sessions, and keep your QR passes ready for check-in.\n\nBest regards,\nThe Checkpoint Team`;

  const html = baseEmailWrapper(
    'Welcome to Checkpoint',
    `
    <h1 style="margin: 0 0 10px; font-size: 20px; font-weight: 700; color: #1a1a1a; line-height: 1.3;">Welcome to Checkpoint, ${safeName}</h1>
    <p style="margin: 0 0 20px; font-size: 14px; line-height: 1.6; color: #5f5e5a;">
      Your account is active and ready. Here is what you can do next from your dashboard:
    </p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: #f1f5f3; border: 1px solid #d5e5df; border-radius: 10px; margin: 0 0 20px;">
      <tr>
        <td style="padding: 16px 20px;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
            ${detailRow('Browse Events', 'Discover upcoming campus summits, workshops, and seminars.')}
            ${detailRow('Register & Save Passes', 'Receive instant QR passes by email and in your attendee portal.')}
            ${detailRow('Fast Check-In', 'Keep your student or attendee ID up to date for checkpoint scanning.', true)}
          </table>
        </td>
      </tr>
    </table>
    <p style="margin: 0; font-size: 13px; line-height: 1.6; color: #6b6b6b;">
      Regards,<br>
      <strong style="color: #0f6e56;">The Checkpoint Team</strong>
    </p>
    `,
  );

  return { html, text };
}

export function getTicketConfirmationEmailTemplate(
  details: TicketConfirmationDetails,
  qrCodeCid?: string,
): { html: string; text: string } {
  const safeAttendee = escapeHtml(details.attendeeName);
  const safeTitle = escapeHtml(details.eventTitle);
  const safeVenue = escapeHtml(details.venueName);
  const safeStartDate = escapeHtml(details.startDate);

  const text = `Event Registration Confirmation\n\nHello ${details.attendeeName},\n\nYou are confirmed for "${details.eventTitle}".\nTicket Code: ${details.ticketCode}\nVenue: ${details.venueName}\nDate & Time: ${details.startDate}\n\n${qrCodeCid ? 'Your event QR ticket is attached to this email. ' : ''}Please present this ticket code or QR pass upon arrival.\n\nBest regards,\nThe Checkpoint Team`;

  const html = baseEmailWrapper(
    `Registration Confirmed: ${details.eventTitle}`,
    `
    <h1 style="margin: 0 0 10px; font-size: 20px; font-weight: 700; color: #1a1a1a; line-height: 1.3;">Your registration is confirmed</h1>
    <p style="margin: 0 0 20px; font-size: 14px; line-height: 1.6; color: #5f5e5a;">
      Hello <strong style="color: #1a1a1a;">${safeAttendee}</strong>, your spot for <strong style="color: #0f6e56;">${safeTitle}</strong> is reserved.
    </p>

    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: #f1f5f3; border: 1px solid #d5e5df; border-radius: 10px; margin: 0 0 20px;">
      <tr>
        <td style="padding: 16px 20px;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
            ${detailRow('Event', safeTitle)}
            ${detailRow('Venue', safeVenue)}
            ${detailRow('Date & Time', safeStartDate, true)}
          </table>
          ${ticketPassBlock(details.ticketCode, qrCodeCid)}
        </td>
      </tr>
    </table>

    <p style="margin: 0; font-size: 13px; line-height: 1.6; color: #6b6b6b;">
      Present this QR pass or ticket code at the entry scanner checkpoint when you arrive.
    </p>
    `,
  );

  return { html, text };
}

export function getGuestInvitationEmailTemplate(
  details: GuestInvitationTemplateDetails,
): { html: string; text: string } {
  const safeName = escapeHtml(details.fullName);
  const safeTitle = escapeHtml(details.eventTitle);
  const safeEmail = escapeHtml(details.email);
  const safePassword = details.temporaryPassword
    ? escapeHtml(details.temporaryPassword)
    : undefined;

  const textLines = [
    `Hello ${details.fullName},`,
    '',
    `You have been invited to ${details.eventTitle}.`,
    `Email: ${details.email}`,
  ];
  if (details.temporaryPassword) {
    textLines.push(`Temporary password: ${details.temporaryPassword}`);
  }
  textLines.push(`Event ticket: ${details.ticketCode}`);
  textLines.push('');
  textLines.push('Your event QR ticket is attached to this email.');
  textLines.push(
    details.temporaryPassword
      ? 'Sign in using these credentials. You will be required to change your password on your first login.'
      : 'Sign in to your account to view your pass.',
  );

  const accountRows = [
    detailRow('Email', safeEmail, !safePassword),
    safePassword
      ? detailRow(
          'Temporary Password',
          `<span style="font-family: 'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace; color: #0f6e56; background-color: #e1f5ee; border: 1px solid #bfe2d6; padding: 3px 8px; border-radius: 4px; font-size: 13px;">${safePassword}</span>`,
          true,
        )
      : '',
  ].join('');

  const footnote = safePassword
    ? 'Show this QR code when checking in. Sign in using the credentials above—you will be asked to change your password on your first login.'
    : 'Show this QR code when checking in. Sign in to your Checkpoint account anytime to view your event pass.';

  const html = baseEmailWrapper(
    `Invitation to ${details.eventTitle}`,
    `
    <h1 style="margin: 0 0 10px; font-size: 20px; font-weight: 700; color: #1a1a1a; line-height: 1.3;">You are invited to ${safeTitle}</h1>
    <p style="margin: 0 0 20px; font-size: 14px; line-height: 1.6; color: #5f5e5a;">
      Hello <strong style="color: #1a1a1a;">${safeName}</strong>, your attendee pass and account access are ready.
    </p>

    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: #f1f5f3; border: 1px solid #d5e5df; border-radius: 10px; margin: 0 0 20px;">
      <tr>
        <td style="padding: 16px 20px;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
            ${accountRows}
          </table>
          ${ticketPassBlock(details.ticketCode, details.qrCodeCid)}
        </td>
      </tr>
    </table>

    <p style="margin: 0; font-size: 13px; line-height: 1.6; color: #6b6b6b;">
      ${footnote}
    </p>
    `,
  );

  return { html, text: textLines.join('\n') };
}

export function getOrganizerInvitationEmailTemplate(
  details: OrganizerInvitationTemplateDetails,
): { html: string; text: string } {
  const safeName = escapeHtml(details.fullName);
  const safeTitle = escapeHtml(details.eventTitle);
  const safeEmail = escapeHtml(details.email);
  const safePassword = escapeHtml(details.temporaryPassword);
  const inviter = details.invitedBy ? ` by ${details.invitedBy}` : '';
  const safeInviter = details.invitedBy ? ` by ${escapeHtml(details.invitedBy)}` : '';

  const text = [
    `Hello ${details.fullName},`,
    '',
    `You have been invited${inviter} as a co-organizer for "${details.eventTitle}".`,
    `Email: ${details.email}`,
    `Temporary password: ${details.temporaryPassword}`,
    '',
    'Sign in to Checkpoint using these credentials. You will be required to change your password on your first login.',
  ].join('\n');

  const html = baseEmailWrapper(
    `Co-Organizer Invitation: ${details.eventTitle}`,
    `
    <h1 style="margin: 0 0 10px; font-size: 20px; font-weight: 700; color: #1a1a1a; line-height: 1.3;">Co-organizer invitation</h1>
    <p style="margin: 0 0 20px; font-size: 14px; line-height: 1.6; color: #5f5e5a;">
      Hello <strong style="color: #1a1a1a;">${safeName}</strong>, you have been invited${safeInviter} to collaborate as a co-organizer for <strong style="color: #0f6e56;">${safeTitle}</strong>.
    </p>

    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: #f1f5f3; border: 1px solid #d5e5df; border-radius: 10px; margin: 0 0 20px;">
      <tr>
        <td style="padding: 16px 20px;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
            ${detailRow('Event', safeTitle)}
            ${detailRow('Email', safeEmail)}
            ${detailRow(
              'Temporary Password',
              `<span style="font-family: 'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace; color: #0f6e56; background-color: #e1f5ee; border: 1px solid #bfe2d6; padding: 3px 8px; border-radius: 4px; font-size: 13px;">${safePassword}</span>`,
              true,
            )}
          </table>
        </td>
      </tr>
    </table>

    <p style="margin: 0; font-size: 13px; line-height: 1.6; color: #6b6b6b;">
      Sign in to Checkpoint using these credentials. You will be required to change your password on your first login.
    </p>
    `,
  );

  return { html, text };
}

export function getTestEmailTemplate(recipient: string, sentAt: string): { html: string; text: string } {
  const safeRecipient = escapeHtml(recipient);
  const safeSentAt = escapeHtml(sentAt);
  const text = `Checkpoint SMTP Test Email\n\nRecipient: ${recipient}\nSent At: ${sentAt}\n\nYour email service is configured and transmitting messages.`;

  const html = baseEmailWrapper(
    'Checkpoint SMTP Test Email',
    `
    <h1 style="margin: 0 0 10px; font-size: 20px; font-weight: 700; color: #1a1a1a; line-height: 1.3;">Email delivery is working</h1>
    <p style="margin: 0 0 20px; font-size: 14px; line-height: 1.6; color: #5f5e5a;">
      Your Checkpoint SMTP configuration is connected and ready to deliver attendee passes and account notifications.
    </p>

    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: #f1f5f3; border: 1px solid #d5e5df; border-radius: 10px; margin: 0 0 20px;">
      <tr>
        <td style="padding: 16px 20px;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
            ${detailRow('Recipient', safeRecipient)}
            ${detailRow('Timestamp', safeSentAt)}
            ${detailRow('Status', '<span style="color: #0f6e56;">Connected &amp; Operational</span>', true)}
          </table>
        </td>
      </tr>
    </table>

    <p style="margin: 0; font-size: 13px; line-height: 1.6; color: #6b6b6b;">
      This test confirms outbound delivery across welcome emails, ticket confirmations, guest invitations, and password resets.
    </p>
    `,
  );

  return { html, text };
}

export function getPasswordResetEmailTemplate(
  fullName: string,
  code: string,
): { html: string; text: string } {
  const safeName = escapeHtml(fullName);
  const safeCode = escapeHtml(code);
  const text = `Hi ${fullName},

We received a request to reset your Checkpoint account password.

Your verification code is: ${code}

This code expires in 15 minutes. If you did not request a password reset, you can safely ignore this email.`;

  const html = baseEmailWrapper(
    'Reset Your Password - Checkpoint',
    `
    <h1 style="margin: 0 0 10px; font-size: 20px; font-weight: 700; color: #1a1a1a; line-height: 1.3;">Reset your password</h1>
    <p style="margin: 0 0 20px; font-size: 14px; line-height: 1.6; color: #5f5e5a;">
      Hi <strong style="color: #1a1a1a;">${safeName}</strong>, enter the verification code below on the login screen to choose a new password:
    </p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: #f1f5f3; border: 1px solid #bfe2d6; border-radius: 10px; margin: 0 0 20px;">
      <tr>
        <td style="padding: 22px 20px; text-align: center;">
          <div style="font-size: 11px; text-transform: uppercase; letter-spacing: 0.06em; color: #5f5e5a; font-weight: 600; margin-bottom: 8px;">Verification Code</div>
          <span style="font-size: 30px; font-weight: 700; letter-spacing: 6px; color: #0f6e56; font-family: 'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace;">${safeCode}</span>
        </td>
      </tr>
    </table>
    <p style="margin: 0; font-size: 13px; color: #6b6b6b; line-height: 1.6;">
      This code expires in 15 minutes. If you did not request a password reset, you can safely ignore this email.
    </p>
    `,
  );

  return { html, text };
}
