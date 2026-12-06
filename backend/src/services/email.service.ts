import { enqueueEmail } from './emailQueue.service';
import {
  EMAIL_LOGO_ATTACHMENT,
  EMAIL_LOGO_CID,
  escapeHtml,
  getTransporter,
  renderNotificationEmail,
} from './emailTransport.service';

export {
  EMAIL_LOGO_ATTACHMENT,
  EMAIL_LOGO_CID,
  escapeHtml,
  getTransporter,
  renderNotificationEmail,
};

export interface NotificationEmailInput {
  to: string;
  subject: string;
  title: string;
  message: string;
  link: string;
}

export async function sendNotificationEmail(input: NotificationEmailInput): Promise<void> {
  await enqueueEmail({
    to: input.to,
    subject: input.subject,
    text: `${input.title}\n\n${input.message}\n\n${input.link}`,
    html: renderNotificationEmail({
      title: input.title,
      message: input.message,
      link: input.link,
    }),
  });
}
