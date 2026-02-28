import { Controller, Get, UseGuards, Req, Res } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ConfigService } from '@nestjs/config';
import { Response, Request } from 'express';
import { AuthService } from './auth.service';

/** Shape of `req.user` after the Google Passport strategy has run. */
interface GoogleOAuthUser {
  googleId: string;
  email: string;
  name: string;
  profilePicture?: string;
}

/**
 * REST controller for OAuth flows.
 * All post-login operations use GraphQL — only the OAuth browser redirect cycle lives here.
 */
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly configService: ConfigService,
  ) {}
  
  /**
   * Redirects the browser to Google's OAuth consent screen.
   * Handled entirely by the Google Passport strategy — no request body is required.
   */
  @Get('google')
  @UseGuards(AuthGuard('google'))
  googleAuth() {
    // Initiates Google OAuth flow
  }

  /**
   * OAuth callback invoked by Google after the user consents.
   * Issues a JWT and redirects to the frontend (or the built-in success page when `FRONTEND_URL` is unset).
   */
  @Get('google/callback')
  @UseGuards(AuthGuard('google'))
  async googleAuthCallback(
    @Req() req: Request & { user: GoogleOAuthUser },
    @Res() res: Response,
  ) {
    const loginResult = await this.authService.handleGoogleLogin({
      googleId: req.user.googleId,
      email: req.user.email,
      name: req.user.name,
      profilePicture: req.user.profilePicture,
    });

    const frontendUrl = this.configService.get<string>('FRONTEND_URL');
    if (!frontendUrl) {
      const params = new URLSearchParams({
        token: loginResult.accessToken,
        userId: loginResult.user.sub,
        email: loginResult.user.email,
        name: loginResult.user.name,
      });
      res.redirect(`/success.html?${params.toString()}`);
      return;
    }

    // Redirect to frontend with token
    res.redirect(`${frontendUrl}/auth/callback?token=${loginResult.accessToken}`);
  }
}
