import { Injectable } from '@nestjs/common';
import { Role, User } from '../../prisma/generated';
import { PrismaService } from '../shared/prisma/prisma.service';

/** Profile data surfaced by the Google OAuth strategy after a successful sign-in. */
export interface GoogleUserProfile {
  googleId: string;
  email: string;
  name: string;
  profilePicture?: string;
}

/**
 * User persistence service.
 * Manages upsert logic for Google-authenticated users.
 */
@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Creates or updates a user identified by their Google account.
   * Matches on `googleId` first, then `email`, to handle reconnected accounts.
   * @returns The user record and a flag indicating whether a new account was created.
   */
  async upsertGoogleUser(profile: GoogleUserProfile): Promise<{ user: User; isNew: boolean }> {
    const existing = await this.prisma.user.findFirst({
      where: {
        OR: [{ googleId: profile.googleId }, { email: profile.email }],
      },
    });

    if (existing) {
      const user = await this.prisma.user.update({
        where: { id: existing.id },
        data: {
          googleId: profile.googleId,
          name: profile.name,
          profilePicture: profile.profilePicture,
          lastLoginAt: new Date(),
        },
      });

      return { user, isNew: false };
    }

    const user = await this.prisma.user.create({
      data: {
        email: profile.email,
        name: profile.name,
        googleId: profile.googleId,
        profilePicture: profile.profilePicture,
        role: Role.TRAINER,
        lastLoginAt: new Date(),
      },
    });

    return { user, isNew: true };
  }

  /**
   * Fetches a user by their internal UUID.
   * Used by the `me` GraphQL query after JWT validation.
   */
  async findById(id: string) {
    return this.prisma.user.findUnique({ where: { id } });
  }
}
