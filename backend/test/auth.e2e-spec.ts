import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AuthService } from '../src/auth/auth.service';

describe('Auth (GraphQL e2e)', () => {
  let app: INestApplication;
  let token: string;

  beforeAll(async () => {
    const module: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = module.createNestApplication();
    await app.init();

    const authService = app.get(AuthService);
    const result = await authService.handleGoogleLogin({
      googleId: 'test-google-id-auth-suite',
      email: 'auth-test@wellvantage.test',
      name: 'Auth Test Trainer',
    });
    token = result.accessToken;
    expect(token).toBeTruthy();
  });

  afterAll(async () => { await app.close(); });

  it('me returns profile when authenticated', async () => {
    const res = await request(app.getHttpServer())
      .post('/graphql')
      .set('Authorization', 'Bearer ' + token)
      .send({ query: 'query { me { id email name role } }' });
    expect(res.status).toBe(200);
    expect(res.body.errors).toBeUndefined();
    expect(res.body.data.me.email).toBe('auth-test@wellvantage.test');
    expect(res.body.data.me.role).toBe('TRAINER');
  });

  it('me returns 401 when unauthenticated', async () => {
    const res = await request(app.getHttpServer())
      .post('/graphql')
      .send({ query: 'query { me { id email } }' });
    expect(res.status).toBe(200);
    expect(res.body.errors).toBeDefined();
    expect(res.body.errors[0].message).toMatch(/Unauthorized/i);
  });

  it('me returns 401 with invalid token', async () => {
    const res = await request(app.getHttpServer())
      .post('/graphql')
      .set('Authorization', 'Bearer invalid.token.here')
      .send({ query: 'query { me { id email } }' });
    expect(res.status).toBe(200);
    expect(res.body.errors).toBeDefined();
  });
});