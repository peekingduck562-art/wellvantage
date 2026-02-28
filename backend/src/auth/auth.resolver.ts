import { Context, Query, Resolver } from '@nestjs/graphql';
import { UnauthorizedException, UseGuards } from '@nestjs/common';
import { UsersService } from './users.service';
import { GqlAuthGuard } from './guards/gql-auth.guard';
import { UserType } from '../graphql/types/user.type';

/**
 * GraphQL resolver for auth-related queries.
 */
@Resolver()
export class AuthResolver {
  constructor(private readonly usersService: UsersService) {}

  /**
   * Returns the currently authenticated user's profile.
   * Requires a valid JWT bearer token (enforced by {@link GqlAuthGuard}).
   */
  @Query(() => UserType)
  @UseGuards(GqlAuthGuard)
  me(@Context() context: { req: { user?: { sub: string } } }) {
    const userId = context.req.user?.sub;
    if (!userId) throw new UnauthorizedException();
    return this.usersService.findById(userId);
  }
}
