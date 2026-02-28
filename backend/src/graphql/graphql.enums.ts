/**
 * Registers Prisma enums with the NestJS/GraphQL schema.
 * Must be imported before any resolver or type that references these enums.
 */
import { registerEnumType } from '@nestjs/graphql';
import { Role, SlotStatus } from '@prisma/client';

registerEnumType(Role, {
  name: 'Role',
});

registerEnumType(SlotStatus, {
  name: 'SlotStatus',
});
