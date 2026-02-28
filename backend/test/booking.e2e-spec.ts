import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AuthService } from '../src/auth/auth.service';
import { PrismaService } from '../src/shared/prisma/prisma.service';

// ─── helpers ──────────────────────────────────────────────────────────────────

function gql(app: INestApplication, token: string, query: string) {
  return request(app.getHttpServer())
    .post('/graphql')
    .set('Authorization', `Bearer ${token}`)
    .send({ query });
}

function userId(token: string): string {
  return JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()).sub;
}

// ─── suite ────────────────────────────────────────────────────────────────────

describe('Book Client Slots (GraphQL e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  let trainerToken: string;
  let clientToken: string;
  let thirdToken: string;   // unrelated user — cannot book or cancel other people's slots
  let trainerId: string;
  let clientId: string;

  const createdIds: string[] = [];

  beforeAll(async () => {
    const module: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = module.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);

    const authService = app.get(AuthService);

    const trainer = await authService.handleGoogleLogin({
      googleId: 'booking-test-trainer-001',
      email: 'booking-trainer@wellvantage.test',
      name: 'Booking Trainer',
    });
    trainerToken = trainer.accessToken;
    trainerId = userId(trainerToken);

    const client = await authService.handleGoogleLogin({
      googleId: 'booking-test-client-001',
      email: 'booking-client@wellvantage.test',
      name: 'Booking Client',
    });
    clientToken = client.accessToken;
    clientId = userId(clientToken);

    const third = await authService.handleGoogleLogin({
      googleId: 'booking-test-third-001',
      email: 'booking-third@wellvantage.test',
      name: 'Third Party',
    });
    thirdToken = third.accessToken;
  });

  afterAll(async () => {
    for (const id of createdIds) {
      try {
        await prisma.availabilitySlot.delete({ where: { id } });
      } catch { /* already deleted */ }
    }
    await app.close();
  });

  // helper: trainer creates a slot and returns its id
  async function createOpenSlot(start: string, end: string): Promise<string> {
    const res = await gql(
      app, trainerToken,
      `mutation {
        createAvailabilitySlot(input: {
          title: "PT Session"
          startTime: "${start}"
          endTime:   "${end}"
          timezone:  "Asia/Kuala_Lumpur"
          isRecurring: false
        }) { id }
      }`,
    );
    const id: string = res.body.data.createAvailabilitySlot.id;
    createdIds.push(id);
    return id;
  }

  // ── status filter on list ──────────────────────────────────────────────────

  describe('availabilitySlots with status filter', () => {
    let openId: string;
    let bookedId: string;

    beforeAll(async () => {
      openId = await createOpenSlot('2026-06-01T01:00:00.000Z', '2026-06-01T02:00:00.000Z');
      bookedId = await createOpenSlot('2026-06-01T03:00:00.000Z', '2026-06-01T04:00:00.000Z');

      // book the second slot directly via DB to set it up
      await prisma.availabilitySlot.update({
        where: { id: bookedId },
        data: { status: 'BOOKED', clientId },
      });
    });

    it('status: OPEN filter returns only open slots', async () => {
      const res = await gql(app, trainerToken,
        `query {
          availabilitySlots(filter: {
            status: OPEN
            from: "2026-06-01T00:00:00.000Z"
            to:   "2026-06-01T23:59:59.000Z"
          }) { id status }
        }`,
      );
      expect(res.body.errors).toBeUndefined();
      const slots = res.body.data.availabilitySlots;
      const ids = slots.map((s: { id: string }) => s.id);
      expect(ids).toContain(openId);
      expect(ids).not.toContain(bookedId);
      expect(slots.every((s: { status: string }) => s.status === 'OPEN')).toBe(true);
    });

    it('status: BOOKED filter returns only booked slots', async () => {
      const res = await gql(app, trainerToken,
        `query {
          availabilitySlots(filter: {
            status: BOOKED
            from: "2026-06-01T00:00:00.000Z"
            to:   "2026-06-01T23:59:59.000Z"
          }) { id status clientId }
        }`,
      );
      const slots = res.body.data.availabilitySlots;
      const ids = slots.map((s: { id: string }) => s.id);
      expect(ids).toContain(bookedId);
      expect(ids).not.toContain(openId);
    });

    it('no status filter returns all slots', async () => {
      const res = await gql(app, trainerToken,
        `query {
          availabilitySlots(filter: {
            from: "2026-06-01T00:00:00.000Z"
            to:   "2026-06-01T23:59:59.000Z"
          }) { id }
        }`,
      );
      const ids = res.body.data.availabilitySlots.map((s: { id: string }) => s.id);
      expect(ids).toContain(openId);
      expect(ids).toContain(bookedId);
    });
  });

  // ── bookSlot mutation ──────────────────────────────────────────────────────
  // The CLIENT app calls bookSlot. clientId is taken from the client's own JWT.
  // The trainer only manages slots on the "Book Client Slots" screen
  // (view OPEN slots + hard-delete via deleteAvailabilitySlot).

  describe('bookSlot mutation', () => {
    let slotId: string;

    beforeAll(async () => {
      slotId = await createOpenSlot('2026-06-02T01:30:00.000Z', '2026-06-02T02:15:00.000Z');
    });

    it('client books an OPEN slot → status=BOOKED, clientId=caller JWT sub in DB', async () => {
      const res = await gql(app, clientToken,
        `mutation { bookSlot(slotId: "${slotId}") { id status clientId } }`,
      );
      expect(res.body.errors).toBeUndefined();
      const slot = res.body.data.bookSlot;
      expect(slot.status).toBe('BOOKED');
      expect(slot.clientId).toBe(clientId);     // client's own JWT sub stored

      // ── DB verify: clientId is the CLIENT's id, not the trainer's ──
      const db = await prisma.availabilitySlot.findUnique({ where: { id: slotId } });
      expect(db!.status).toBe('BOOKED');
      expect(db!.clientId).toBe(clientId);
      expect(db!.clientId).not.toBe(trainerId); // trainer's JWT sub must NOT be stored
    });

    it('cannot book an already-BOOKED slot', async () => {
      const res = await gql(app, clientToken,
        `mutation { bookSlot(slotId: "${slotId}") { id status } }`,
      );
      expect(res.body.errors).toBeDefined();
      expect(res.body.errors[0].message).toMatch(/not available/i);
    });

    it('trainer cannot book their own availability slot', async () => {
      const ownSlot = await createOpenSlot('2026-06-02T07:00:00.000Z', '2026-06-02T08:00:00.000Z');
      const res = await gql(app, trainerToken,
        `mutation { bookSlot(slotId: "${ownSlot}") { id } }`,
      );
      expect(res.body.errors).toBeDefined();
      expect(res.body.errors[0].message).toMatch(/own availability/i);

      // DB: slot must still be OPEN
      const db = await prisma.availabilitySlot.findUnique({ where: { id: ownSlot } });
      expect(db!.status).toBe('OPEN');
      expect(db!.clientId).toBeNull();
    });

    it('bookSlot requires auth', async () => {
      const res = await request(app.getHttpServer())
        .post('/graphql')
        .send({ query: `mutation { bookSlot(slotId: "${slotId}") { id } }` });
      expect(res.body.errors[0].message).toMatch(/Unauthorized/i);
    });
  });

  // ── cancelBooking ─────────────────────────────────────────────────────────
  // Three principals: the trainer (slot owner), the booking client, and a third
  // party. Only trainer + booking client may cancel. Third party is forbidden.

  describe('cancelBooking mutation', () => {
    let trainerCancelSlot: string;  // trainer will cancel this
    let clientCancelSlot: string;   // booking client will cancel this
    let thirdPartySlot: string;     // third party should be forbidden

    beforeAll(async () => {
      trainerCancelSlot = await createOpenSlot('2026-06-03T01:00:00.000Z', '2026-06-03T02:00:00.000Z');
      clientCancelSlot  = await createOpenSlot('2026-06-03T03:00:00.000Z', '2026-06-03T04:00:00.000Z');
      thirdPartySlot    = await createOpenSlot('2026-06-03T05:00:00.000Z', '2026-06-03T06:00:00.000Z');

      // client books all three slots via the client app (their JWT sub = clientId)
      for (const id of [trainerCancelSlot, clientCancelSlot, thirdPartySlot]) {
        await gql(app, clientToken,
          `mutation { bookSlot(slotId: "${id}") { id } }`,
        );
      }
    });

    it('third party cannot cancel a booking they have no relation to', async () => {
      const res = await gql(app, thirdToken,
        `mutation { cancelBooking(slotId: "${thirdPartySlot}") { id } }`,
      );
      expect(res.body.errors).toBeDefined();
      expect(res.body.errors[0].message).toMatch(/own bookings/i);

      // DB: still BOOKED
      const db = await prisma.availabilitySlot.findUnique({ where: { id: thirdPartySlot } });
      expect(db!.status).toBe('BOOKED');
    });

    it('trainer (slot owner) cancels a booking on their own slot → status=OPEN, clientId=null', async () => {
      const res = await gql(app, trainerToken,
        `mutation { cancelBooking(slotId: "${trainerCancelSlot}") { id status clientId } }`,
      );
      expect(res.body.errors).toBeUndefined();
      const slot = res.body.data.cancelBooking;
      expect(slot.status).toBe('OPEN');
      expect(slot.clientId).toBeNull();

      // ── DB verify ──
      const db = await prisma.availabilitySlot.findUnique({ where: { id: trainerCancelSlot } });
      expect(db!.status).toBe('OPEN');
      expect(db!.clientId).toBeNull();
    });

    it('booking client cancels their own booking → status=OPEN, clientId=null', async () => {
      const res = await gql(app, clientToken,
        `mutation { cancelBooking(slotId: "${clientCancelSlot}") { id status clientId } }`,
      );
      expect(res.body.errors).toBeUndefined();
      const slot = res.body.data.cancelBooking;
      expect(slot.status).toBe('OPEN');
      expect(slot.clientId).toBeNull();

      // ── DB verify ──
      const db = await prisma.availabilitySlot.findUnique({ where: { id: clientCancelSlot } });
      expect(db!.status).toBe('OPEN');
      expect(db!.clientId).toBeNull();
    });

    it('cannot cancel a slot that is not BOOKED', async () => {
      // trainerCancelSlot is now OPEN — cancelling it again should fail
      const res = await gql(app, trainerToken,
        `mutation { cancelBooking(slotId: "${trainerCancelSlot}") { id } }`,
      );
      expect(res.body.errors).toBeDefined();
      expect(res.body.errors[0].message).toMatch(/not booked/i);
    });
  });

  // ── date-range filter fix: startTime-based ────────────────────────────────

  describe('date-range filter uses startTime (not endTime)', () => {
    it('late-night slot (ends after midnight) is included in its start-date query', async () => {
      // slot starts 23:00 on June 5, ends 00:30 on June 6 (crosses midnight)
      const lateId = await createOpenSlot(
        '2026-06-05T15:00:00.000Z',  // 23:00 MYT June 5
        '2026-06-05T16:30:00.000Z',  // 00:30 MYT June 6
      );

      const res = await gql(app, trainerToken,
        `query {
          availabilitySlots(filter: {
            from: "2026-06-05T00:00:00.000Z"
            to:   "2026-06-05T23:59:59.000Z"
          }) { id }
        }`,
      );
      const ids = res.body.data.availabilitySlots.map((s: { id: string }) => s.id);
      expect(ids).toContain(lateId); // must be included — it STARTS on June 5
    });
  });
});
