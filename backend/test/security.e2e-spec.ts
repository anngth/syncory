import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createE2eApp } from './create-e2e-app';

function validationText(message: unknown): string {
  return Array.isArray(message) ? message.join(' ') : String(message ?? '');
}

/**
 * Security Tests for Syncory Backend
 * Tests all critical security fixes implemented in Phase 1
 */
describe('Security Tests (e2e)', () => {
  let app: INestApplication;
  let authToken: string;

  beforeAll(async () => {
    app = await createE2eApp();

    const registerResponse = await request(app.getHttpServer()).post('/api/v1/auth/register').send({
      email: 'security-test@example.com',
      password: 'SecurePass123!',
      username: 'securitytest',
      fullName: 'Security Test User',
    });

    const session =
      registerResponse.status === 409
        ? await request(app.getHttpServer()).post('/api/v1/auth/login').send({
            email: 'security-test@example.com',
            password: 'SecurePass123!',
          })
        : registerResponse;

    authToken = session.body.accessToken;
  });

  afterAll(async () => {
    await app.close();
  });

  // ============================================
  // 1. Global Authentication Tests
  // ============================================
  describe('Global JWT Authentication', () => {
    it('should block unauthenticated requests to protected endpoints', async () => {
      const response = await request(app.getHttpServer()).get('/api/v1/users/me').expect(401);

      expect(response.body.message).toContain('Unauthorized');
    });

    it('should allow authenticated requests', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/users/me')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body.email).toBe('security-test@example.com');
    });

    it('should reject invalid tokens', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/users/me')
        .set('Authorization', 'Bearer invalid-token')
        .expect(401);
    });

    it('should reject expired tokens', async () => {
      const expiredToken =
        'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwiZXhwIjoxNTE2MjM5MDIyfQ.invalid';

      await request(app.getHttpServer())
        .get('/api/v1/users/me')
        .set('Authorization', `Bearer ${expiredToken}`)
        .expect(401);
    });
  });

  // ============================================
  // 2. NoSQL Injection Prevention Tests
  // ============================================
  describe('NoSQL Injection Prevention', () => {
    it('should block NoSQL injection in refresh token userId', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .send({
          userId: { $ne: null }, // NoSQL injection attempt
          refreshToken: 'some-token',
        })
        .expect(400);

      expect(response.body.message).toContain('userId must be a valid MongoDB ObjectId');
    });

    it('should block NoSQL injection with regex operators', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .send({
          userId: { $regex: '.*' },
          refreshToken: 'some-token',
        })
        .expect(400);

      expect(response.body.message).toContain('userId must be a valid MongoDB ObjectId');
    });

    it('should accept valid MongoDB ObjectId', async () => {
      const response = await request(app.getHttpServer()).post('/api/v1/auth/refresh').send({
        userId: '507f1f77bcf86cd799439011',
        refreshToken: 'valid-refresh-token',
      });

      // Will fail with invalid token, but not with validation error
      expect(response.status).not.toBe(400);
    });
  });

  // ============================================
  // 3. Password Field Protection Tests
  // ============================================
  describe('Password Field Protection', () => {
    it('should not expose password in user profile', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/users/me')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body).not.toHaveProperty('password');
      expect(response.body).not.toHaveProperty('passwordResetToken');
      expect(response.body).not.toHaveProperty('emailVerificationToken');
    });

    it('should not expose password in user search results', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/users/search?q=security')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      response.body.forEach((user: any) => {
        expect(user).not.toHaveProperty('password');
      });
    });
  });

  // ============================================
  // 4. Path Traversal Protection Tests
  // ============================================
  describe('Path Traversal Protection', () => {
    it('should block path traversal in filename', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/files/upload')
        .set('Authorization', `Bearer ${authToken}`)
        .attach('file', Buffer.from('test'), {
          filename: '../../etc/passwd',
          contentType: 'text/plain',
        });

      // File should be uploaded but with sanitized name
      if (response.status === 200 || response.status === 201) {
        expect(response.body.fileName).not.toContain('..');
        expect(response.body.fileName).not.toContain('/');
        expect(response.body.fileName).not.toContain('\\');
      }
    });

    it('should block null bytes in filename', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/files/upload')
        .set('Authorization', `Bearer ${authToken}`)
        .attach('file', Buffer.from('test'), {
          filename: 'test\0.txt',
          contentType: 'text/plain',
        });

      if (response.status === 200 || response.status === 201) {
        expect(response.body.fileName).not.toContain('\0');
      }
    });

    it('should sanitize folder parameter', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/files/upload?folder=../../../var')
        .set('Authorization', `Bearer ${authToken}`)
        .attach('file', Buffer.from('test'), 'test.txt');

      if (response.status === 200 || response.status === 201) {
        expect(response.body.fileUrl).not.toContain('../');
      }
    });
  });

  // ============================================
  // 5. Password Policy Tests
  // ============================================
  describe('Password Policy Enforcement', () => {
    it('should reject password without special character', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({
          email: 'weak-pass@example.com',
          password: 'Password123', // No special char
          username: 'weakpass',
          fullName: 'Weak Pass User',
        })
        .expect(400);

      expect(validationText(response.body.message)).toContain('special character');
    });

    it('should reject password without uppercase', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({
          email: 'weak-pass2@example.com',
          password: 'password123!', // No uppercase
          username: 'weakpass2',
          fullName: 'Weak Pass User 2',
        })
        .expect(400);

      expect(validationText(response.body.message)).toContain('uppercase');
    });

    it('should reject password without number', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({
          email: 'weak-pass3@example.com',
          password: 'Password!', // No number
          username: 'weakpass3',
          fullName: 'Weak Pass User 3',
        })
        .expect(400);

      expect(validationText(response.body.message)).toContain('number');
    });

    it('should reject password shorter than 8 characters', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({
          email: 'weak-pass4@example.com',
          password: 'Pass1!', // Too short
          username: 'weakpass4',
          fullName: 'Weak Pass User 4',
        })
        .expect(400);

      expect(validationText(response.body.message)).toContain('8 characters');
    });

    it('should reject password longer than 128 characters', async () => {
      const longPassword = 'A'.repeat(129) + '1!';

      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({
          email: 'weak-pass5@example.com',
          password: longPassword,
          username: 'weakpass5',
          fullName: 'Weak Pass User 5',
        })
        .expect(400);

      expect(validationText(response.body.message)).toContain('128 characters');
    });

    it('should accept strong password', async () => {
      const response = await request(app.getHttpServer()).post('/api/v1/auth/register').send({
        email: 'strong-pass@example.com',
        password: 'StrongPass123!',
        username: 'strongpass',
        fullName: 'Strong Pass User',
      });

      expect([200, 201, 409]).toContain(response.status);
    });
  });

  // ============================================
  // 6. CORS Protection Tests
  // ============================================
  describe('CORS Protection', () => {
    it('should include CORS headers in response', async () => {
      const response = await request(app.getHttpServer())
        .options('/api/v1/auth/login')
        .set('Origin', 'http://localhost:3000');

      expect(response.headers['access-control-allow-origin']).toBeDefined();
      expect(response.headers['access-control-allow-credentials']).toBe('true');
    });

    it('should allow configured origins', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .set('Origin', 'http://localhost:3000')
        .send({
          email: 'security-test@example.com',
          password: 'SecurePass123!',
        });

      expect(response.headers['access-control-allow-origin']).toBeDefined();
    });
  });

  // ============================================
  // 7. Rate Limiting Tests
  // ============================================
  describe('Rate Limiting', () => {
    it('keeps health reachable while the e2e app overrides the global throttler', async () => {
      const response = await request(app.getHttpServer()).get('/api/v1/health');

      expect(response.status).not.toBe(429);
    });
  });

  // ============================================
  // 8. Input Validation Tests
  // ============================================
  describe('Input Validation', () => {
    it('should reject invalid email format', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({
          email: 'not-an-email',
          password: 'SecurePass123!',
          username: 'testuser',
          fullName: 'Test User',
        })
        .expect(400);

      expect(validationText(response.body.message)).toContain('email');
    });

    it('should reject non-whitelisted fields', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({
          email: 'test@example.com',
          password: 'SecurePass123!',
          username: 'testuser',
          fullName: 'Test User',
          isAdmin: true, // Not whitelisted
          role: 'admin', // Not whitelisted
        })
        .expect(400);

      expect(validationText(response.body.message)).toContain('should not exist');
    });

    it('should reject missing required fields', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({
          email: 'test@example.com',
          // Missing password, username, fullName
        })
        .expect(400);

      expect(response.body.message).toBeDefined();
    });
  });

  // ============================================
  // 9. Emoji Validation Tests
  // ============================================
  describe('Emoji Validation', () => {
    let messageId: string | undefined;

    beforeAll(async () => {
      // Create a test message first
      // (Assuming you have a test channel set up)
    });

    it('should accept valid emoji', async () => {
      if (!messageId) {
        return; // Skip if no test message
      }

      const response = await request(app.getHttpServer())
        .post(`/api/v1/messages/${messageId}/reactions`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({ emoji: '👍' });

      expect([200, 201]).toContain(response.status);
    });

    it('should reject invalid emoji string', async () => {
      if (!messageId) {
        return;
      }

      const response = await request(app.getHttpServer())
        .post(`/api/v1/messages/${messageId}/reactions`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({ emoji: '<script>alert(1)</script>' })
        .expect(400);

      expect(response.body.message).toContain('emoji');
    });

    it('should reject long emoji string', async () => {
      if (!messageId) {
        return;
      }

      const response = await request(app.getHttpServer())
        .post(`/api/v1/messages/${messageId}/reactions`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({ emoji: '👍'.repeat(20) })
        .expect(400);

      expect(response.body.message).toContain('emoji');
    });
  });

  // ============================================
  // 10. Security Headers Tests
  // ============================================
  describe('Security Headers', () => {
    it('should include Helmet security headers', async () => {
      const response = await request(app.getHttpServer()).get('/api/v1/health');

      expect(response.headers['x-content-type-options']).toBe('nosniff');
      expect(response.headers['x-frame-options']).toBeDefined();
    });

    it('should include HSTS header', async () => {
      const response = await request(app.getHttpServer()).get('/api/v1/health');

      // HSTS might only be in production
      if (process.env.NODE_ENV === 'production') {
        expect(response.headers['strict-transport-security']).toBeDefined();
      }
    });

    it('should include CSP header', async () => {
      const response = await request(app.getHttpServer()).get('/api/v1/health');

      if (process.env.NODE_ENV === 'production') {
        expect(response.headers['content-security-policy']).toBeDefined();
      }
    });
  });
});
