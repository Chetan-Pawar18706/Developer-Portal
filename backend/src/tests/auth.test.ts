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
let sentVerificationOtp = '';

jest.spyOn(mailService, 'sendOtpEmail').mockImplementation(async (_to, otp) => {
  sentOtp = otp;
});
jest
  .spyOn(mailService, 'sendEmailVerificationEmail')
  .mockImplementation(async (_to, otp) => {
    sentVerificationOtp = otp;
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
  sentVerificationOtp = '';
  await clearTestDatabase();
});

describe('POST /api/auth/register', () => {
  it('registers a client and queues email verification', async () => {
    const response = await request(app).post('/api/auth/register').send(newUser);

    expect(response.status).toBe(201);
    expect(response.body.success).toBe(true);
    expect(response.body.data).toMatchObject({
      email: newUser.email,
      verificationRequired: true,
    });
    expect(response.body.data.accessToken).toBeUndefined();
    expect(response.headers['set-cookie']).toBeUndefined();
    expect(sentVerificationOtp).toMatch(/^\d{6}$/);

    const user = await User.findOne({ email: newUser.email });

    expect(user).not.toBeNull();
    expect(user?.emailVerified).toBe(false);
    expect(user?.passwordHash).toBeUndefined();
  });

  it('ignores a client-supplied role and always creates a client', async () => {
    const response = await request(app)
      .post('/api/auth/register')
      .send({ ...newUser, role: 'admin' });

    expect(response.status).toBe(201);

    const user = await User.findOne({ email: newUser.email });
    expect(user?.role).toBe('client');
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

describe('email verification', () => {
  it('verifies the email address and starts a session', async () => {
    await request(app).post('/api/auth/register').send(newUser);

    const response = await request(app)
      .post('/api/auth/verify-email')
      .send({ email: newUser.email, otp: sentVerificationOtp });

    expect(response.status).toBe(200);
    expect(typeof response.body.data.accessToken).toBe('string');
    expect(response.body.data.user.emailVerified).toBe(true);
    expect(getRefreshCookie(response)).toContain(REFRESH_COOKIE_NAME);

    const user = await User.findOne({ email: newUser.email });
    expect(user?.emailVerified).toBe(true);
  });

  it('rejects an incorrect verification code', async () => {
    await request(app).post('/api/auth/register').send(newUser);

    const wrongOtp = sentVerificationOtp === '000000' ? '111111' : '000000';
    const response = await request(app)
      .post('/api/auth/verify-email')
      .send({ email: newUser.email, otp: wrongOtp });

    expect(response.status).toBe(400);
    expect(response.body.message).toContain('Invalid verification code');
  });

  it('resends verification codes without revealing account state', async () => {
    await request(app).post('/api/auth/register').send(newUser);

    const response = await request(app)
      .post('/api/auth/resend-email-verification')
      .send({ email: newUser.email });

    expect(response.status).toBe(200);
    expect(sentVerificationOtp).toMatch(/^\d{6}$/);

    const unknownResponse = await request(app)
      .post('/api/auth/resend-email-verification')
      .send({ email: 'missing@example.com' });

    expect(unknownResponse.status).toBe(200);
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

  it('blocks a user who has not verified their email address', async () => {
    await createUser({
      email: newUser.email,
      password: defaultPassword,
      emailVerified: false,
    });

    const response = await request(app)
      .post('/api/auth/login')
      .send({ email: newUser.email, password: defaultPassword });

    expect(response.status).toBe(403);
    expect(response.body.message).toContain('verify your email');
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
    const user = await createUser({ email: newUser.email });
    const loginResponse = await request(app)
      .post('/api/auth/login')
      .send({ email: user.email, password: defaultPassword });
    const accessToken = loginResponse.body.data.accessToken as string;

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
    const user = await createUser({ email: newUser.email });
    const loginResponse = await request(app)
      .post('/api/auth/login')
      .send({ email: user.email, password: defaultPassword });
    const firstRefreshCookie = getRefreshCookie(loginResponse);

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

  it('keeps multiple device sessions active independently', async () => {
    const user = await createUser({ email: newUser.email });
    const firstLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: user.email, password: defaultPassword });
    const secondLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: user.email, password: defaultPassword });

    const firstCookie = getRefreshCookie(firstLogin);
    const secondCookie = getRefreshCookie(secondLogin);
    expect(firstCookie).not.toBe(secondCookie);

    const firstRefresh = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', firstCookie);
    const secondRefresh = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', secondCookie);

    expect(firstRefresh.status).toBe(200);
    expect(secondRefresh.status).toBe(200);
    expect(getRefreshCookie(firstRefresh)).not.toBe(firstCookie);
    expect(getRefreshCookie(secondRefresh)).not.toBe(secondCookie);
  });

  it('rejects a request without a refresh cookie', async () => {
    const response = await request(app).post('/api/auth/refresh');

    expect(response.status).toBe(401);
  });
});

describe('POST /api/auth/logout', () => {
  it('clears the refresh cookie and invalidates the session', async () => {
    const user = await createUser({ email: newUser.email });
    const loginResponse = await request(app)
      .post('/api/auth/login')
      .send({ email: user.email, password: defaultPassword });
    const refreshCookie = getRefreshCookie(loginResponse);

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
