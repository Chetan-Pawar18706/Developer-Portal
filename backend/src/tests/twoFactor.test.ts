import request from 'supertest';
import { app } from '../app';
import { REFRESH_COOKIE_NAME } from '../utils/cookies';
import { generateTotpCode } from '../utils/totp';
import { bearerToken, createUser, defaultPassword } from './factories';
import type { UserDocument } from '../models/user.model';
import { clearTestDatabase, startTestDatabase, stopTestDatabase } from './test-db';

const email = 'two-factor@example.com';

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

async function enableTwoFactor(user: UserDocument): Promise<{
  secret: string;
  backupCodes: string[];
}> {
  const authorization = bearerToken(user);
  const setupResponse = await request(app)
    .post('/api/auth/2fa/setup')
    .set('Authorization', authorization)
    .send({});

  expect(setupResponse.status).toBe(200);
  expect(setupResponse.body.data.qrCodeDataUrl).toMatch(/^data:image\/png;base64,/);
  expect(setupResponse.body.data.otpauthUrl).toContain('otpauth://totp/');

  const secret = setupResponse.body.data.secret as string;
  const code = generateTotpCode(secret);
  const enableResponse = await request(app)
    .post('/api/auth/2fa/enable')
    .set('Authorization', authorization)
    .send({ code });

  expect(enableResponse.status).toBe(200);

  return {
    secret,
    backupCodes: enableResponse.body.data.backupCodes as string[],
  };
}

async function getWrongTotpCode(secret: string): Promise<string> {
  const currentCode = generateTotpCode(secret);

  return currentCode === '000000' ? '111111' : '000000';
}

async function createTwoFactorChallenge(): Promise<{
  challengeToken: string;
  secret: string;
  backupCodes: string[];
}> {
  const user = await createUser({ email, password: defaultPassword });
  const { secret, backupCodes } = await enableTwoFactor(user);
  const loginResponse = await request(app)
    .post('/api/auth/login')
    .send({ email, password: defaultPassword });

  expect(loginResponse.status).toBe(200);
  expect(loginResponse.body.data.twoFactorRequired).toBe(true);

  return {
    challengeToken: loginResponse.body.data.challengeToken as string,
    secret,
    backupCodes,
  };
}

beforeAll(async () => {
  await startTestDatabase();
});

afterAll(async () => {
  await stopTestDatabase();
});

afterEach(async () => {
  await clearTestDatabase();
});

describe('two-factor authentication settings', () => {
  it('is optional and off by default', async () => {
    const user = await createUser({ email });
    const response = await request(app)
      .get('/api/auth/2fa/status')
      .set('Authorization', bearerToken(user));

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual({
      enabled: false,
      backupCodesRemaining: 0,
      setupPending: false,
    });
  });

  it('starts setup and enables 2FA after a valid authenticator code', async () => {
    const user = await createUser({ email });
    const authorization = bearerToken(user);
    const setupResponse = await request(app)
      .post('/api/auth/2fa/setup')
      .set('Authorization', authorization)
      .send({});

    expect(setupResponse.status).toBe(200);
    expect(setupResponse.body.data.secret).toEqual(expect.any(String));
    expect(setupResponse.body.data.qrCodeDataUrl).toMatch(/^data:image\/png;base64,/);

    const wrongCode = await getWrongTotpCode(setupResponse.body.data.secret as string);
    const rejectedResponse = await request(app)
      .post('/api/auth/2fa/enable')
      .set('Authorization', authorization)
      .send({ code: wrongCode });

    expect(rejectedResponse.status).toBe(400);

    const code = generateTotpCode(setupResponse.body.data.secret as string);
    const enableResponse = await request(app)
      .post('/api/auth/2fa/enable')
      .set('Authorization', authorization)
      .send({ code });

    expect(enableResponse.status).toBe(200);
    expect(enableResponse.body.data.backupCodes).toHaveLength(10);

    const statusResponse = await request(app)
      .get('/api/auth/2fa/status')
      .set('Authorization', authorization);

    expect(statusResponse.body.data).toMatchObject({
      enabled: true,
      backupCodesRemaining: 10,
    });
  });

  it('reuses a pending setup secret instead of invalidating a scanned QR code', async () => {
    const user = await createUser({ email });
    const authorization = bearerToken(user);
    const firstSetup = await request(app)
      .post('/api/auth/2fa/setup')
      .set('Authorization', authorization)
      .send({});
    const secondSetup = await request(app)
      .post('/api/auth/2fa/setup')
      .set('Authorization', authorization)
      .send({});

    expect(secondSetup.status).toBe(200);
    expect(secondSetup.body.data.secret).toBe(firstSetup.body.data.secret);
    expect(secondSetup.body.data.otpauthUrl).toBe(firstSetup.body.data.otpauthUrl);

    const resetSetup = await request(app)
      .post('/api/auth/2fa/setup')
      .set('Authorization', authorization)
      .send({ reset: true });

    expect(resetSetup.status).toBe(200);
    expect(resetSetup.body.data.secret).not.toBe(firstSetup.body.data.secret);

    const statusResponse = await request(app)
      .get('/api/auth/2fa/status')
      .set('Authorization', authorization);

    expect(statusResponse.body.data.setupPending).toBe(true);
  });
});

describe('two-factor login challenge', () => {
  it('returns a challenge instead of tokens after the password step', async () => {
    const user = await createUser({ email });
    await enableTwoFactor(user);

    const response = await request(app)
      .post('/api/auth/login')
      .send({ email, password: defaultPassword });

    expect(response.status).toBe(200);
    expect(response.body.data.twoFactorRequired).toBe(true);
    expect(response.body.data.challengeToken).toEqual(expect.any(String));
    expect(response.body.data.accessToken).toBeUndefined();
    expect(response.headers['set-cookie']).toBeUndefined();
  });

  it('accepts a valid authenticator code and issues tokens', async () => {
    const { challengeToken, secret } = await createTwoFactorChallenge();
    const code = generateTotpCode(secret);
    const response = await request(app)
      .post('/api/auth/2fa/verify')
      .send({ challengeToken, method: 'totp', code });

    expect(response.status).toBe(200);
    expect(response.body.data.user.twoFactorEnabled).toBe(true);
    expect(typeof response.body.data.accessToken).toBe('string');
    expect(getRefreshCookie(response)).toContain(REFRESH_COOKIE_NAME);
  });

  it('accepts a backup code once and then rejects it', async () => {
    const first = await createTwoFactorChallenge();
    const backupCode = first.backupCodes[0] as string;
    const firstVerify = await request(app)
      .post('/api/auth/2fa/verify')
      .send({
        challengeToken: first.challengeToken,
        method: 'backup_code',
        code: backupCode,
      });

    expect(firstVerify.status).toBe(200);

    const loginResponse = await request(app)
      .post('/api/auth/login')
      .send({ email, password: defaultPassword });
    const secondVerify = await request(app)
      .post('/api/auth/2fa/verify')
      .send({
        challengeToken: loginResponse.body.data.challengeToken as string,
        method: 'backup_code',
        code: backupCode,
      });

    expect(secondVerify.status).toBe(400);
  });

  it('invalidates the challenge after five wrong codes', async () => {
    const { challengeToken, secret } = await createTwoFactorChallenge();
    const wrongCode = await getWrongTotpCode(secret);

    for (let attempt = 1; attempt <= 4; attempt += 1) {
      const response = await request(app)
        .post('/api/auth/2fa/verify')
        .send({ challengeToken, method: 'totp', code: wrongCode });

      expect(response.status).toBe(400);
    }

    const finalResponse = await request(app)
      .post('/api/auth/2fa/verify')
      .send({ challengeToken, method: 'totp', code: wrongCode });

    expect(finalResponse.status).toBe(429);

    const validCode = generateTotpCode(secret);
    const afterLockoutResponse = await request(app)
      .post('/api/auth/2fa/verify')
      .send({ challengeToken, method: 'totp', code: validCode });

    expect(afterLockoutResponse.status).toBe(401);
  });

  it('allows the user to turn 2FA off from account settings', async () => {
    const { challengeToken, secret } = await createTwoFactorChallenge();
    const code = generateTotpCode(secret);
    const verifyResponse = await request(app)
      .post('/api/auth/2fa/verify')
      .send({ challengeToken, method: 'totp', code });
    const accessToken = verifyResponse.body.data.accessToken as string;

    const wrongPasswordResponse = await request(app)
      .post('/api/auth/2fa/disable')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ password: 'WrongPassword123!', code });

    expect(wrongPasswordResponse.status).toBe(401);

    const disableResponse = await request(app)
      .post('/api/auth/2fa/disable')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ password: defaultPassword, code });

    expect(disableResponse.status).toBe(200);

    const statusResponse = await request(app)
      .get('/api/auth/2fa/status')
      .set('Authorization', `Bearer ${accessToken}`);

    expect(statusResponse.body.data.enabled).toBe(false);

    const loginResponse = await request(app)
      .post('/api/auth/login')
      .send({ email, password: defaultPassword });

    expect(loginResponse.status).toBe(200);
    expect(loginResponse.body.data.twoFactorRequired).toBeUndefined();
    expect(typeof loginResponse.body.data.accessToken).toBe('string');
  });
});
