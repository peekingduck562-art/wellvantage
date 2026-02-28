import { Global, Module } from '@nestjs/common';
import { GraphQLModule } from '@nestjs/graphql';
import { ApolloDriver, ApolloDriverConfig } from '@nestjs/apollo';
import { GraphQLFormattedError } from 'graphql';
import depthLimit from 'graphql-depth-limit';
import { join } from 'path';
import './graphql.enums';

/**
 * Global GraphQL module.
 * Configures Apollo Server with code-first schema generation.
 * Introspection and playground are enabled only outside production.
 */
@Global()
@Module({
  imports: [
    GraphQLModule.forRoot<ApolloDriverConfig>({
      driver: ApolloDriver,
      autoSchemaFile: join(process.cwd(), 'src/graphql/schema.gql'),
      sortSchema: true,
      introspection: process.env.NODE_ENV !== 'production',
      playground: process.env.NODE_ENV !== 'production',
      context: ({ req }: any) => ({ req }),
      // Limit query depth to prevent nested DoS attacks
      validationRules: [depthLimit(7)],
      // Strip internal stack traces from error responses in production
      formatError: (error: GraphQLFormattedError) => {
        if (process.env.NODE_ENV === 'production') {
          const { stacktrace, ...safeExtensions } = (error.extensions ?? {}) as Record<string, unknown>;
          void stacktrace;
          return { ...error, extensions: safeExtensions };
        }
        return error;
      },
    }),
  ],
})
export class GraphqlModule {}
