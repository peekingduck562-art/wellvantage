import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AuthService } from '../src/auth/auth.service';
import { PrismaService } from '../src/shared/prisma/prisma.service';

// ─── helpers ─────────────────────────────────────────────────────────────────

function gql(app: INestApplication, token: string, query: string) {
  return request(app.getHttpServer())
    .post('/graphql')
    .set('Authorization', `Bearer ${token}`)
    .send({ query });
}

// ─── mutations / queries ──────────────────────────────────────────────────────

const CREATE_SLOT = (fields: string) => `mutation {
  createAvailabilitySlot(input: { ${fields} }) {
    id title startTime endTime timezone isRecurring recurrenceRule notes status
  }
}`;

const LIST_SLOTS = (filter: string) => `query {
  availabilitySlots(filter: { ${filter} }) {
    id title startTime endTime isRecurring recurrenceRule status
  }
}`;

const GET_SLOT = (id: string) => `query {
  availabilitySlot(id: "${id}") {
    id title startTime endTime timezone isRecurring recurrenceRule notes status
  }
}`;

const UPDATE_SLOT = (id: string, fields: string) => `mutation {
  updateAvailabilitySlot(id: "${id}", input: { ${fields} }) {
    id title startTime endTime isRecurring recurrenceRule status
  }
}`;

const DELETE_SLOT = (id: string) => `mutation {
  deleteAvailabilitySlot(id: "${id}") { id }
}`;

// ─── suite ────────────────────────────────────────────────────────────────────

describe('Availability (GraphQL e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let token: string;
  let trainerId: string;

  const createdIds: string[] = [];

  beforeAll(async () => {
    const module: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = module.createNestApplication();
    await app.init();

    prisma = app.get(PrismaService);

    const authService = app.get(AuthService);
    const result = await authService.handleGoogleLogin({
      googleId: 'test-google-id-availability-suite',
      email: 'availability-test@wellvantage.test',
      name: 'Availability Test Trainer',
    });
    token = result.accessToken;
    expect(token).toBeTruthy();

    // Decode sub from JWT payload (base64 middle segment)
    const payload = JSON.parse(
      Buffer.from(token.split('.')[1], 'base64url').toString(),
    );
    trainerId = payload.sub;
  });

  afterAll(async () => {
    // Clean up every slot created during the test run
    for (const id of createdIds) {
      try {
        await prisma.availabilitySlot.delete({ where: { id } });
      } catch {
        // already deleted by a test
      }
    }
    await app.close();
  });

  // ── auth guard ─────────────────────────────────────────────────────────────

  it('availabilitySlots › requires auth', async () => {
    const res = await request(app.getHttpServer())
      .post('/graphql')
      .send({ query: LIST_SLOTS('') });
    expect(res.body.errors).toBeDefined();
    expect(res.body.errors[0].message).toMatch(/Unauthorized/i);
  });

  it('createAvailabilitySlot › requires auth', async () => {
    const res = await request(app.getHttpServer())
      .post('/graphql')
      .send({
        query: CREATE_SLOT(
          `title: "No-auth slot" startTime: "2026-04-01T02:00:00.000Z" endTime: "2026-04-01T03:00:00.000Z" timezone: "UTC"`,
        ),
      });
    expect(res.body.errors).toBeDefined();
    expect(res.body.errors[0].message).toMatch(/Unauthorized/i);
  });

  // ── schema: trainerId not accepted from client ─────────────────────────────

  it('CreateAvailabilitySlotInput › does NOT expose trainerId field', async () => {
    const res = await gql(
      app,
      token,
      '{ __type(name: "CreateAvailabilitySlotInput") { inputFields { name } } }',
    );
    const fields: string[] = res.body.data.__type.inputFields.map(
      (f: { name: string }) => f.name,
    );
    expect(fields).not.toContain('trainerId');
    expect(fields).toContain('title');
    expect(fields).toContain('startTime');
    expect(fields).toContain('endTime');
    expect(fields).toContain('timezone');
    expect(fields).toContain('isRecurring');
    expect(fields).toContain('recurrenceRule');
  });

  // ── ownership security ─────────────────────────────────────────────────────

  describe('ownership security', () => {
    let ownerToken: string;
    let intruderToken: string;
    let slotId: string;

    beforeAll(async () => {
      const authService = app.get(AuthService);
      // Two different trainers
      const [ownerResult, intruderResult] = await Promise.all([
        authService.handleGoogleLogin({ googleId: 'owner-google-id', email: 'owner@wellvantage.test', name: 'Owner Trainer' }),
        authService.handleGoogleLogin({ googleId: 'intruder-google-id', email: 'intruder@wellvantage.test', name: 'Intruder Trainer' }),
      ]);
      ownerToken = ownerResult.accessToken;
      intruderToken = intruderResult.accessToken;

      // Owner creates a slot
      const res = await gql(app, ownerToken, CREATE_SLOT(
        `title: "Owner Slot" startTime: "2026-06-01T08:00:00.000Z" endTime: "2026-06-01T09:00:00.000Z" timezone: "UTC" isRecurring: false`,
      ));
      slotId = res.body.data.createAvailabilitySlot.id;
      createdIds.push(slotId);
    });

    it('updateAvailabilitySlot › non-owner cannot update another trainer\'s slot', async () => {
      const res = await gql(app, intruderToken, UPDATE_SLOT(slotId, `title: "Hijacked"`));
      expect(res.body.errors).toBeDefined();
      expect(res.body.errors[0].message).toMatch(/Forbidden|only update your own/i);

      // DB unchanged
      const db = await prisma.availabilitySlot.findUnique({ where: { id: slotId } });
      expect(db!.title).toBe('Owner Slot');
    });

    it('deleteAvailabilitySlot › non-owner cannot delete another trainer\'s slot', async () => {
      const res = await gql(app, intruderToken, DELETE_SLOT(slotId));
      expect(res.body.errors).toBeDefined();
      expect(res.body.errors[0].message).toMatch(/Forbidden|only delete your own/i);

      // DB record still exists
      const db = await prisma.availabilitySlot.findUnique({ where: { id: slotId } });
      expect(db).not.toBeNull();
    });
  });

  // ── non-recurring one-off slot ─────────────────────────────────────────────

  describe('non-recurring slot', () => {
    let slotId: string;

    it('createAvailabilitySlot › creates one-off slot, persists in DB', async () => {
      const res = await gql(
        app,
        token,
        CREATE_SLOT(
          `title: "Morning PT"
           startTime: "2026-04-07T01:00:00.000Z"
           endTime:   "2026-04-07T02:00:00.000Z"
           timezone:  "Asia/Kuala_Lumpur"
           isRecurring: false
           notes: "Bring mat"`,
        ),
      );
      expect(res.status).toBe(200);
      expect(res.body.errors).toBeUndefined();

      const slot = res.body.data.createAvailabilitySlot;
      expect(slot.id).toBeTruthy();
      expect(slot.title).toBe('Morning PT');
      expect(slot.startTime).toBe('2026-04-07T01:00:00.000Z');
      expect(slot.endTime).toBe('2026-04-07T02:00:00.000Z');
      expect(slot.timezone).toBe('Asia/Kuala_Lumpur');
      expect(slot.isRecurring).toBe(false);
      expect(slot.recurrenceRule).toBeNull();
      expect(slot.notes).toBe('Bring mat');
      expect(slot.status).toBe('OPEN');

      slotId = slot.id;
      createdIds.push(slotId);

      // ── DB verify ──
      const db = await prisma.availabilitySlot.findUnique({
        where: { id: slotId },
      });
      expect(db).not.toBeNull();
      expect(db!.title).toBe('Morning PT');
      expect(db!.timezone).toBe('Asia/Kuala_Lumpur');
      expect(db!.isRecurring).toBe(false);
      expect(db!.recurrenceRule).toBeNull();
      expect(db!.notes).toBe('Bring mat');
      expect(db!.status).toBe('OPEN');
      expect(db!.trainerId).toBe(trainerId); // inferred from JWT, not client input
    });

    it('availabilitySlot(id) › returns the slot', async () => {
      const res = await gql(app, token, GET_SLOT(slotId));
      expect(res.body.errors).toBeUndefined();
      const slot = res.body.data.availabilitySlot;
      expect(slot.id).toBe(slotId);
      expect(slot.title).toBe('Morning PT');
      expect(slot.notes).toBe('Bring mat');
    });

    it('updateAvailabilitySlot › changes title, DB confirms', async () => {
      const res = await gql(
        app,
        token,
        UPDATE_SLOT(slotId, `title: "Morning PT (updated)"`),
      );
      expect(res.body.errors).toBeUndefined();
      const slot = res.body.data.updateAvailabilitySlot;
      expect(slot.title).toBe('Morning PT (updated)');
      expect(slot.status).toBe('OPEN'); // status unchanged — cannot be set via updateSlot

      // ── DB verify ──
      const db = await prisma.availabilitySlot.findUnique({
        where: { id: slotId },
      });
      expect(db!.title).toBe('Morning PT (updated)');
      expect(db!.status).toBe('OPEN');
    });

    it('deleteAvailabilitySlot › removes slot, DB confirms null', async () => {
      const res = await gql(app, token, DELETE_SLOT(slotId));
      expect(res.body.errors).toBeUndefined();
      expect(res.body.data.deleteAvailabilitySlot.id).toBe(slotId);

      // ── DB verify ──
      const db = await prisma.availabilitySlot.findUnique({
        where: { id: slotId },
      });
      expect(db).toBeNull();

      createdIds.splice(createdIds.indexOf(slotId), 1); // already cleaned
    });
  });

  // ── recurring slot ────────────────────────────────────────────────────────

  describe('recurring slot', () => {
    let slotId: string;

    it('createAvailabilitySlot › creates weekly-Friday recurring slot, persists in DB', async () => {
      const res = await gql(
        app,
        token,
        CREATE_SLOT(
          `title: "Friday PT"
           startTime: "2026-04-10T03:30:00.000Z"
           endTime:   "2026-04-10T04:15:00.000Z"
           timezone:  "Asia/Kuala_Lumpur"
           isRecurring: true
           recurrenceRule: "FREQ=WEEKLY;BYDAY=FR"`,
        ),
      );
      expect(res.body.errors).toBeUndefined();

      const slot = res.body.data.createAvailabilitySlot;
      expect(slot.isRecurring).toBe(true);
      expect(slot.recurrenceRule).toBe('FREQ=WEEKLY;BYDAY=FR');

      slotId = slot.id;
      createdIds.push(slotId);

      // ── DB verify ──
      const db = await prisma.availabilitySlot.findUnique({
        where: { id: slotId },
      });
      expect(db!.isRecurring).toBe(true);
      expect(db!.recurrenceRule).toBe('FREQ=WEEKLY;BYDAY=FR');
      expect(db!.trainerId).toBe(trainerId);
    });

    it('createAvailabilitySlot › creates MWF multi-day recurring slot, persists in DB', async () => {
      const res = await gql(
        app,
        token,
        CREATE_SLOT(
          `title: "MWF Bootcamp"
           startTime: "2026-04-06T00:00:00.000Z"
           endTime:   "2026-04-06T01:00:00.000Z"
           timezone:  "Asia/Kuala_Lumpur"
           isRecurring: true
           recurrenceRule: "FREQ=WEEKLY;BYDAY=MO,WE,FR"`,
        ),
      );
      expect(res.body.errors).toBeUndefined();

      const slot = res.body.data.createAvailabilitySlot;
      expect(slot.recurrenceRule).toBe('FREQ=WEEKLY;BYDAY=MO,WE,FR');
      createdIds.push(slot.id);

      // ── DB verify ──
      const db = await prisma.availabilitySlot.findUnique({
        where: { id: slot.id },
      });
      expect(db!.recurrenceRule).toBe('FREQ=WEEKLY;BYDAY=MO,WE,FR');
    });

    it('updateAvailabilitySlot › toggles recurring OFF, DB confirms', async () => {
      const res = await gql(
        app,
        token,
        UPDATE_SLOT(slotId, `isRecurring: false`),
      );
      expect(res.body.errors).toBeUndefined();
      expect(res.body.data.updateAvailabilitySlot.isRecurring).toBe(false);

      const db = await prisma.availabilitySlot.findUnique({
        where: { id: slotId },
      });
      expect(db!.isRecurring).toBe(false);
    });

    it('updateAvailabilitySlot › toggles recurring back ON with new rule, DB confirms', async () => {
      const res = await gql(
        app,
        token,
        UPDATE_SLOT(
          slotId,
          `isRecurring: true recurrenceRule: "FREQ=WEEKLY;BYDAY=TU,TH"`,
        ),
      );
      expect(res.body.errors).toBeUndefined();
      const slot = res.body.data.updateAvailabilitySlot;
      expect(slot.isRecurring).toBe(true);
      expect(slot.recurrenceRule).toBe('FREQ=WEEKLY;BYDAY=TU,TH');

      const db = await prisma.availabilitySlot.findUnique({
        where: { id: slotId },
      });
      expect(db!.recurrenceRule).toBe('FREQ=WEEKLY;BYDAY=TU,TH');
    });
  });

  // ── date-range filter ─────────────────────────────────────────────────────

  describe('date-range filter', () => {
    let mondayId: string;
    let wednesdayId: string;
    let saturdayId: string;

    beforeAll(async () => {
      const [rMon, rWed, rSat] = await Promise.all([
        gql(
          app,
          token,
          CREATE_SLOT(
            `title: "Filter-Mon" startTime: "2026-05-04T01:00:00.000Z" endTime: "2026-05-04T02:00:00.000Z" timezone: "UTC" isRecurring: false`,
          ),
        ),
        gql(
          app,
          token,
          CREATE_SLOT(
            `title: "Filter-Wed" startTime: "2026-05-06T09:00:00.000Z" endTime: "2026-05-06T10:00:00.000Z" timezone: "UTC" isRecurring: false`,
          ),
        ),
        gql(
          app,
          token,
          CREATE_SLOT(
            `title: "Filter-Sat" startTime: "2026-05-09T04:00:00.000Z" endTime: "2026-05-09T06:00:00.000Z" timezone: "UTC" isRecurring: false`,
          ),
        ),
      ]);

      mondayId = rMon.body.data.createAvailabilitySlot.id;
      wednesdayId = rWed.body.data.createAvailabilitySlot.id;
      saturdayId = rSat.body.data.createAvailabilitySlot.id;
      createdIds.push(mondayId, wednesdayId, saturdayId);
    });

    it('filter by Monday date › returns Monday slot, excludes Wed and Sat', async () => {
      const res = await gql(
        app,
        token,
        LIST_SLOTS(
          `from: "2026-05-04T00:00:00.000Z" to: "2026-05-04T23:59:59.000Z"`,
        ),
      );
      expect(res.body.errors).toBeUndefined();
      const ids = res.body.data.availabilitySlots.map((s: { id: string }) => s.id);
      expect(ids).toContain(mondayId);
      expect(ids).not.toContain(wednesdayId);
      expect(ids).not.toContain(saturdayId);
    });

    it('filter by Wednesday date › returns Wednesday slot, excludes Mon and Sat', async () => {
      const res = await gql(
        app,
        token,
        LIST_SLOTS(
          `from: "2026-05-06T00:00:00.000Z" to: "2026-05-06T23:59:59.000Z"`,
        ),
      );
      const ids = res.body.data.availabilitySlots.map((s: { id: string }) => s.id);
      expect(ids).toContain(wednesdayId);
      expect(ids).not.toContain(mondayId);
      expect(ids).not.toContain(saturdayId);
    });

    it('filter by Saturday date › returns Saturday slot only', async () => {
      const res = await gql(
        app,
        token,
        LIST_SLOTS(
          `from: "2026-05-09T00:00:00.000Z" to: "2026-05-09T23:59:59.000Z"`,
        ),
      );
      const ids = res.body.data.availabilitySlots.map((s: { id: string }) => s.id);
      expect(ids).toContain(saturdayId);
      expect(ids).not.toContain(mondayId);
      expect(ids).not.toContain(wednesdayId);
    });

    it('no filter › returns all caller\'s slots', async () => {
      const res = await gql(
        app,
        token,
        LIST_SLOTS(''),
      );
      const ids = res.body.data.availabilitySlots.map((s: { id: string }) => s.id);
      expect(ids).toContain(mondayId);
      expect(ids).toContain(wednesdayId);
      expect(ids).toContain(saturdayId);
    });
  });

  // ── date filter with recurring slot expansion ──────────────────────────────
  //
  // These tests prove the gap is fixed: querying by `date` returns recurring
  // slots whose RRULE produces an occurrence on that day, even if the DB row's
  // startTime is a completely different week.
  //
  describe('date filter — recurring slot expansion', () => {
    // Slots created in beforeAll; IDs tracked for cleanup
    let weeklyFridayId: string;  // FREQ=WEEKLY;BYDAY=FR  — starts 2026-07-10 (Fri)
    let mwfId: string;           // FREQ=WEEKLY;BYDAY=MO,WE,FR — starts 2026-07-06 (Mon)
    let oneOffFridayId: string;  // one-off on 2026-07-17 (Fri) — same day as a recurrence

    beforeAll(async () => {
      const [rFri, rMwf, rOneOff] = await Promise.all([
        // Weekly-Friday slot — original date is 2026-07-10 (Friday)
        gql(app, token, CREATE_SLOT(
          `title: "Weekly Friday Yoga"
           startTime: "2026-07-10T03:30:00.000Z"
           endTime:   "2026-07-10T04:15:00.000Z"
           timezone:  "Asia/Kuala_Lumpur"
           isRecurring: true
           recurrenceRule: "FREQ=WEEKLY;BYDAY=FR"`,
        )),
        // MWF slot — original date is 2026-07-06 (Monday)
        gql(app, token, CREATE_SLOT(
          `title: "MWF Morning Run"
           startTime: "2026-07-06T01:00:00.000Z"
           endTime:   "2026-07-06T02:00:00.000Z"
           timezone:  "Asia/Kuala_Lumpur"
           isRecurring: true
           recurrenceRule: "FREQ=WEEKLY;BYDAY=MO,WE,FR"`,
        )),
        // One-off on the *next* Friday 2026-07-17 — should appear alongside the recurring slot
        gql(app, token, CREATE_SLOT(
          `title: "One-off Friday PT"
           startTime: "2026-07-17T06:00:00.000Z"
           endTime:   "2026-07-17T07:00:00.000Z"
           timezone:  "Asia/Kuala_Lumpur"
           isRecurring: false`,
        )),
      ]);

      expect(rFri.body.errors).toBeUndefined();
      expect(rMwf.body.errors).toBeUndefined();
      expect(rOneOff.body.errors).toBeUndefined();

      weeklyFridayId = rFri.body.data.createAvailabilitySlot.id;
      mwfId          = rMwf.body.data.createAvailabilitySlot.id;
      oneOffFridayId = rOneOff.body.data.createAvailabilitySlot.id;
      createdIds.push(weeklyFridayId, mwfId, oneOffFridayId);

      // DB sanity: all three created
      const [dbFri, dbMwf, dbOneOff] = await Promise.all([
        prisma.availabilitySlot.findUnique({ where: { id: weeklyFridayId } }),
        prisma.availabilitySlot.findUnique({ where: { id: mwfId } }),
        prisma.availabilitySlot.findUnique({ where: { id: oneOffFridayId } }),
      ]);
      expect(dbFri!.isRecurring).toBe(true);
      expect(dbFri!.recurrenceRule).toBe('FREQ=WEEKLY;BYDAY=FR');
      expect(dbMwf!.recurrenceRule).toBe('FREQ=WEEKLY;BYDAY=MO,WE,FR');
      expect(dbOneOff!.isRecurring).toBe(false);
    });

    // ── 1. Original date of recurring slot ──────────────────────────────────
    it('date=2026-07-10 (Fri) › returns weekly-Friday slot on its own first occurrence', async () => {
      const res = await gql(app, token, LIST_SLOTS(
        `date: "2026-07-10T00:00:00.000Z"`,
      ));
      expect(res.body.errors).toBeUndefined();
      const ids = res.body.data.availabilitySlots.map((s: { id: string }) => s.id);
      expect(ids).toContain(weeklyFridayId);        // ← recurring, original date
      expect(ids).toContain(mwfId);                 // ← MWF recurs on Fridays too
      expect(ids).not.toContain(oneOffFridayId);    // ← one-off is on 2026-07-17, not today
    });

    // ── 2. NEXT Friday (one week later) — the key recurring gap test ─────────
    it('date=2026-07-17 (next Fri) › weekly-Friday slot appears even though its DB startTime is 2026-07-10', async () => {
      const res = await gql(app, token, LIST_SLOTS(
        `date: "2026-07-17T00:00:00.000Z"`,
      ));
      expect(res.body.errors).toBeUndefined();
      const slots = res.body.data.availabilitySlots;
      const ids = slots.map((s: { id: string }) => s.id);

      // Recurring slot appears despite DB row being a week earlier
      expect(ids).toContain(weeklyFridayId);

      // MWF also recurs on Fridays — appears too
      expect(ids).toContain(mwfId);

      // One-off on this exact Friday
      expect(ids).toContain(oneOffFridayId);

      // DB check: the DB row still has the original startTime (2026-07-10)
      const db = await prisma.availabilitySlot.findUnique({ where: { id: weeklyFridayId } });
      expect(db!.startTime.toISOString()).toBe('2026-07-10T03:30:00.000Z');
      // ^ proves FE is seeing the recurrence expansion, NOT a different DB row
    });

    // ── 3. A Saturday — recurring slots should NOT appear ───────────────────
    it('date=2026-07-11 (Sat) › neither weekly-Friday nor MWF slot appears', async () => {
      const res = await gql(app, token, LIST_SLOTS(
        `date: "2026-07-11T00:00:00.000Z"`,
      ));
      expect(res.body.errors).toBeUndefined();
      const ids = res.body.data.availabilitySlots.map((s: { id: string }) => s.id);
      expect(ids).not.toContain(weeklyFridayId);
      expect(ids).not.toContain(mwfId);
      expect(ids).not.toContain(oneOffFridayId);
    });

    // ── 4. A Monday — only MWF appears, not the weekly-Friday slot ──────────
    it('date=2026-07-13 (Mon) › MWF slot appears, weekly-Friday slot does NOT', async () => {
      const res = await gql(app, token, LIST_SLOTS(
        `date: "2026-07-13T00:00:00.000Z"`,
      ));
      expect(res.body.errors).toBeUndefined();
      const ids = res.body.data.availabilitySlots.map((s: { id: string }) => s.id);
      expect(ids).toContain(mwfId);              // Monday is in MWF
      expect(ids).not.toContain(weeklyFridayId); // Friday-only slot absent
      expect(ids).not.toContain(oneOffFridayId); // one-off is on a Friday
    });

    // ── 5. A Tuesday — neither recurring slot appears ───────────────────────
    it('date=2026-07-14 (Tue) › neither recurring slot appears', async () => {
      const res = await gql(app, token, LIST_SLOTS(
        `date: "2026-07-14T00:00:00.000Z"`,
      ));
      expect(res.body.errors).toBeUndefined();
      const ids = res.body.data.availabilitySlots.map((s: { id: string }) => s.id);
      expect(ids).not.toContain(weeklyFridayId);
      expect(ids).not.toContain(mwfId);
      expect(ids).not.toContain(oneOffFridayId);
    });

    // ── 6. A Wednesday — only MWF appears ───────────────────────────────────
    it('date=2026-07-15 (Wed) › MWF slot appears, weekly-Friday slot does NOT', async () => {
      const res = await gql(app, token, LIST_SLOTS(
        `date: "2026-07-15T00:00:00.000Z"`,
      ));
      expect(res.body.errors).toBeUndefined();
      const ids = res.body.data.availabilitySlots.map((s: { id: string }) => s.id);
      expect(ids).toContain(mwfId);
      expect(ids).not.toContain(weeklyFridayId);
    });

    // ── 7. date filter vs from/to — they are independent ────────────────────
    it('from/to filter is unaffected — still only returns slots in that raw time window', async () => {
      // from/to for 2026-07-17 should return the one-off slot but NOT the recurring
      // slot whose DB startTime is 2026-07-10 (outside the window)
      const res = await gql(app, token, LIST_SLOTS(
        `from: "2026-07-17T00:00:00.000Z" to: "2026-07-17T23:59:59.000Z"`,
      ));
      expect(res.body.errors).toBeUndefined();
      const ids = res.body.data.availabilitySlots.map((s: { id: string }) => s.id);
      expect(ids).toContain(oneOffFridayId);       // one-off starts on 2026-07-17
      expect(ids).not.toContain(weeklyFridayId);   // DB startTime is 2026-07-10 — excluded by from/to
    });

    // ── 8. AvailabilitySlotsFilterInput schema exposes date field ────────────
    it('AvailabilitySlotsFilterInput › schema exposes date field', async () => {
      const res = await gql(
        app,
        token,
        '{ __type(name: "AvailabilitySlotsFilterInput") { inputFields { name } } }',
      );
      const fields: string[] = res.body.data.__type.inputFields.map(
        (f: { name: string }) => f.name,
      );
      expect(fields).toContain('date');
      expect(fields).toContain('from');
      expect(fields).toContain('to');
      expect(fields).toContain('status');
      expect(fields).not.toContain('trainerId');
      expect(fields).not.toContain('clientId');
    });
  });

  // ── createSlot input validation ───────────────────────────────────────────

  describe('createSlot input validation', () => {
    it('createSlot › endTime before startTime returns error', async () => {
      const res = await gql(
        app,
        token,
        CREATE_SLOT(
          `title: "Bad time range" startTime: "2026-09-01T10:00:00.000Z" endTime: "2026-09-01T09:00:00.000Z" timezone: "UTC" isRecurring: false`,
        ),
      );
      expect(res.body.errors).toBeDefined();
      expect(res.body.errors[0].message).toMatch(/endTime must be after startTime/i);
    });

    it('createSlot › isRecurring true without recurrenceRule returns error', async () => {
      const res = await gql(
        app,
        token,
        CREATE_SLOT(
          `title: "Missing rule" startTime: "2026-09-01T10:00:00.000Z" endTime: "2026-09-01T11:00:00.000Z" timezone: "UTC" isRecurring: true`,
        ),
      );
      expect(res.body.errors).toBeDefined();
      expect(res.body.errors[0].message).toMatch(/recurrenceRule is required/i);
    });
  });
});
