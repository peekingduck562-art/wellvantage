import { Catch, ArgumentsHost, Logger } from '@nestjs/common';
import { GqlExceptionFilter } from '@nestjs/graphql';
import { GraphQLError } from 'graphql';
import { Prisma } from '../../prisma/generated';

/**
 * Global GraphQL exception filter.
 * Maps Prisma known-request errors to user-facing GraphQL errors so that
 * raw database error codes and stack traces never leak to API consumers.
 */
@Catch(Prisma.PrismaClientKnownRequestError)
export class PrismaExceptionFilter implements GqlExceptionFilter {
  private readonly logger = new Logger(PrismaExceptionFilter.name);

  catch(exception: Prisma.PrismaClientKnownRequestError, _host: ArgumentsHost): GraphQLError {
    this.logger.error(`Prisma ${exception.code}: ${exception.message}`);

    switch (exception.code) {
      case 'P2002':
        return new GraphQLError('A record with this value already exists.', {
          extensions: { code: 'CONFLICT' },
        });
      case 'P2025':
        return new GraphQLError('Record not found.', {
          extensions: { code: 'NOT_FOUND' },
        });
      case 'P2003':
        return new GraphQLError('Operation violates a relational constraint.', {
          extensions: { code: 'BAD_USER_INPUT' },
        });
      default:
        return new GraphQLError('A database error occurred.', {
          extensions: { code: 'INTERNAL_SERVER_ERROR' },
        });
    }
  }
}
