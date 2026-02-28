/**
 * Availability CRUD — comprehensive live server test with DB diff proof.
 *
 * BEFORE snapshot → create 7 slots → update → AFTER snapshot.
 * Records are NOT deleted — the DB diff is the proof.
 *
 * Covers:
 *   - Non-recurring one-off slots (multiple dates/times)
 *   - Recurring slots: single day, multi-day, Mon-Fri pattern, daily
 *   - All screen fields: title, startTime, endTime, timezone, isRecurring, recurrenceRule, notes
 *   - date-range filter: in-range AND out-of-range exclusion
 *   - Update title, times, isRecurring toggle, status
 *   - TrainerId NOT accepted from client — inferred from JWT
 *
 * SlotStatus enum (Prisma): OPEN | BOOKED
 * Usage: JWT_TOKEN=<token> node test/availability-crud-test.mjs
 */

import { PrismaClient } from '@prisma/client';

const TOKEN = process.env.JWT_TOKEN || 'REPLACE_WITH_FRESH_JWT';
const TRAINER_ID = 'c386baec-67b9-457a-a776-1659e53f7656';
const GQL = 'http://localhost:8000/graphql';

const prisma = new PrismaClient();

async function gql(query) {
  const res = await fetch(GQL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${TOKEN}` },
    body: JSON.stringify({ query }),
  });
  return res.json();
}

let ok = 0, fail = 0;
const created = [];

function check(label, cond, detail = '') {
  if (cond) { console.log(`  ✅  ${label}`); ok++; }
  else { console.log(`  ❌  ${label}${detail ? ' — ' + detail : ''}`); fail++; }
}
async function dbSlotCount() {
  return prisma.availabilitySlot.count();
}

// ─── BASELINE ─────────────────────────────────────────────────────────────────
const baselineSlots = await dbSlotCount();
console.log(`\n  📊 DB [BASELINE] → AvailabilitySlots: ${baselineSlots}`);
async function createSlot(fields) {
  const entries = Object.entries(fields).map(([k, v]) => {
    if (v === null) return `${k}: null`;
    if (typeof v === 'string') return `${k}: "${v}"`;
    return `${k}: ${v}`;
  }).join('\n      ');
  const res = await gql(`mutation {
    createAvailabilitySlot(input: {
      ${entries}
    }) { id title startTime endTime timezone isRecurring recurrenceRule notes status }
  }`);
  if (res.data?.createAvailabilitySlot?.id) created.push(res.data.createAvailabilitySlot.id);
  return res;
}

async function deleteSlot(id) {
  return gql(`mutation { deleteAvailabilitySlot(id: "${id}") { id } }`);
}

// ══════════════════════════════════════════════════════════
// SECTION 1 — SECURITY: trainerId must NOT be accepted
// ══════════════════════════════════════════════════════════
console.log('\n══ SECURITY: trainerId rejected from input ══════════════');

const schemaCheck = await fetch(GQL, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${TOKEN}` },
  body: JSON.stringify({ query: '{ __type(name: "CreateAvailabilitySlotInput") { inputFields { name } } }' }),
});
const schemaData = await schemaCheck.json();
const inputFields = schemaData.data?.__type?.inputFields?.map(f => f.name) ?? [];
check('trainerId NOT in CreateAvailabilitySlotInput', !inputFields.includes('trainerId'));
check('title present', inputFields.includes('title'));
check('isRecurring present', inputFields.includes('isRecurring'));
check('recurrenceRule present', inputFields.includes('recurrenceRule'));

// ══════════════════════════════════════════════════════════
// SECTION 2 — NON-RECURRING (one-off sessions)
// ══════════════════════════════════════════════════════════
console.log('\n══ NON-RECURRING: one-off sessions ══════════════════════');

// 2a — Monday morning
const r2a = await createSlot({
  title: 'Morning PT',
  startTime: '2026-03-02T01:00:00.000Z',
  endTime:   '2026-03-02T02:00:00.000Z',
  timezone:  'Asia/Kuala_Lumpur',
  isRecurring: false,
});
const s2a = r2a.data?.createAvailabilitySlot;
check('2a — Morning PT (Mon)', !r2a.errors, JSON.stringify(r2a.errors));
check('2a — isRecurring = false', s2a?.isRecurring === false);
check('2a — status = OPEN', s2a?.status === 'OPEN');
check('2a — recurrenceRule is null', s2a?.recurrenceRule === null);
console.log(`     → ${s2a?.id}`);

// 2b — Wednesday evening with notes
const r2b = await createSlot({
  title: 'Evening Stretch',
  startTime: '2026-03-04T11:00:00.000Z',
  endTime:   '2026-03-04T11:30:00.000Z',
  timezone:  'Asia/Kuala_Lumpur',
  isRecurring: false,
  notes: 'Bring mat',
});
const s2b = r2b.data?.createAvailabilitySlot;
check('2b — Evening Stretch (Wed)', !r2b.errors, JSON.stringify(r2b.errors));
check('2b — isRecurring = false', s2b?.isRecurring === false);
check('2b — notes = "Bring mat"', s2b?.notes === 'Bring mat');
console.log(`     → ${s2b?.id}`);

// 2c — Saturday, UTC timezone
const r2c = await createSlot({
  title: 'Saturday Open Gym',
  startTime: '2026-03-07T04:00:00.000Z',
  endTime:   '2026-03-07T06:00:00.000Z',
  timezone:  'UTC',
  isRecurring: false,
});
const s2c = r2c.data?.createAvailabilitySlot;
check('2c — Saturday Open Gym (UTC)', !r2c.errors, JSON.stringify(r2c.errors));
check('2c — timezone = UTC', s2c?.timezone === 'UTC');
check('2c — isRecurring = false', s2c?.isRecurring === false);
console.log(`     → ${s2c?.id}`);

// DB verify
const [db2a, db2b, db2c] = await Promise.all([
  prisma.availabilitySlot.findUnique({ where: { id: s2a?.id } }),
  prisma.availabilitySlot.findUnique({ where: { id: s2b?.id } }),
  prisma.availabilitySlot.findUnique({ where: { id: s2c?.id } }),
]);
check('2a — in PostgreSQL', !!db2a);
check('2b — notes persisted in DB', db2b?.notes === 'Bring mat');
check('2c — in PostgreSQL', !!db2c);
check('all 3 — trainerId from JWT', [db2a, db2b, db2c].every(r => r?.trainerId === TRAINER_ID));

// ══════════════════════════════════════════════════════════
// SECTION 3 — RECURRING SLOTS
// ══════════════════════════════════════════════════════════
console.log('\n══ RECURRING: weekly patterns ═══════════════════════════');

// 3a — Every Friday
const r3a = await createSlot({
  title: 'Friday PT',
  startTime: '2026-03-06T03:30:00.000Z',
  endTime:   '2026-03-06T04:15:00.000Z',
  timezone:  'Asia/Kuala_Lumpur',
  isRecurring: true,
  recurrenceRule: 'FREQ=WEEKLY;BYDAY=FR',
});
const s3a = r3a.data?.createAvailabilitySlot;
check('3a — Friday PT (weekly FR)', !r3a.errors, JSON.stringify(r3a.errors));
check('3a — isRecurring = true', s3a?.isRecurring === true);
check('3a — recurrenceRule = FREQ=WEEKLY;BYDAY=FR', s3a?.recurrenceRule === 'FREQ=WEEKLY;BYDAY=FR');
console.log(`     → ${s3a?.id}`);

// 3b — Mon + Wed + Fri
const r3b = await createSlot({
  title: 'MWF Bootcamp',
  startTime: '2026-03-02T00:00:00.000Z',
  endTime:   '2026-03-02T01:00:00.000Z',
  timezone:  'Asia/Kuala_Lumpur',
  isRecurring: true,
  recurrenceRule: 'FREQ=WEEKLY;BYDAY=MO,WE,FR',
});
const s3b = r3b.data?.createAvailabilitySlot;
check('3b — MWF Bootcamp', !r3b.errors, JSON.stringify(r3b.errors));
check('3b — recurrenceRule = FREQ=WEEKLY;BYDAY=MO,WE,FR', s3b?.recurrenceRule === 'FREQ=WEEKLY;BYDAY=MO,WE,FR');
console.log(`     → ${s3b?.id}`);

// 3c — Tue + Thu
const r3c = await createSlot({
  title: 'Tue/Thu HIIT',
  startTime: '2026-03-03T10:00:00.000Z',
  endTime:   '2026-03-03T10:45:00.000Z',
  timezone:  'Asia/Kuala_Lumpur',
  isRecurring: true,
  recurrenceRule: 'FREQ=WEEKLY;BYDAY=TU,TH',
});
const s3c = r3c.data?.createAvailabilitySlot;
check('3c — Tue/Thu HIIT', !r3c.errors, JSON.stringify(r3c.errors));
check('3c — recurrenceRule = FREQ=WEEKLY;BYDAY=TU,TH', s3c?.recurrenceRule === 'FREQ=WEEKLY;BYDAY=TU,TH');
console.log(`     → ${s3c?.id}`);

// 3d — Daily
const r3d = await createSlot({
  title: 'Daily Check-in',
  startTime: '2026-03-02T23:00:00.000Z',
  endTime:   '2026-03-02T23:30:00.000Z',
  timezone:  'Asia/Kuala_Lumpur',
  isRecurring: true,
  recurrenceRule: 'FREQ=DAILY',
});
const s3d = r3d.data?.createAvailabilitySlot;
check('3d — Daily Check-in', !r3d.errors, JSON.stringify(r3d.errors));
check('3d — recurrenceRule = FREQ=DAILY', s3d?.recurrenceRule === 'FREQ=DAILY');
console.log(`     → ${s3d?.id}`);

// DB verify
const [db3a, db3b] = await Promise.all([
  prisma.availabilitySlot.findUnique({ where: { id: s3a?.id } }),
  prisma.availabilitySlot.findUnique({ where: { id: s3b?.id } }),
]);
check('3a — DB isRecurring = true', db3a?.isRecurring === true);
check('3b — DB recurrenceRule MO,WE,FR', db3b?.recurrenceRule === 'FREQ=WEEKLY;BYDAY=MO,WE,FR');

// ─── PEAK STATE ──────────────────────────────────────────────────────────
const peakSlots = await dbSlotCount();
console.log(`\n  📊 DB [AFTER creates] → AvailabilitySlots: ${peakSlots}`);
check(`DB — slots +${created.length} from baseline`, peakSlots === baselineSlots + created.length,
  `expected ${baselineSlots + created.length}, got ${peakSlots}`);

// ══════════════════════════════════════════════════════════
// SECTION 4 — DATE-RANGE FILTER
// ══════════════════════════════════════════════════════════
console.log('\n══ DATE-RANGE FILTER ════════════════════════════════════');

// Monday 2 Mar — expect: 2a (Morning PT), 3b (MWF startTime on Mon), 3d (Daily startTime on Mon)
//                exclude: 2b (Wed), 2c (Sat), 3a (Fri), 3c (Tue/Thu)
const mondayRes = await gql(`query {
  availabilitySlots(filter: {
    trainerId: "${TRAINER_ID}"
    from: "2026-03-02T00:00:00.000Z"
    to:   "2026-03-02T23:59:59.000Z"
  }) { id }
}`);
const monIds = mondayRes.data?.availabilitySlots?.map(s => s.id) ?? [];
check('Monday filter — includes 2a Morning PT', monIds.includes(s2a?.id));
check('Monday filter — includes 3b MWF Bootcamp', monIds.includes(s3b?.id));
check('Monday filter — includes 3d Daily', monIds.includes(s3d?.id));
check('Monday filter — EXCLUDES 2b Wed Evening', !monIds.includes(s2b?.id));
check('Monday filter — EXCLUDES 2c Sat Open Gym', !monIds.includes(s2c?.id));
check('Monday filter — EXCLUDES 3a Fri PT', !monIds.includes(s3a?.id));
check('Monday filter — EXCLUDES 3c Tue/Thu HIIT', !monIds.includes(s3c?.id));

// Friday 6 Mar — expect: 3a (Friday PT)
const friRes = await gql(`query {
  availabilitySlots(filter: {
    trainerId: "${TRAINER_ID}"
    from: "2026-03-06T00:00:00.000Z"
    to:   "2026-03-06T23:59:59.000Z"
  }) { id }
}`);
const friIds = friRes.data?.availabilitySlots?.map(s => s.id) ?? [];
check('Friday filter — includes 3a Friday PT', friIds.includes(s3a?.id));
check('Friday filter — EXCLUDES 2a Monday Morning', !friIds.includes(s2a?.id));
check('Friday filter — EXCLUDES 3c Tue/Thu HIIT', !friIds.includes(s3c?.id));

// Saturday 7 Mar — expect: 2c (Saturday Open Gym)
const satRes = await gql(`query {
  availabilitySlots(filter: {
    trainerId: "${TRAINER_ID}"
    from: "2026-03-07T00:00:00.000Z"
    to:   "2026-03-07T23:59:59.000Z"
  }) { id }
}`);
const satIds = satRes.data?.availabilitySlots?.map(s => s.id) ?? [];
check('Saturday filter — includes 2c Sat Open Gym', satIds.includes(s2c?.id));
check('Saturday filter — EXCLUDES 2a Mon Morning', !satIds.includes(s2a?.id));

// ══════════════════════════════════════════════════════════
// SECTION 5 — UPDATE
// ══════════════════════════════════════════════════════════
console.log('\n══ UPDATE ═══════════════════════════════════════════════');

// Toggle recurring OFF
const upd1 = await gql(`mutation {
  updateAvailabilitySlot(id: "${s3a?.id}", input: {
    title: "Friday PT (paused)"
    isRecurring: false
    status: BOOKED
  }) { id title isRecurring status }
}`);
const u1 = upd1.data?.updateAvailabilitySlot;
check('upd1 — title changed', u1?.title === 'Friday PT (paused)');
check('upd1 — isRecurring toggled false', u1?.isRecurring === false);
check('upd1 — status = BOOKED', u1?.status === 'BOOKED');

// Toggle non-recurring → recurring
const upd2 = await gql(`mutation {
  updateAvailabilitySlot(id: "${s2a?.id}", input: {
    isRecurring: true
    recurrenceRule: "FREQ=WEEKLY;BYDAY=MO"
  }) { id isRecurring recurrenceRule }
}`);
const u2 = upd2.data?.updateAvailabilitySlot;
check('upd2 — non-recurring → recurring', u2?.isRecurring === true);
check('upd2 — recurrenceRule added', u2?.recurrenceRule === 'FREQ=WEEKLY;BYDAY=MO');

// Change time only
const upd3 = await gql(`mutation {
  updateAvailabilitySlot(id: "${s2b?.id}", input: {
    startTime: "2026-03-04T12:00:00.000Z"
    endTime:   "2026-03-04T13:00:00.000Z"
  }) { id startTime endTime }
}`);
const u3 = upd3.data?.updateAvailabilitySlot;
check('upd3 — startTime updated', u3?.startTime === '2026-03-04T12:00:00.000Z');
check('upd3 — endTime updated', u3?.endTime === '2026-03-04T13:00:00.000Z');

// DB confirm
const dbUpd1 = await prisma.availabilitySlot.findUnique({ where: { id: s3a?.id } });
check('DB — isRecurring=false persisted', dbUpd1?.isRecurring === false);
check('DB — status=BOOKED persisted', dbUpd1?.status === 'BOOKED');

// ─── AFTER snapshot (records kept in DB) ─────────────────────────────────────
const afterSlots = await dbSlotCount();
console.log(`\n  📊 DB [AFTER] → AvailabilitySlots: ${afterSlots}`);
check(`DB — slots increased by ${created.length}`, afterSlots === baselineSlots + created.length,
  `expected ${baselineSlots + created.length}, got ${afterSlots}`);

await prisma.$disconnect();

console.log(`\n${'═'.repeat(56)}`);
console.log(`  BEFORE  → Slots: ${baselineSlots}`);
console.log(`  AFTER   → Slots: ${afterSlots}`);
console.log(`  DIFF    → Slots: +${afterSlots - baselineSlots}`);
console.log(`${'═'.repeat(56)}`);
console.log(`  ${ok + fail} checks — ${ok} passed, ${fail} failed`);
console.log(`${'═'.repeat(56)}\n`);

if (fail > 0) process.exit(1);
