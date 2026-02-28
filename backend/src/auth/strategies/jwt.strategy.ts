import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';

/**
 * Passport strategy for JWT bearer token validation.
 * Reads `JWT_SECRET` from env vars. Tokens are extracted from the `Authorization` header.
 */
@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(configService: ConfigService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.get<string>('JWT_SECRET', 'change-me'),
    });
  }

  /**
   * Returns the validated JWT payload as the user object attached to `req.user`.
   * Called by Passport after signature verification succeeds.
   */
  validate(payload: { sub: string; email: string; name: string; role: string }) {
    return payload;
  }
}
