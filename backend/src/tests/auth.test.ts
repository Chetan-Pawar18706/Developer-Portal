import request from 'supertest';
import { app } from '../app';
import { PasswordReset } from '../models/passwordReset.model';
import { User } from '../models/user.model';
import * as mailService from '../services/mail.service';
import { REFRESH_COOKIE_NAME } from '../utils/cookies';
import { createUser, defaultPassword } from './factories';
import { clearTestDatabase, startTestDatabase, stopTestDatabase } from './test-db';

const newUser = {
  name: 'Jane Client',
  email: 'jane@example.com',
  password: defaultPassword,
};

let sentOtp = '';

jest.spyOn(mailService, 'sendOtpEmail').mockImplementation(async (_to, otp) => {
  sentOtp = otp;
});
jest.spyOn(mailService, 'sendPasswordChangedEmail').mockResolvedValue();

function getRefreshCookie(response: request.Response): string {
  const setCookie: unknown = response.headers['set-cookie'];
  const cookies = Array.isArray(setCookie)
    ? (setCookie as string[])
    : typeof setCookie === 'string'
      ? [setCookie]
      : [];

  const refreshCookie = cookies.find((cookie) =>
    cookie.startsWith(`${REFRESH_COOKIE_NAME}=`),
  );

  if (!refreshCookie) {
    throw new Error('Refresh cookie was not set');
  }

  return refreshCookie.split(';')[0];
}

beforeAll(async () => {
  await startTestDatabase();
});

afterAll(async () => {
  await stopTestDatabase();
});

afterEach(async () => {
  sentOtp = '';
  await clearTestDatabase();
});

describe('POST /api/auth/register', () => {
  it('registers a client and returns tokens', async () => {
    const response = await request(app).post('/api/auth/register').send(newUser);

    expect(response.status).toBe(201);
    expect(response.body.success).toBe(true);
    expect(response.body.data.user).toMatchObject({
      name: newUser.name,
      email: newUser.email,
      role: 'client',
      isActive: true,
    });
    expect(response.body.data.user.passwordHash).toBeUndefined();
    expect(typeof response.body.data.accessToken).toBe('string');
    expect(getRefreshCookie(response)).toContain(REFRESH_COOKIE_NAME);
  });

  it('ignores a client-supplied role and always creates a client', async () => {
    const response = await request(app)
      .post('/api/auth/register')
      .send({ ...newUser, role: 'admin' });

    expect(response.status).toBe(201);
    expect(response.body.data.user.role).toBe('client');
  });

  it('rejects a duplicate email with 409', async () => {
    await request(app).post('/api/auth/register').send(newUser);
    const response = await request(app).post('/api/auth/register').send(newUser);

    expect(response.status).toBe(409);
    expect(response.body.success).toBe(false);
  });

  it('returns validation errors for invalid input', async () => {
    const response = await request(app)
      .post('/api/auth/register')
      .send({ name: 'J', email: 'not-an-email', password: 'short' });

    expect(response.status).toBe(422);
    expect(response.body.success).toBe(false);
    expect(response.body.details.length).toBeGreaterThan(0);
  });

  it('stores the password as a hash', async () => {
    await request(app).post('/api/auth/register').send(newUser);

    const user = await User.findOne({ email: newUser.email }).select('+passwordHash');

    expect(user).not.toBeNull();
    expect(user?.passwordHash).not.toBe(defaultPassword);
    await expect(user?.comparePassword(defaultPassword)).resolves.toBe(true);
  });
});

describe('POST /api/auth/login', () => {
  it('logs in with valid credentials', async () => {
    await createUser({ email: newUser.email, password: defaultPassword });

    const response = await request(app)
      .post('/api/auth/login')
      .send({ email: newUser.email, password: defaultPassword });

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.data.user.email).toBe(newUser.email);
    expect(typeof response.body.data.accessToken).toBe('string');
    expect(getRefreshCookie(response)).toContain(REFRESH_COOKIE_NAME);
  });

  it('rejects a wrong password with 401', async () => {
    await createUser({ email: newUser.email, password: defaultPassword });

    const response = await request(app)
      .post('/api/auth/login')
      .send({ email: newUser.email, password: 'WrongPassword123!' });

    expect(response.status).toBe(401);
    expect(response.body.success).toBe(false);
  });

  it('rejects an unknown email with 401', async () => {
    const response = await request(app)
      .post('/api/auth/login')
      .send({ email: 'nobody@example.com', password: defaultPassword });

    expect(response.status).toBe(401);
  });

  it('blocks an inactive user', async () => {
    await createUser({ email: newUser.email, password: defaultPassword, isActive: false });

    const response = await request(app)
      .post('/api/auth/login')
      .send({ email: newUser.email, password: defaultPassword });

    expect(response.status).toBe(403);
    expect(response.body.message).toBe('Account is deactivated');
  });

  it('returns a validation error when the password is missing', async () => {
    const response = await request(app)
      .post('/api/auth/login')
      .send({ email: newUser.email });

    expect(response.status).toBe(422);
    expect(response.body.success).toBe(false);
  });
});

describe('GET /api/auth/me', () => {
  it('returns the current user for a valid access token', async () => {
    const registerResponse = await request(app)
      .post('/api/auth/register')
      .send(newUser);
    const accessToken = registerResponse.body.data.accessToken as string;

    const response = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${accessToken}`);

    expect(response.status).toBe(200);
    expect(response.body.data.user.email).toBe(newUser.email);
    expect(response.body.data.user.passwordHash).toBeUndefined();
  });

  it('requires an access token', async () => {
    const response = await request(app).get('/api/auth/me');

    expect(response.status).toBe(401);
  });

  it('rejects an invalid access token', async () => {
    const response = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Bearer invalid-token');

    expect(response.status).toBe(401);
  });
});

describe('POST /api/auth/refresh', () => {
  it('rotates the refresh token and invalidates the previous one', async () => {
    const registerResponse = await request(app)
      .post('/api/auth/register')
      .send(newUser);
    const firstRefreshCookie = getRefreshCookie(registerResponse);

    const refreshResponse = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', firstRefreshCookie);

    expect(refreshResponse.status).toBe(200);
    expect(typeof refreshResponse.body.data.accessToken).toBe('string');

    const secondRefreshCookie = getRefreshCookie(refreshResponse);
    expect(secondRefreshCookie).not.toBe(firstRefreshCookie);

    const reuseResponse = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', firstRefreshCookie);

    expect(reuseResponse.status).toBe(401);
  });

  it('rejects a request without a refresh cookie', async () => {
    const response = await request(app).post('/api/auth/refresh');

    expect(response.status).toBe(401);
  });
});

describe('POST /api/auth/logout', () => {
  it('clears the refresh cookie and invalidates the session', async () => {
    const registerResponse = await request(app)
      .post('/api/auth/register')
      .send(newUser);
    const refreshCookie = getRefreshCookie(registerResponse);

    const logoutResponse = await request(app)
      .post('/api/auth/logout')
      .set('Cookie', refreshCookie);

    expect(logoutResponse.status).toBe(200);
    const clearedCookie = String(logoutResponse.headers['set-cookie'] ?? '');
    expect(clearedCookie).toContain(`${REFRESH_COOKIE_NAME}=;`);

    const refreshResponse = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', refreshCookie);

    expect(refreshResponse.status).toBe(401);
  });
});

describe('password reset with OTP', () => {
  it('stores a hashed OTP and responds generically for a known email', async () => {
    const user = await createUser({ email: newUser.email });

    const response = await request(app)
      .post('/api/auth/forgot-password/send-otp')
      .send({ email: user.email });

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(sentOtp).toMatch(/^\d{6}$/);

    const stored = await PasswordReset.findOne({ email: user.email }).select('+otpHash');

    expect(stored).not.toBeNull();
    expect(stored?.otpHash).toBeTruthy();
    expect(stored?.otpHash).not.toBe(sentOtp);
    expect(stored?.expiresAt.getTime() ?? 0).toBeGreaterThan(Date.now());
    expect(stored?.attempts).toBe(0);
  });

  it('does not reveal whether an email exists', async () => {
    const response = await request(app)
      .post('/api/auth/forgot-password/send-otp')
      .send({ email: 'missing@example.com' });

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(await PasswordReset.countDocuments()).toBe(0);
  });

  it('verifies the OTP, resets the password and signs out existing sessions', async () => {
    const user = await createUser({ email: newUser.email });
    const loginResponse = await request(app)
      .post('/api/auth/login')
      .send({ email: user.email, password: defaultPassword });
    const refreshCookie = getRefreshCookie(loginResponse);

    await request(app)
      .post('/api/auth/forgot-password/send-otp')
      .send({ email: user.email });

    const verifyResponse = await request(app)
      .post('/api/auth/forgot-password/verify-otp')
      .send({ email: user.email, otp: sentOtp });

    expect(verifyResponse.status).toBe(200);
    expect(typeof verifyResponse.body.data.resetToken).toBe('string');

    const resetResponse = await request(app)
      .post('/api/auth/forgot-password/reset')
      .send({
        resetToken: verifyResponse.body.data.resetToken as string,
        password: 'NewPassword123!',
      });

    expect(resetResponse.status).toBe(200);
    expect(String(resetResponse.headers['set-cookie'] ?? '')).toContain(
      `${REFRESH_COOKIE_NAME}=;`,
    );

    const refreshResponse = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', refreshCookie);

    expect(refreshResponse.status).toBe(401);

    const oldLoginResponse = await request(app)
      .post('/api/auth/login')
      .send({ email: user.email, password: defaultPassword });
    expect(oldLoginResponse.status).toBe(401);

    const newLoginResponse = await request(app)
      .post('/api/auth/login')
      .send({ email: user.email, password: 'NewPassword123!' });
    expect(newLoginResponse.status).toBe(200);
  });

  it('rejects an access token on the reset endpoint', async () => {
    const user = await createUser({ email: newUser.email });
    const loginResponse = await request(app)
      .post('/api/auth/login')
      .send({ email: user.email, password: defaultPassword });

    const response = await request(app)
      .post('/api/auth/forgot-password/reset')
      .send({
        resetToken: loginResponse.body.data.accessToken as string,
        password: 'NewPassword123!',
      });

    expect(response.status).toBe(401);
  });

  it('rejects an expired OTP and removes it', async () => {
    const user = await createUser({ email: newUser.email });

    await request(app)
      .post('/api/auth/forgot-password/send-otp')
      .send({ email: user.email });

    await PasswordReset.updateOne(
      { email: user.email },
      { $set: { expiresAt: new Date(Date.now() - 1000) } },
    );

    const response = await request(app)
      .post('/api/auth/forgot-password/verify-otp')
      .send({ email: user.email, otp: sentOtp });

    expect(response.status).toBe(400);
    expect(response.body.message).toContain('expired');
    expect(await PasswordReset.countDocuments()).toBe(0);
  });

  it('invalidates the OTP after five wrong attempts', async () => {
    const user = await createUser({ email: newUser.email });

    await request(app)
      .post('/api/auth/forgot-password/send-otp')
      .send({ email: user.email });

    const wrongOtp = sentOtp === '000000' ? '111111' : '000000';

    for (let attempt = 1; attempt <= 4; attempt += 1) {
      const response = await request(app)
        .post('/api/auth/forgot-password/verify-otp')
        .send({ email: user.email, otp: wrongOtp });

      expect(response.status).toBe(400);
    }

    const finalResponse = await request(app)
      .post('/api/auth/forgot-password/verify-otp')
      .send({ email: user.email, otp: wrongOtp });

    expect(finalResponse.status).toBe(429);
    expect(await PasswordReset.countDocuments()).toBe(0);
  });

  it('enforces the 60-second resend cooldown', async () => {
    const user = await createUser({ email: newUser.email });

    await request(app)
      .post('/api/auth/forgot-password/send-otp')
      .send({ email: user.email });

    const tooSoon = await request(app)
      .post('/api/auth/forgot-password/resend-otp')
      .send({ email: user.email });

    expect(tooSoon.status).toBe(429);

    await PasswordReset.updateOne(
      { email: user.email },
      { $set: { lastSentAt: new Date(Date.now() - 61_000) } },
    );

    const resendResponse = await request(app)
      .post('/api/auth/forgot-password/resend-otp')
      .send({ email: user.email });

    expect(resendResponse.status).toBe(200);
    expect(sentOtp).toMatch(/^\d{6}$/);
  });

  it('deletes the OTP when email delivery fails', async () => {
    const user = await createUser({ email: newUser.email });
    jest
      .spyOn(mailService, 'sendOtpEmail')
      .mockRejectedValueOnce(new Error('SMTP unavailable'));

    const response = await request(app)
      .post('/api/auth/forgot-password/send-otp')
      .send({ email: user.email });

    expect(response.status).toBe(502);
    expect(await PasswordReset.countDocuments()).toBe(0);
  });
});
