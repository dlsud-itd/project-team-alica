/**
 * Checkpoint Google Apps Script Mail Relay
 *
 * Deploy under the sender Gmail account (e.g. noreply.checkpoint.app@gmail.com):
 * 1. Open https://script.google.com and create a new project.
 * 2. Paste this file into Code.gs.
 * 3. Replace MAIL_SECRET below (or set Script Property `MAIL_SECRET`).
 * 4. Click Deploy -> New deployment -> Web app:
 *      - Execute as: Me
 *      - Who has access: Anyone
 * 5. Authorize Gmail permissions when prompted and copy the Web app URL (/exec).
 * 6. Set MAIL_DRIVER=apps-script, APPS_SCRIPT_MAIL_URL, and APPS_SCRIPT_MAIL_SECRET in .env / Render.
 */

const FALLBACK_MAIL_SECRET = 'REPLACE_WITH_LONG_RANDOM_SECRET';

function getConfiguredSecret_() {
  const propSecret = PropertiesService.getScriptProperties().getProperty('MAIL_SECRET');
  return (propSecret || FALLBACK_MAIL_SECRET).trim();
}

function jsonResponse_(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(
    ContentService.MimeType.JSON,
  );
}

function formatRecipients_(value) {
  if (!value) return '';
  return Array.isArray(value) ? value.filter(Boolean).join(', ') : String(value);
}

function doGet() {
  return jsonResponse_({
    ok: true,
    service: 'checkpoint-apps-script-mailer',
  });
}

function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonResponse_({ ok: false, error: 'Missing request body' });
    }

    const body = JSON.parse(e.postData.contents);
    const expectedSecret = getConfiguredSecret_();
    if (!expectedSecret || expectedSecret === 'REPLACE_WITH_LONG_RANDOM_SECRET') {
      return jsonResponse_({ ok: false, error: 'MAIL_SECRET is not configured in Apps Script' });
    }
    if (!body.secret || body.secret !== expectedSecret) {
      return jsonResponse_({ ok: false, error: 'Unauthorized' });
    }

    if (body.action === 'verify') {
      return jsonResponse_({
        ok: true,
        remainingDailyQuota: MailApp.getRemainingDailyQuota(),
      });
    }

    const to = formatRecipients_(body.to);
    if (!to || !body.subject) {
      return jsonResponse_({ ok: false, error: '"to" and "subject" are required' });
    }

    const mailOptions = {
      name: body.senderName || 'Checkpoint',
    };

    if (body.html) mailOptions.htmlBody = String(body.html);
    if (body.replyTo) mailOptions.replyTo = String(body.replyTo);
    const cc = formatRecipients_(body.cc);
    const bcc = formatRecipients_(body.bcc);
    if (cc) mailOptions.cc = cc;
    if (bcc) mailOptions.bcc = bcc;

    const inlineImages = {};
    const regularAttachments = [];
    const incomingAttachments = Array.isArray(body.attachments) ? body.attachments : [];

    for (var i = 0; i < incomingAttachments.length; i++) {
      var item = incomingAttachments[i];
      if (!item || !item.base64) continue;
      var bytes = Utilities.base64Decode(item.base64);
      var blob = Utilities.newBlob(
        bytes,
        item.contentType || 'application/octet-stream',
        item.filename || 'attachment',
      );
      if (item.inlineKey) {
        inlineImages[item.inlineKey] = blob;
      } else {
        regularAttachments.push(blob);
      }
    }

    if (Object.keys(inlineImages).length > 0) {
      mailOptions.inlineImages = inlineImages;
    }
    if (regularAttachments.length > 0) {
      mailOptions.attachments = regularAttachments;
    }

    GmailApp.sendEmail(to, String(body.subject), String(body.text || ''), mailOptions);

    return jsonResponse_({
      ok: true,
      messageId: 'gas-' + new Date().getTime(),
    });
  } catch (err) {
    return jsonResponse_({
      ok: false,
      error: err && err.message ? err.message : String(err),
    });
  }
}
