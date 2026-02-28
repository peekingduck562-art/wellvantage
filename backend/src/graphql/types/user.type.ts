import { Field, ObjectType } from '@nestjs/graphql';
import { GraphQLISODateTime } from '@nestjs/graphql';
import { Role } from '@prisma/client';

/** GraphQL output type for the `User` model. */
@ObjectType()
export class UserType {
  @Field(() => String)
  id: string;

  @Field(() => String)
  email: string;

  @Field(() => String)
  name: string;

  @Field(() => String, { nullable: true })
  googleId?: string | null;

  @Field(() => String, { nullable: true })
  profilePicture?: string | null;

  @Field(() => Role)
  role: Role;

  @Field(() => GraphQLISODateTime, { nullable: true })
  lastLoginAt?: Date | null;

  @Field(() => GraphQLISODateTime)
  createdAt: Date;

  @Field(() => GraphQLISODateTime)
  updatedAt: Date;
}
