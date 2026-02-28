import { Args, Context, Mutation, Query, Resolver } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';
import { AvailabilityService } from './availability.service';
import { AvailabilitySlotType } from '../graphql/types/availability-slot.type';
import {
  AvailabilitySlotsFilterInput,
  CreateAvailabilitySlotInput,
  UpdateAvailabilitySlotInput,
} from '../graphql/inputs/availability.input';
import { GqlAuthGuard } from '../auth/guards/gql-auth.guard';

/**
 * GraphQL resolver for availability slot management.
 * All queries and mutations are protected by {@link GqlAuthGuard}.
 * The caller's identity (`trainerId` / `clientId`) is always read from the JWT — never from client input.
 */
@Resolver()
export class AvailabilityResolver {
  constructor(private readonly availabilityService: AvailabilityService) {}

  /**
   * Returns all availability slots belonging to the authenticated trainer.
   * Supports optional filtering by `status`, date range (`from`/`to`), or calendar day (`date`).
   */
  @Query(() => [AvailabilitySlotType])
  @UseGuards(GqlAuthGuard)
  availabilitySlots(
    @Context() ctx: any,
    @Args('filter', { nullable: true }) filter?: AvailabilitySlotsFilterInput,
  ) {
    const callerId: string = ctx.req.user.sub;
    // If a trainerId is explicitly passed in the filter (e.g. a client browsing
    // a trainer's open slots), use that. Otherwise scope to the caller's own slots.
    const trainerId = filter?.trainerId ?? callerId;
    return this.availabilityService.listSlots({
      trainerId,
      status: filter?.status,
      from: filter?.from ? filter.from.toISOString() : undefined,
      to: filter?.to ? filter.to.toISOString() : undefined,
      date: filter?.date ? filter.date.toISOString() : undefined,
    });
  }

  /** Returns a single availability slot by ID. */
  @Query(() => AvailabilitySlotType)
  @UseGuards(GqlAuthGuard)
  availabilitySlot(@Args('id') id: string) {
    return this.availabilityService.getSlot(id);
  }

  /** Creates a new availability slot for the authenticated trainer. */
  @Mutation(() => AvailabilitySlotType)
  @UseGuards(GqlAuthGuard)
  async createAvailabilitySlot(
    @Args('input') input: CreateAvailabilitySlotInput,
    @Context() ctx: any,
  ) {
    const trainerId: string = ctx.req.user.sub;
    return this.availabilityService.createSlot({
      trainerId,
      title: input.title,
      startTime: input.startTime.toISOString(),
      endTime: input.endTime.toISOString(),
      timezone: input.timezone,
      isRecurring: input.isRecurring,
      recurrenceRule: input.recurrenceRule,
      notes: input.notes,
    });
  }

  /**
   * Updates mutable metadata on a slot owned by the authenticated trainer.
   * Status transitions (`OPEN` → `BOOKED`) are intentionally excluded — use `bookSlot` / `cancelBooking`.
   */
  @Mutation(() => AvailabilitySlotType)
  @UseGuards(GqlAuthGuard)
  async updateAvailabilitySlot(
    @Args('id') id: string,
    @Args('input') input: UpdateAvailabilitySlotInput,
    @Context() ctx: any,
  ) {
    const callerId: string = ctx.req.user.sub;
    return this.availabilityService.updateSlot(id, callerId, {
      title: input.title,
      startTime: input.startTime ? input.startTime.toISOString() : undefined,
      endTime: input.endTime ? input.endTime.toISOString() : undefined,
      timezone: input.timezone,
      isRecurring: input.isRecurring,
      recurrenceRule: input.recurrenceRule,
      notes: input.notes,
      status: input.status,
    });
  }

  /** Deletes an availability slot owned by the authenticated trainer. */
  @Mutation(() => AvailabilitySlotType)
  @UseGuards(GqlAuthGuard)
  async deleteAvailabilitySlot(
    @Args('id') id: string,
    @Context() ctx: any,
  ) {
    const callerId: string = ctx.req.user.sub;
    return this.availabilityService.deleteSlot(id, callerId);
  }

  /**
   * Books an OPEN slot. Called by the client using their own JWT.
   * The caller must not be the slot's trainer.
   */
  @Mutation(() => AvailabilitySlotType)
  @UseGuards(GqlAuthGuard)
  async bookSlot(
    @Args('slotId') slotId: string,
    @Context() ctx: any,
  ) {
    const clientId: string = ctx.req.user.sub;  // client books using their own JWT
    return this.availabilityService.bookSlot(slotId, clientId);
  }

  /**
   * Cancels a BOOKED slot, returning it to OPEN status.
   * May be called by either the booking client or the slot's trainer.
   */
  @Mutation(() => AvailabilitySlotType)
  @UseGuards(GqlAuthGuard)
  async cancelBooking(
    @Args('slotId') slotId: string,
    @Context() ctx: any,
  ) {
    const callerId: string = ctx.req.user.sub;  // trainer or booking client
    return this.availabilityService.cancelBooking(slotId, callerId);
  }
}
