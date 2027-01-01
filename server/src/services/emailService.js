const nodemailer = require('nodemailer');

function createTransporter() {
  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT) || 587;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;

  if (!host || !user || !pass) {
    return null;
  }

  return nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
  });
}

async function sendPasswordResetEmail({ to, resetUrl }) {
  const transporter = createTransporter();
  if (!transporter) {
    if (process.env.NODE_ENV !== 'test') {
      console.warn('SMTP is not configured; skipping password reset email delivery.');
    }
    return { sent: false };
  }

  const from = process.env.SMTP_FROM || process.env.SMTP_USER;
  await transporter.sendMail({
    from,
    to,
    subject: 'SkillXChange Password Reset',
    text: `You requested a password reset. Open this link within 20 minutes to set a new password:\n\n${resetUrl}\n\nIf you did not request this, you can safely ignore this email.`,
  });

  return { sent: true };
}

module.exports = { sendPasswordResetEmail };
