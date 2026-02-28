import { Injectable, NotFoundException, BadRequestException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../shared/prisma/prisma.service';
import { SlotStatus } from '@prisma/client';
import { RRule } from 'rrule';

/** Data required to create a new availability slot. */
interface CreateSlotData {
  trainerId: string;
  title: string;
  startTime: string;
  endTime: string;
  timezone: string;
  isRecurring?: boolean;
  recurrenceRule?: string;
  notes?: string;
}

/** Updatable fields for an existing slot. Status transitions are handled via `bookSlot`/`cancelBooking`. */
interface UpdateSlotData {
  title?: string;
  startTime?: string;
  endTime?: string;
  timezone?: string;
  isRecurring?: boolean;
  recurrenceRule?: string;
  notes?: string;
  status?: string;
}

/**
 * Service implementing availability slot business logic.
 * Handles CRUD, recurring slot expansion via RRULE, and booking state transitions.
 */
@Injectable()
export class AvailabilityService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Creates a new availability slot.
   * Validates that `endTime` is after `startTime`, and that a `recurrenceRule` is provided
   * whenever `isRecurring` is `true`.
   */
  async createSlot(dto: CreateSlotData) {
    if (!dto.trainerId) {
      throw new Error('Trainer ID is required');
    }

    const start = new Date(dto.startTime);
    const end = new Date(dto.endTime);
    if (end <= start) {
      throw new BadRequestException('endTime must be after startTime');
    }

    if (dto.isRecurring && !dto.recurrenceRule) {
      throw new BadRequestException(
        'recurrenceRule is required when isRecurring is true',
      );
    }

    return this.prisma.availabilitySlot.create({
      data: {
        trainerId: dto.trainerId,
        title: dto.title,
        startTime: new Date(dto.startTime),
        endTime: new Date(dto.endTime),
        timezone: dto.timezone,
        isRecurring: dto.isRecurring ?? false,
        recurrenceRule: dto.recurrenceRule,
        notes: dto.notes,
      },
    });
  }

  /**
   * Lists availability slots for the authenticated trainer.
   *
   * When `date` is provided, performs a calendar-day query:
   * - Returns one-off slots whose `startTime` falls on that day.
   * - Returns recurring slots whose RRULE produces at least one occurrence on that day.
   *
   * Otherwise filters by the optional `from`/`to` range on `startTime`.
   */
  async listSlots(params: {
    trainerId: string;
    status?: SlotStatus;
    from?: string;
    to?: string;
    date?: string; // calendar-day query: expands recurring slots via RRULE
  }) {
    const { trainerId, status, from, to, date } = params;

    if (date) {
      // Build a UTC window for the entire target day
      const dayStart = new Date(date);
      dayStart.setUTCHours(0, 0, 0, 0);
      const dayEnd = new Date(date);
      dayEnd.setUTCHours(23, 59, 59, 999);

      // 1. One-off slots that start within this day
      const oneOffSlots = await this.prisma.availabilitySlot.findMany({
        where: {
          trainerId: trainerId || undefined,
          status: status || undefined,
          isRecurring: false,
          startTime: { gte: dayStart, lte: dayEnd },
        },
        orderBy: { startTime: 'asc' },
      });

      // 2. Recurring slots that started on or before the target day
      const recurringSlots = await this.prisma.availabilitySlot.findMany({
        where: {
          trainerId: trainerId || undefined,
          status: status || undefined,
          isRecurring: true,
          recurrenceRule: { not: null },
          startTime: { lte: dayEnd }, // slot must have already begun
        },
      });

      // 3. Filter recurring slots whose RRULE produces an occurrence on the target day
      const matchingRecurring = recurringSlots.filter((slot) => {
        if (!slot.recurrenceRule) return false;
        try {
          // Parse the stored RRULE string into options, then attach the slot's
          // original startTime as DTSTART so occurrences are at the correct time-of-day
          const ruleOptions = RRule.parseString(slot.recurrenceRule);
          const rule = new RRule({ ...ruleOptions, dtstart: slot.startTime });
          const occurrences = rule.between(dayStart, dayEnd, true);
          return occurrences.length > 0;
        } catch {
          return false;
        }
      });

      // Merge, de-dup (shouldn't overlap), sort by original slot startTime (time-of-day)
      const all = [...oneOffSlots, ...matchingRecurring];
      all.sort((a, b) => {
        // Sort by time-of-day portion for consistent calendar ordering
        const aTime = a.startTime.getUTCHours() * 60 + a.startTime.getUTCMinutes();
        const bTime = b.startTime.getUTCHours() * 60 + b.startTime.getUTCMinutes();
        return aTime - bTime;
      });
      return all;
    }

    // Default: filter by from/to range on startTime
    return this.prisma.availabilitySlot.findMany({
      where: {
        trainerId: trainerId || undefined,
        status: status || undefined,
        startTime: {
          ...(from ? { gte: new Date(from) } : {}),
          ...(to ? { lte: new Date(to) } : {}),
        },
      },
      orderBy: { startTime: 'asc' },
    });
  }

  /**
   * Fetches a single availability slot by ID.
   * @throws {NotFoundException} when no slot with the given ID exists.
   */
  async getSlot(id: string) {
    const slot = await this.prisma.availabilitySlot.findUnique({
      where: { id },
    });

    if (!slot) {
      throw new NotFoundException('Availability slot not found');
    }

    return slot;
  }

  /**
   * Updates mutable fields on an existing slot.
   * Only the slot's trainer may perform this operation.
   * @throws {ForbiddenException} if the caller is not the slot owner.
   */
  async updateSlot(id: string, callerId: string, dto: UpdateSlotData) {
    const slot = await this.getSlot(id);
    if (slot.trainerId !== callerId) {
      throw new ForbiddenException('You can only update your own availability slots');
    }
    return this.prisma.availabilitySlot.update({
      where: { id },
      data: {
        title: dto.title,
        startTime: dto.startTime ? new Date(dto.startTime) : undefined,
        endTime: dto.endTime ? new Date(dto.endTime) : undefined,
        timezone: dto.timezone,
        isRecurring: dto.isRecurring,
        recurrenceRule: dto.recurrenceRule,
        notes: dto.notes,
        status: dto.status as SlotStatus | undefined,
      },
    });
  }

  /**
   * Permanently deletes an availability slot.
   * Only the slot's trainer may perform this operation.
   * @throws {ForbiddenException} if the caller is not the slot owner.
   */
  async deleteSlot(id: string, callerId: string) {
    const slot = await this.getSlot(id);
    if (slot.trainerId !== callerId) {
      throw new ForbiddenException('You can only delete your own availability slots');
    }
    return this.prisma.availabilitySlot.delete({
      where: { id },
    });
  }

  /**
   * Books an OPEN slot.
   * Called by the CLIENT app. clientId is the caller's own JWT sub.
   * The slot must be OPEN and the caller must not be the trainer of that slot.
   */
  async bookSlot(id: string, clientId: string) {
    const slot = await this.getSlot(id);
    if (slot.trainerId === clientId) {
      throw new BadRequestException('Trainers cannot book their own availability slots');
    }
    if (slot.status !== SlotStatus.OPEN) {
      throw new BadRequestException(
        `Slot is not available for booking (current status: ${slot.status})`,
      );
    }
    return this.prisma.availabilitySlot.update({
      where: { id },
      data: { status: SlotStatus.BOOKED, clientId },
    });
  }

  /**
   * Cancels a BOOKED slot — returns it to OPEN.
   * Allowed by either the booking client or the slot's trainer.
   */
  async cancelBooking(id: string, callerId: string) {
    const slot = await this.getSlot(id);
    if (slot.status !== SlotStatus.BOOKED) {
      throw new BadRequestException(
        `Slot is not booked (current status: ${slot.status})`,
      );
    }
    if (slot.clientId !== callerId && slot.trainerId !== callerId) {
      throw new ForbiddenException(
        'You can only cancel your own bookings',
      );
    }
    return this.prisma.availabilitySlot.update({
      where: { id },
      data: { status: SlotStatus.OPEN, clientId: null },
    });
  }
}
