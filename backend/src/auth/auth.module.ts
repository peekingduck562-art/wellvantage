import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { GoogleStrategy } from './strategies/google.strategy';
import { JwtStrategy } from './strategies/jwt.strategy';
import { UsersService } from './users.service';
import { GqlAuthGuard } from './guards/gql-auth.guard';
import { AuthResolver } from './auth.resolver';

/**
 * Authentication module.
 * Configures Google OAuth, JWT signing, Passport strategies, and exports {@link GqlAuthGuard}.
 */
@Module({
  imports: [PassportModule, JwtModule.register({})],  controllers: [AuthController],
  providers: [
    AuthService,
    UsersService,
    GoogleStrategy,
    JwtStrategy,
    GqlAuthGuard,
    AuthResolver,
  ],
  exports: [GqlAuthGuard],
})
export class AuthModule {}
