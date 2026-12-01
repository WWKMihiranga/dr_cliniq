import 'server-only';
import nodemailer, { type Transporter } from 'nodemailer';
import { brand } from '@/config/brand';

let post: Transporter | null = null;
/** Email is optional. Without it, links are copied and sent by hand. */
export const mailReady = () => Boolean(process.env.SMTP_URL && process.env.MAIL_FROM);

/** Plain words, one link. Never patient details. */
export async function sendMail(to: string, subject: string, text: string): Promise<boolean> {
  if (!mailReady()) return false;
  post ??= nodemailer.createTransport(process.env.SMTP_URL, { connectionTimeout: 10_000, socketTimeout: 20_000 } as object);
  try {
    await post.sendMail({ from: `"${brand.name}" <${process.env.MAIL_FROM}>`, to, subject: `${subject} | ${brand.name}`, text });
    return true;
  } catch (error) {
    console.error('Email failed:', error instanceof Error ? error.message : error);
    return false;
  }
}
