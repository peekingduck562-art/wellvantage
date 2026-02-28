import { ExecutionContext, Injectable } from '@nestjs/common';
import { GqlExecutionContext } from '@nestjs/graphql';
import { ThrottlerGuard } from '@nestjs/throttler';

/**
 * Rate-limiting guard adapted for GraphQL execution contexts.
 * Falls back to standard HTTP context for REST endpoints (e.g. OAuth callbacks).
 */
@Injectable()
export class GqlThrottlerGuard extends ThrottlerGuard {
  protected getRequestResponse(context: ExecutionContext) {
    if (context.getType<string>() === 'http') {
      const http = context.switchToHttp();
      return { req: http.getRequest(), res: http.getResponse() };
    }
    const gql = GqlExecutionContext.create(context);
    const ctx = gql.getContext();
    return { req: ctx.req, res: ctx.req.res };
  }
}
