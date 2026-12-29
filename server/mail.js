import nodemailer from 'nodemailer';

// Codes go out from an ordinary Gmail address: MAIL_USER is the address, MAIL_PASS an app password made for this at myaccount.google.com/apppasswords.
export const mailReady = () => Boolean(process.env.MAIL_USER && process.env.MAIL_PASS);

export async function sendMail({ to, subject, text }) {
  const user = process.env.MAIL_USER.trim();
  // Google shows the app password in groups of four; the spaces are not part of it.
  const post = nodemailer.createTransport({ host: 'smtp.gmail.com', port: 465, secure: true, auth: { user, pass: process.env.MAIL_PASS.replace(/\s/g, '') }, connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 15000 });
  await post.sendMail({ from: { name: 'My Expense Diary', address: user }, to: { name: '', address: to }, subject, text });
}
