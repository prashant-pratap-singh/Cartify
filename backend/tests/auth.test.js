const request = require('supertest');
const jwt = require('jsonwebtoken');
const app = require('../app');
const db = require('./helpers/db');
const User = require('../models/User');
const sendEmail = require('../utils/sendEmail');
const { createUser, createAdmin } = require('./helpers/factory');
const { MAX_ATTEMPTS, MAX_SENDS_PER_WINDOW } = require('../services/otpService');

beforeAll(db.connect);
afterAll(db.close);
beforeEach(async () => {
  await db.clear();
  sendEmail.outbox.length = 0;
});

const lastCodeFor = (email) => {
  const mail = [...sendEmail.outbox].reverse().find((m) => m.to === email);
  return mail && mail.text.match(/\b(\d{6})\b/)[1];
};

const register = (body = {}) =>
  request(app)
    .post('/api/auth/register')
    .send({ name: 'Asha', email: 'asha@example.com', password: 'Secret123', ...body });

// Let the resend cooldown pass without waiting a real minute.
const expireCooldown = (email) =>
  User.updateOne({ email }, { $set: { 'emailOtp.lastSentAt': new Date(Date.now() - 61_000) } });

describe('registration', () => {
  test('creates an unverified account and emails a 6-digit code', async () => {
    const res = await register();
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ email: 'asha@example.com', requiresVerification: true });
    expect(res.body.token).toBeUndefined();

    const user = await User.findOne({ email: 'asha@example.com' }).select('+emailOtp +password');
    expect(user.isVerified).toBe(false);
    expect(user.password).not.toBe('Secret123');
    const code = lastCodeFor('asha@example.com');
    expect(code).toMatch(/^\d{6}$/);
    // Only a keyed hash is stored, never the code itself.
    expect(user.emailOtp.hash).toHaveLength(64);
    expect(JSON.stringify(user.emailOtp)).not.toContain(code);
  });

  test('normalises email case and rejects duplicates of verified accounts', async () => {
    await createUser({ email: 'taken@example.com' });
    const res = await register({ email: 'TAKEN@Example.com' });
    expect(res.status).toBe(409);
  });

  test.each([
    [{ name: '' }, /Name is required/],
    [{ email: 'not-an-email' }, /valid email/],
    [{ password: 'short1' }, /at least 8/],
    [{ password: 'lettersonly' }, /letter and a number/],
    [{ email: { $gt: '' } }, /must be text/],
  ])('rejects invalid input %j', async (body, message) => {
    const res = await register(body);
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(message);
  });

  test('response never exposes password or OTP data', async () => {
    await register();
    const code = lastCodeFor('asha@example.com');
    const res = await request(app).post('/api/auth/verify-email').send({ email: 'asha@example.com', otp: code });
    expect(res.body.password).toBeUndefined();
    expect(res.body.emailOtp).toBeUndefined();
  });

  test('escapes HTML in the name inside the email', async () => {
    await register({ name: '<img src=x onerror=alert(1)>' });
    expect(sendEmail.outbox[0].html).not.toContain('<img');
    expect(sendEmail.outbox[0].html).toContain('&lt;img');
  });
});

describe('email verification', () => {
  test('correct code verifies the account and returns a token', async () => {
    await register();
    const res = await request(app)
      .post('/api/auth/verify-email')
      .send({ email: 'asha@example.com', otp: lastCodeFor('asha@example.com') });
    expect(res.status).toBe(200);
    expect(res.body.token).toBeDefined();
    const user = await User.findOne({ email: 'asha@example.com' }).select('+emailOtp');
    expect(user.isVerified).toBe(true);
    expect(user.emailOtp).toBeUndefined();
  });

  test('a code cannot be used twice', async () => {
    await register();
    const otp = lastCodeFor('asha@example.com');
    await request(app).post('/api/auth/verify-email').send({ email: 'asha@example.com', otp });
    const again = await request(app).post('/api/auth/verify-email').send({ email: 'asha@example.com', otp });
    expect(again.status).toBe(400);
    expect(again.body.code).toBe('ALREADY_VERIFIED');
  });

  test('wrong code reports remaining attempts, then locks', async () => {
    await register();
    const real = lastCodeFor('asha@example.com');
    const wrong = real === '000000' ? '111111' : '000000';

    for (let i = 1; i < MAX_ATTEMPTS; i += 1) {
      const res = await request(app).post('/api/auth/verify-email').send({ email: 'asha@example.com', otp: wrong });
      expect(res.status).toBe(400);
      expect(res.body.details.remaining).toBe(MAX_ATTEMPTS - i);
    }
    const last = await request(app).post('/api/auth/verify-email').send({ email: 'asha@example.com', otp: wrong });
    expect(last.status).toBe(429);

    // Even the right code is refused once locked.
    const locked = await request(app).post('/api/auth/verify-email').send({ email: 'asha@example.com', otp: real });
    expect(locked.status).toBe(429);
    expect(locked.body.code).toBe('OTP_LOCKED');
  });

  test('parallel guesses cannot exceed the attempt limit', async () => {
    await register();
    const real = lastCodeFor('asha@example.com');
    const wrong = real === '000000' ? '111111' : '000000';
    await Promise.all(
      Array.from({ length: 12 }, () =>
        request(app).post('/api/auth/verify-email').send({ email: 'asha@example.com', otp: wrong })
      )
    );
    const user = await User.findOne({ email: 'asha@example.com' }).select('+emailOtp');
    expect(user.emailOtp.attempts).toBe(MAX_ATTEMPTS);
  });

  test('expired code is rejected', async () => {
    await register();
    await User.updateOne({ email: 'asha@example.com' }, { $set: { 'emailOtp.expiresAt': new Date(Date.now() - 1000) } });
    const res = await request(app)
      .post('/api/auth/verify-email')
      .send({ email: 'asha@example.com', otp: lastCodeFor('asha@example.com') });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('OTP_EXPIRED');
  });

  test('non-numeric codes are rejected before lookup', async () => {
    const res = await request(app).post('/api/auth/verify-email').send({ email: 'asha@example.com', otp: 'abcdef' });
    expect(res.status).toBe(400);
  });
});

describe('resending codes', () => {
  test('enforces a cooldown between sends', async () => {
    await register();
    const res = await request(app).post('/api/auth/resend-otp').send({ email: 'asha@example.com' });
    expect(res.status).toBe(429);
    expect(res.body.code).toBe('OTP_COOLDOWN');
    expect(res.body.details.retryAfter).toBeGreaterThan(0);
  });

  test('a resent code replaces the old one and resets attempts', async () => {
    await register();
    const first = lastCodeFor('asha@example.com');
    await expireCooldown('asha@example.com');
    const res = await request(app).post('/api/auth/resend-otp').send({ email: 'asha@example.com' });
    expect(res.status).toBe(200);
    const second = lastCodeFor('asha@example.com');
    expect(sendEmail.outbox).toHaveLength(2);

    if (first !== second) {
      const old = await request(app).post('/api/auth/verify-email').send({ email: 'asha@example.com', otp: first });
      expect(old.status).toBe(400);
    }
    const ok = await request(app).post('/api/auth/verify-email').send({ email: 'asha@example.com', otp: second });
    expect(ok.status).toBe(200);
  });

  test('caps sends per hour', async () => {
    await register();
    for (let i = 1; i < MAX_SENDS_PER_WINDOW; i += 1) {
      await expireCooldown('asha@example.com');
      const res = await request(app).post('/api/auth/resend-otp').send({ email: 'asha@example.com' });
      expect(res.status).toBe(200);
    }
    await expireCooldown('asha@example.com');
    const res = await request(app).post('/api/auth/resend-otp').send({ email: 'asha@example.com' });
    expect(res.status).toBe(429);
    expect(res.body.code).toBe('OTP_SEND_LIMIT');
  });

  test('does not reveal whether an account exists', async () => {
    const res = await request(app).post('/api/auth/resend-otp').send({ email: 'nobody@example.com' });
    expect(res.status).toBe(200);
    expect(sendEmail.outbox).toHaveLength(0);
  });
});

describe('login', () => {
  test('verified user receives a token', async () => {
    const { user, password } = await createUser();
    const res = await request(app).post('/api/auth/login').send({ email: user.email.toUpperCase(), password });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ email: user.email, role: 'user' });
    expect(jwt.decode(res.body.token).id).toBe(String(user._id));
  });

  test('wrong password and unknown email give the same 401', async () => {
    const { user } = await createUser();
    const a = await request(app).post('/api/auth/login').send({ email: user.email, password: 'Wrong1234' });
    const b = await request(app).post('/api/auth/login').send({ email: 'ghost@example.com', password: 'Wrong1234' });
    expect(a.status).toBe(401);
    expect(b.status).toBe(401);
    expect(a.body.message).toBe(b.body.message);
  });

  test('unverified user gets 403 and a fresh code', async () => {
    await register();
    await expireCooldown('asha@example.com');
    const res = await request(app).post('/api/auth/login').send({ email: 'asha@example.com', password: 'Secret123' });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('EMAIL_NOT_VERIFIED');
    expect(sendEmail.outbox).toHaveLength(2);
  });

  test('operator injection in login is rejected', async () => {
    await createUser();
    const res = await request(app).post('/api/auth/login').send({ email: { $ne: null }, password: { $ne: null } });
    expect(res.status).toBe(400);
  });
});

describe('protected routes', () => {
  test('missing, malformed and forged tokens are rejected', async () => {
    expect((await request(app).get('/api/auth/me')).status).toBe(401);
    expect((await request(app).get('/api/auth/me').set('Authorization', 'Bearer nope')).status).toBe(401);
    const forged = jwt.sign({ id: '507f1f77bcf86cd799439011' }, 'some-other-secret');
    expect((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${forged}`)).status).toBe(401);
  });

  test('expired token is reported as TOKEN_EXPIRED', async () => {
    const { user } = await createUser();
    const expired = jwt.sign({ id: String(user._id) }, process.env.JWT_SECRET, { expiresIn: -10 });
    const res = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${expired}`);
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('TOKEN_EXPIRED');
  });

  test('token of a deleted user is rejected', async () => {
    const { user, auth } = await createUser();
    await User.deleteOne({ _id: user._id });
    expect((await request(app).get('/api/auth/me').set('Authorization', auth)).status).toBe(401);
  });

  test('alg:none tokens are rejected', async () => {
    const { user } = await createUser();
    const none = jwt.sign({ id: String(user._id) }, null, { algorithm: 'none' });
    expect((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${none}`)).status).toBe(401);
  });

  test('GET /me returns the profile without secrets', async () => {
    const { user, auth } = await createUser();
    const res = await request(app).get('/api/auth/me').set('Authorization', auth);
    expect(res.status).toBe(200);
    expect(res.body.email).toBe(user.email);
    expect(res.body.password).toBeUndefined();
  });
});

describe('profile management', () => {
  test('updates the name', async () => {
    const { auth } = await createUser();
    const res = await request(app).put('/api/auth/me').set('Authorization', auth).send({ name: '  New Name ' });
    expect(res.status).toBe(200);
    expect(res.body.name).toBe('New Name');
  });

  test('role cannot be changed through the profile endpoint', async () => {
    const { user, auth } = await createUser();
    await request(app).put('/api/auth/me').set('Authorization', auth).send({ name: 'X', role: 'admin' });
    expect((await User.findById(user._id)).role).toBe('user');
  });

  test('password change requires the current password and revokes old tokens', async () => {
    const { user, password, auth } = await createUser();
    const wrong = await request(app)
      .put('/api/auth/me/password')
      .set('Authorization', auth)
      .send({ currentPassword: 'nope', newPassword: 'NewSecret99' });
    expect(wrong.status).toBe(400);

    // Ensure the old token's iat is strictly before the change.
    await new Promise((r) => setTimeout(r, 1100));
    const ok = await request(app)
      .put('/api/auth/me/password')
      .set('Authorization', auth)
      .send({ currentPassword: password, newPassword: 'NewSecret99' });
    expect(ok.status).toBe(200);

    expect((await request(app).get('/api/auth/me').set('Authorization', auth)).status).toBe(401);
    expect((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${ok.body.token}`)).status).toBe(200);
    const login = await request(app).post('/api/auth/login').send({ email: user.email, password: 'NewSecret99' });
    expect(login.status).toBe(200);
  });
});

describe('profile update validation', () => {
  const update = (auth, body) => request(app).put('/api/auth/me').set('Authorization', auth).send(body);

  test('rejects empty, oversized and non-string names', async () => {
    const { auth } = await createUser();
    expect((await update(auth, { name: '   ' })).status).toBe(400);
    expect((await update(auth, { name: 'x'.repeat(81) })).status).toBe(400);
    expect((await update(auth, { name: { $set: 'x' } })).status).toBe(400);
    expect((await update(auth, {})).status).toBe(400);
  });

  test('email, verification and password fields cannot be changed through the profile', async () => {
    const { user, password, auth } = await createUser();
    const res = await update(auth, { name: 'New Name', email: 'other@example.com', isVerified: false, password: 'Hijack123' });
    expect(res.status).toBe(200);
    expect(res.body.email).toBe(user.email);
    expect(res.body.isVerified).toBe(true);
    expect(res.body).not.toHaveProperty('password');
    const login = await request(app).post('/api/auth/login').send({ email: user.email, password });
    expect(login.status).toBe(200);
  });

  test('trims the name', async () => {
    const { auth } = await createUser();
    expect((await update(auth, { name: '  Asha Rao  ' })).body.name).toBe('Asha Rao');
  });
});

describe('password change validation', () => {
  const change = (auth, body) => request(app).put('/api/auth/me/password').set('Authorization', auth).send(body);

  test('rejects reusing the current password', async () => {
    const { password, auth } = await createUser();
    const res = await change(auth, { currentPassword: password, newPassword: password });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/different/);
  });

  test('rejects weak or missing passwords without touching the account', async () => {
    const { user, password, auth } = await createUser();
    expect((await change(auth, { currentPassword: password, newPassword: 'short1' })).status).toBe(400);
    expect((await change(auth, { currentPassword: password, newPassword: 'lettersonly' })).status).toBe(400);
    expect((await change(auth, { newPassword: 'NewSecret99' })).status).toBe(400);
    expect((await change(auth, { currentPassword: { $ne: '' }, newPassword: 'NewSecret99' })).status).toBe(400);
    const login = await request(app).post('/api/auth/login').send({ email: user.email, password });
    expect(login.status).toBe(200);
  });

  test('requires authentication', async () => {
    expect((await request(app).put('/api/auth/me/password').send({})).status).toBe(401);
  });
});

describe('admin authorization', () => {
  test('regular users get 403 from admin endpoints', async () => {
    const { auth } = await createUser();
    const res = await request(app).get('/api/auth/users').set('Authorization', auth);
    expect(res.status).toBe(403);
  });

  test('admins can list users without password hashes', async () => {
    await createUser();
    const { auth } = await createAdmin();
    const res = await request(app).get('/api/auth/users').set('Authorization', auth);
    expect(res.status).toBe(200);
    expect(res.body.users).toHaveLength(2);
    res.body.users.forEach((u) => expect(u.password).toBeUndefined());
  });
});
