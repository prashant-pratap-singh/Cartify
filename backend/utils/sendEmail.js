const nodemailer = require('nodemailer');
const AppError = require('./AppError');
const { isProduction, isTest } = require('../config/env');

// Emails captured when no mail credentials are configured outside production.
// Tests read verification codes from here.
const outbox = [];

let transporter;
const isEmailConfigured = () => Boolean(process.env.EMAIL_USER && process.env.EMAIL_PASS);

function getTransporter() {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      service: process.env.EMAIL_SERVICE || 'gmail',
      auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS, // Gmail: an App Password, not the account password
      },
    });
  }
  return transporter;
}

// Throws on failure; callers decide whether a failed email is fatal.
const sendEmail = async ({ email, subject, message, text }) => {
  if (!isEmailConfigured()) {
    if (isProduction()) {
      throw new AppError(503, 'Email delivery is not configured', 'EMAIL_NOT_CONFIGURED');
    }
    outbox.push({ to: email, subject, html: message, text });
    if (!isTest()) {
      console.log(`[email:dev] To: ${email} | ${subject}\n${text || message.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()}`);
    }
    return;
  }

  try {
    await getTransporter().sendMail({
      from: `"Cartify Support" <${process.env.EMAIL_USER}>`,
      to: email,
      subject,
      html: message,
      text,
    });
  } catch (error) {
    console.error(`Failed to send email to ${email}: ${error.message}`);
    throw new AppError(502, 'Could not send email, please try again shortly', 'EMAIL_SEND_FAILED');
  }
};

// Fire-and-forget variant for non-critical notifications (order updates):
// a mail outage must not fail an already-completed payment or status change.
sendEmail.quietly = (args) =>
  sendEmail(args).catch((err) => {
    if (!isTest()) console.error(`Notification email not sent: ${err.message}`);
  });

sendEmail.outbox = outbox;
sendEmail.isEmailConfigured = isEmailConfigured;

module.exports = sendEmail;
