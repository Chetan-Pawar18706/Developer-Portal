import { generateTotpCode, verifyTotpCode } from './totp';

describe('TOTP clock drift tolerance', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('accepts authenticator codes up to two minutes ahead or behind', async () => {
    const currentTimeStep = 1_000_000;
    jest.spyOn(Date, 'now').mockReturnValue(currentTimeStep * 30_000 + 10_000);
    const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';

    await expect(
      verifyTotpCode(generateTotpCode(secret, currentTimeStep + 4), secret),
    ).resolves.toBe(true);
    await expect(
      verifyTotpCode(generateTotpCode(secret, currentTimeStep - 4), secret),
    ).resolves.toBe(true);
  });

  it('rejects authenticator codes more than two minutes from server time', async () => {
    const currentTimeStep = 1_000_000;
    jest.spyOn(Date, 'now').mockReturnValue(currentTimeStep * 30_000 + 10_000);
    const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';

    await expect(
      verifyTotpCode(generateTotpCode(secret, currentTimeStep + 5), secret),
    ).resolves.toBe(false);
    await expect(
      verifyTotpCode(generateTotpCode(secret, currentTimeStep - 5), secret),
    ).resolves.toBe(false);
  });
});
