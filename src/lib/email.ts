import nodemailer from "nodemailer";

interface SendEmailOptions {
  to: string;
  subject: string;
  html: string;
}

export async function sendEmail({ to, subject, html }: SendEmailOptions) {
  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT || 587);
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  const from = process.env.EMAIL_FROM || "TaskForge <noreply@taskforge.dev>";

  // If SMTP credentials are not configured, only simulate in local development
  if (!user || !pass) {
    if (process.env.NODE_ENV === "development") {
      console.log("==========================================");
      console.log(`[TaskForge Email Service - Dev Console]`);
      console.log(`From: ${from}`);
      console.log(`To: ${to}`);
      console.log(`Subject: ${subject}`);
      console.log(`Body:\n${html}`);
      console.log("==========================================");
      return { simulated: true };
    }
    throw new Error("SMTP email service is not configured.");
  }

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: {
      user,
      pass,
    },
  });

  await transporter.sendMail({
    from,
    to,
    subject,
    html,
  });

  return { simulated: false };
}

