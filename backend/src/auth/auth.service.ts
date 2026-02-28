import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { UsersService } from './users.service';

/** JWT token payload — the shape encoded inside every issued access token. */
export interface JwtPayload {
  sub: string;
  email: string;
  name: string;
  role: string;
}

/**
 * Core authentication service.
 * Handles Google OAuth user upsert and JWT issuance.
 */
@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  /**
   * Upserts the Google user in the database and issues a JWT.
   * Called by {@link AuthController} after a successful OAuth callback.
   */
  async handleGoogleLogin(profile: {
    googleId: string;
    email: string;
    name: string;
    profilePicture?: string;
  }) {
    const { user } = await this.usersService.upsertGoogleUser(profile);
    return this.issueToken(user);
  }

  /**
   * Signs and returns a JWT for the given user.
   * Secret and expiration are read from env vars `JWT_SECRET` and `JWT_EXPIRATION`.
   */
  issueToken(user: { id: string; email: string; name: string; role: string }) {
    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
    };

    const secret = this.configService.get<string>('JWT_SECRET', 'change-me');
    const expiresIn = this.configService.get<string>('JWT_EXPIRATION', '1d');

    return {
      accessToken: this.jwtService.sign(payload, { secret, expiresIn }),
      user: payload,
    };
  }
}
