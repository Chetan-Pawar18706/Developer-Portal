import request from 'supertest';
import { app } from '../app';
import { ContactMessage, type ContactMessageDocument } from '../models/contact.model';
import * as emailService from '../services/email.service';
import { bearerToken, createUser } from '../tests/factories';
import { clearTestDatabase, startTestDatabase, stopTestDatabase } from '../tests/test-db';

const validMessage = {
  name: 'Jane Client',
  email: 'jane@example.com',
  subject: 'Question about delivery',
  message: 'Could you share the current delivery timeline for our project?',
};

function sendMessage(overrides: Partial<typeof validMessage> = {}, forwardedFor?: string) {
  const req = request(app).post('/api/contact');

  if (forwardedFor) {
    req.set('X-Forwarded-For', forwardedFor);
  }

  return req.send({ ...validMessage, ...overrides });
}

async function createStoredMessage(status: 'new' | 'read' | 'resolved' = 'new') {
  const message: ContactMessageDocument = await ContactMessage.create({
    ...validMessage,
    status,
    ip: '203.0.113.5',
    userAgent: 'Jest',
  });

  return message;
}

beforeAll(async () => {
  await startTestDatabase();
});

afterAll(async () => {
  await stopTestDatabase();
});

afterEach(async () => {
  jest.restoreAllMocks();
  await clearTestDatabase();
});

describe('POST /api/contact', () => {
  it('saves a valid public message and hides request metadata', async () => {
    const response = await sendMessage();

    expect(response.status).toBe(201);
    expect(response.body.success).toBe(true);
    expect(response.body.data.message).toMatchObject({
      name: validMessage.name,
      email: validMessage.email,
      subject: validMessage.subject,
      status: 'new',
    });
    expect(response.body.data.message.ip).toBeUndefined();
    expect(response.body.data.message.userAgent).toBeUndefined();

    const stored = await ContactMessage.findOne({ email: validMessage.email });
    expect(stored).not.toBeNull();
    expect(stored?.ip).toBeTruthy();
    expect(stored?.userAgent).toBeTruthy();
  });

  it('rejects invalid fields with validation details', async () => {
    const response = await sendMessage({
      name: 'J',
      email: 'not-an-email',
      subject: 'x',
      message: 'short',
    });

    expect(response.status).toBe(422);
    expect(response.body.success).toBe(false);
    expect(response.body.details.length).toBeGreaterThanOrEqual(4);
    expect(await ContactMessage.countDocuments()).toBe(0);
  });

  it('silently ignores honeypot submissions', async () => {
    const response = await request(app)
      .post('/api/contact')
      .send({ ...validMessage, website: 'spam-bot' });

    expect(response.status).toBe(201);
    expect(response.body.data.message).toBeNull();
    expect(await ContactMessage.countDocuments()).toBe(0);
  });

  it('sanitizes rich text before storing it', async () => {
    const response = await sendMessage({
      message: 'Hello <script>alert(1)</script> from the website form.',
    });

    expect(response.status).toBe(201);
    expect(response.body.data.message.message).not.toContain('<script>');
    expect(response.body.data.message.message).toContain('Hello');
  });

  it('keeps the saved message when email delivery fails', async () => {
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    jest
      .spyOn(emailService, 'sendNotificationEmail')
      .mockRejectedValue(new Error('SMTP offline'));

    const response = await sendMessage({}, '203.0.113.77');

    expect(response.status).toBe(201);
    expect(await ContactMessage.countDocuments()).toBe(1);
    expect(errorSpy).toHaveBeenCalled();
  });

  it('rate limits repeated submissions by IP', async () => {
    const statuses: number[] = [];

    for (let index = 0; index < 6; index += 1) {
      const response = await sendMessage({}, '203.0.113.99');
      statuses.push(response.status);
    }

    expect(statuses).toEqual([201, 201, 201, 201, 201, 429]);
  });
});

describe('admin contact routes', () => {
  it('allows only admins to list messages and filter by status', async () => {
    await createStoredMessage('new');
    await createStoredMessage('resolved');

    const admin = await createUser({ email: 'admin@example.com', role: 'admin' });
    const client = await createUser({ email: 'client@example.com', role: 'client' });

    const denied = await request(app)
      .get('/api/contact')
      .set('Authorization', bearerToken(client));
    expect(denied.status).toBe(403);

    const unauthenticated = await request(app).get('/api/contact');
    expect(unauthenticated.status).toBe(401);

    const list = await request(app)
      .get('/api/contact')
      .set('Authorization', bearerToken(admin))
      .query({ status: 'resolved', page: 1, limit: 10 });

    expect(list.status).toBe(200);
    expect(list.body.data.total).toBe(1);
    expect(list.body.data.data).toHaveLength(1);
    expect(list.body.data.data[0].status).toBe('resolved');
    expect(list.body.data.data[0].ip).toBe('203.0.113.5');
  });

  it('allows only admins to update status', async () => {
    const message = await createStoredMessage();
    const admin = await createUser({ email: 'admin@example.com', role: 'admin' });
    const developer = await createUser({ email: 'developer@example.com', role: 'developer' });

    const denied = await request(app)
      .patch(`/api/contact/${message.id}/status`)
      .set('Authorization', bearerToken(developer))
      .send({ status: 'read' });
    expect(denied.status).toBe(403);

    const updated = await request(app)
      .patch(`/api/contact/${message.id}/status`)
      .set('Authorization', bearerToken(admin))
      .send({ status: 'read' });

    expect(updated.status).toBe(200);
    expect(updated.body.data.message.status).toBe('read');
    expect(await ContactMessage.findById(message.id).then((item) => item?.status)).toBe('read');
  });

  it('rejects invalid identifiers and status values', async () => {
    const message = await createStoredMessage();
    const admin = await createUser({ email: 'admin@example.com', role: 'admin' });

    const badId = await request(app)
      .patch('/api/contact/not-an-id/status')
      .set('Authorization', bearerToken(admin))
      .send({ status: 'read' });
    expect(badId.status).toBe(422);

    const badStatus = await request(app)
      .patch(`/api/contact/${message.id}/status`)
      .set('Authorization', bearerToken(admin))
      .send({ status: 'archived' });
    expect(badStatus.status).toBe(422);
  });
});
