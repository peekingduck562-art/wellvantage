/**
 * DB DIFF PROOF — creates rich varied data, snapshots BEFORE / PEAK / AFTER
 * Shows real DB changes:
 *  - multiple workout plans
 *  - multiple days + exercises per plan
 *  - availability slots: OPEN, BOOKED, recurring, non-recurring
 *  - booked slots with clientIds
 *
 *   node test/db-diff-proof.mjs
 */
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import { join, dirname } from 'path';
const _require = createRequire(import.meta.url);
const __dirname = dirname(fileURLToPath(import.meta.url));
_require('dotenv').config({ path: join(__dirname, '../.env') });

import { PrismaClient } from '../prisma/generated/index.js';

const BASE = 'http://localhost:8000/graphql';
const TOKEN = process.env.DEV_TOKEN;
if (!TOKEN) throw new Error('DEV_TOKEN not set in .env');

const prisma = new PrismaClient();
let passed = 0;
let failed = 0;

// ─── Trainer identity from JWT ─────────────────────────────────────────────
const TRAINER_ID = JSON.parse(
  Buffer.from(TOKEN.split('.')[1], 'base64url').toString(),
).sub;

// ─── helpers ───────────────────────────────────────────────────────────────
async function gql(query, tok = TOKEN) {
  const res = await fetch(BASE, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` },
    body: JSON.stringify({ query }),
  });
  return res.json();
}

function ok(label, condition, detail = '') {
  if (condition) { console.log(`  ✅  ${label}`); passed++; }
  else { console.log(`  ❌  ${label}${detail ? '  ←  ' + JSON.stringify(detail).slice(0, 120) : ''}`); failed++; }
}

// ─── Full DB snapshot ──────────────────────────────────────────────────────
async function snapshot(label) {
  const [plans, days, exercises, slots] = await Promise.all([
    prisma.workoutPlan.findMany({
      where: { trainerId: TRAINER_ID },
      include: {
        days: {
          include: { exercises: { orderBy: { exerciseOrder: 'asc' } } },
          orderBy: { dayOrder: 'asc' },
        },
      },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.workoutDay.count(),
    prisma.exercise.count(),
    prisma.availabilitySlot.findMany({
      where: { trainerId: TRAINER_ID },
      orderBy: { startTime: 'asc' },
    }),
  ]);

  const openSlots   = slots.filter(s => s.status === 'OPEN');
  const bookedSlots = slots.filter(s => s.status === 'BOOKED');
  const recurSlots  = slots.filter(s => s.isRecurring);
  const oneOff      = slots.filter(s => !s.isRecurring);

  console.log('\n' + '═'.repeat(70));
  console.log(`  📸  DB SNAPSHOT — ${label}`);
  console.log('═'.repeat(70));
  console.log(`  Your trainer id   : ${TRAINER_ID}`);
  console.log(`  workoutPlans (yours): ${plans.length}`);
  console.log(`  workoutDays  (total): ${days}`);
  console.log(`  exercises    (total): ${exercises}`);
  console.log(`  availabilitySlots  : ${slots.length}  (OPEN: ${openSlots.length}, BOOKED: ${bookedSlots.length}, recurring: ${recurSlots.length}, one-off: ${oneOff.length})`);

  if (plans.length) {
    console.log('\n  Workout Plans:');
    for (const p of plans) {
      console.log(`    📋  "${p.title}"  [${p.id.slice(0,8)}…]`);
      for (const d of p.days) {
        console.log(`          Day ${d.dayOrder}: "${d.name}"  [${d.muscleGroup ?? '—'}]`);
        for (const e of d.exercises) {
          console.log(`            ↳ ${e.name}  ${e.sets}×${e.reps}`);
        }
      }
    }
  }

  if (slots.length) {
    console.log('\n  Availability Slots:');
    for (const s of slots) {
      const tag = s.isRecurring ? '🔁 recurring' : '📅 one-off';
      const client = s.clientId ? `  booked-by:${s.clientId.slice(0,8)}…` : '';
      console.log(`    [${s.status.padEnd(6)}]  ${tag}  "${s.title}"${client}`);
      if (s.recurrenceRule) console.log(`              rule: ${s.recurrenceRule}`);
    }
  }

  console.log('═'.repeat(70) + '\n');
  return { plans, slots };
}

// ═══════════════════════════════════════════════════════════════════════════
// PHASE 0 — BASELINE
// ═══════════════════════════════════════════════════════════════════════════
console.log('\n\n' + '▓'.repeat(70));
console.log('  PHASE 0 — BASELINE (before any writes)');
console.log('▓'.repeat(70));
await snapshot('BASELINE');

// ═══════════════════════════════════════════════════════════════════════════
// PHASE 1 — CREATE WORKOUT DATA
// ═══════════════════════════════════════════════════════════════════════════
console.log('▓'.repeat(70));
console.log('  PHASE 1 — WRITING: 2 plans × 2 days × 2 exercises');
console.log('▓'.repeat(70));

// track created IDs for display only (no cleanup — data stays in DB)
const createdIds = { plans: [], days: [], exercises: [], slots: [] };

// Plan A: Chest & Triceps
const planARes = await gql(`mutation { createWorkoutPlan(input: { title: "Chest & Triceps", notes: "Push day — 2 sets each" }) { id title } }`);
ok('createWorkoutPlan A', !planARes.errors, planARes.errors);
const planAId = planARes.data?.createWorkoutPlan?.id;
createdIds.plans.push(planAId);

let dbPlanA = await prisma.workoutPlan.findUnique({ where: { id: planAId } });
ok('Plan A — DB row exists', !!dbPlanA);
ok('Plan A — title matches', dbPlanA?.title === 'Chest & Triceps');

const dayA1Res = await gql(`mutation { addWorkoutDay(planId: "${planAId}", input: { muscleGroup: "Chest" }) { id name dayOrder } }`);
ok('addWorkoutDay A1', !dayA1Res.errors, dayA1Res.errors);
const dayA1Id = dayA1Res.data?.addWorkoutDay?.id;
createdIds.days.push(dayA1Id);

const dayA2Res = await gql(`mutation { addWorkoutDay(planId: "${planAId}", input: { muscleGroup: "Triceps" }) { id name dayOrder } }`);
ok('addWorkoutDay A2', !dayA2Res.errors, dayA2Res.errors);
const dayA2Id = dayA2Res.data?.addWorkoutDay?.id;
createdIds.days.push(dayA2Id);

// Exercises for Day A1
const exA1Res = await gql(`mutation { addExercise(planId: "${planAId}", dayId: "${dayA1Id}", input: { name: "Bench Press", sets: 4, reps: "8-10", exerciseOrder: 1 }) { id } }`);
ok('addExercise Bench Press', !exA1Res.errors, exA1Res.errors);
createdIds.exercises.push(exA1Res.data?.addExercise?.id);

const exA2Res = await gql(`mutation { addExercise(planId: "${planAId}", dayId: "${dayA1Id}", input: { name: "Incline DB Press", sets: 3, reps: "10-12", exerciseOrder: 2 }) { id } }`);
ok('addExercise Incline DB Press', !exA2Res.errors, exA2Res.errors);
createdIds.exercises.push(exA2Res.data?.addExercise?.id);

// Exercises for Day A2
const exA3Res = await gql(`mutation { addExercise(planId: "${planAId}", dayId: "${dayA2Id}", input: { name: "Tricep Dips", sets: 3, reps: "12", exerciseOrder: 1 }) { id } }`);
ok('addExercise Tricep Dips', !exA3Res.errors, exA3Res.errors);
createdIds.exercises.push(exA3Res.data?.addExercise?.id);

const exA4Res = await gql(`mutation { addExercise(planId: "${planAId}", dayId: "${dayA2Id}", input: { name: "Skull Crushers", sets: 3, reps: "10", exerciseOrder: 2 }) { id } }`);
ok('addExercise Skull Crushers', !exA4Res.errors, exA4Res.errors);
createdIds.exercises.push(exA4Res.data?.addExercise?.id);

// Plan B: Back & Biceps
const planBRes = await gql(`mutation { createWorkoutPlan(input: { title: "Back & Biceps", notes: "Pull day" }) { id title } }`);
ok('createWorkoutPlan B', !planBRes.errors, planBRes.errors);
const planBId = planBRes.data?.createWorkoutPlan?.id;
createdIds.plans.push(planBId);

const dayB1Res = await gql(`mutation { addWorkoutDay(planId: "${planBId}", input: { muscleGroup: "Back" }) { id name dayOrder } }`);
ok('addWorkoutDay B1 (Back)', !dayB1Res.errors, dayB1Res.errors);
const dayB1Id = dayB1Res.data?.addWorkoutDay?.id;
createdIds.days.push(dayB1Id);

const dayB2Res = await gql(`mutation { addWorkoutDay(planId: "${planBId}", input: { muscleGroup: "Biceps" }) { id name dayOrder } }`);
ok('addWorkoutDay B2 (Biceps)', !dayB2Res.errors, dayB2Res.errors);
const dayB2Id = dayB2Res.data?.addWorkoutDay?.id;
createdIds.days.push(dayB2Id);

const exB1Res = await gql(`mutation { addExercise(planId: "${planBId}", dayId: "${dayB1Id}", input: { name: "Pull-ups", sets: 4, reps: "6-8", exerciseOrder: 1 }) { id } }`);
ok('addExercise Pull-ups', !exB1Res.errors, exB1Res.errors);
createdIds.exercises.push(exB1Res.data?.addExercise?.id);

const exB2Res = await gql(`mutation { addExercise(planId: "${planBId}", dayId: "${dayB2Id}", input: { name: "Barbell Curls", sets: 3, reps: "10", exerciseOrder: 1 }) { id } }`);
ok('addExercise Barbell Curls', !exB2Res.errors, exB2Res.errors);
createdIds.exercises.push(exB2Res.data?.addExercise?.id);

// ═══════════════════════════════════════════════════════════════════════════
// PHASE 2 — CREATE AVAILABILITY SLOTS
// ═══════════════════════════════════════════════════════════════════════════
console.log('▓'.repeat(70));
console.log('  PHASE 2 — WRITING: 5 slots (1-off OPEN, weekly, MWF, BOOKED x2)');
console.log('▓'.repeat(70));

// Slot 1: one-off OPEN
const s1 = await gql(`mutation { createAvailabilitySlot(input: {
  title: "Monday Morning PT"
  startTime: "2026-03-02T01:00:00.000Z"
  endTime:   "2026-03-02T02:00:00.000Z"
  timezone:  "Asia/Kuala_Lumpur"
  isRecurring: false
  notes: "Bring resistance bands"
}) { id status trainerId clientId isRecurring } }`);
ok('createSlot 1 — one-off OPEN', !s1.errors && s1.data?.createAvailabilitySlot?.status === 'OPEN', s1.errors);
ok('createSlot 1 — clientId null (no booking yet)', s1.data?.createAvailabilitySlot?.clientId === null);
const slotId1 = s1.data?.createAvailabilitySlot?.id;
createdIds.slots.push(slotId1);
let dbS1 = await prisma.availabilitySlot.findUnique({ where: { id: slotId1 } });
ok('Slot 1 — DB status=OPEN', dbS1?.status === 'OPEN');
ok('Slot 1 — DB isRecurring=false', dbS1?.isRecurring === false);

// Slot 2: weekly recurring OPEN
const s2 = await gql(`mutation { createAvailabilitySlot(input: {
  title: "Weekly Friday Session"
  startTime: "2026-03-06T03:30:00.000Z"
  endTime:   "2026-03-06T04:15:00.000Z"
  timezone:  "Asia/Kuala_Lumpur"
  isRecurring: true
  recurrenceRule: "FREQ=WEEKLY;BYDAY=FR"
}) { id status isRecurring recurrenceRule } }`);
ok('createSlot 2 — weekly recurring OPEN', !s2.errors, s2.errors);
ok('createSlot 2 — isRecurring=true', s2.data?.createAvailabilitySlot?.isRecurring === true);
ok('createSlot 2 — recurrenceRule saved', s2.data?.createAvailabilitySlot?.recurrenceRule === 'FREQ=WEEKLY;BYDAY=FR');
const slotId2 = s2.data?.createAvailabilitySlot?.id;
createdIds.slots.push(slotId2);
let dbS2 = await prisma.availabilitySlot.findUnique({ where: { id: slotId2 } });
ok('Slot 2 — DB recurrenceRule correct', dbS2?.recurrenceRule === 'FREQ=WEEKLY;BYDAY=FR');

// Slot 3: MWF recurring OPEN
const s3 = await gql(`mutation { createAvailabilitySlot(input: {
  title: "MWF Morning Bootcamp"
  startTime: "2026-03-02T00:00:00.000Z"
  endTime:   "2026-03-02T01:00:00.000Z"
  timezone:  "Asia/Kuala_Lumpur"
  isRecurring: true
  recurrenceRule: "FREQ=WEEKLY;BYDAY=MO,WE,FR"
}) { id status isRecurring recurrenceRule } }`);
ok('createSlot 3 — MWF recurring', !s3.errors, s3.errors);
ok('createSlot 3 — MWF rule saved', s3.data?.createAvailabilitySlot?.recurrenceRule === 'FREQ=WEEKLY;BYDAY=MO,WE,FR');
const slotId3 = s3.data?.createAvailabilitySlot?.id;
createdIds.slots.push(slotId3);

// Slot 4: one-off → manually set to BOOKED to simulate a booking
const s4 = await gql(`mutation { createAvailabilitySlot(input: {
  title: "Wednesday Evening Session"
  startTime: "2026-03-04T11:00:00.000Z"
  endTime:   "2026-03-04T12:00:00.000Z"
  timezone:  "Asia/Kuala_Lumpur"
  isRecurring: false
}) { id status } }`);
ok('createSlot 4 — one-off (will be booked)', !s4.errors, s4.errors);
const slotId4 = s4.data?.createAvailabilitySlot?.id;
createdIds.slots.push(slotId4);
// Mark as BOOKED via updateAvailabilitySlot
const book4 = await gql(`mutation { updateAvailabilitySlot(id: "${slotId4}", input: { status: BOOKED }) { id status } }`);
ok('Slot 4 — updateSlot to BOOKED', book4.data?.updateAvailabilitySlot?.status === 'BOOKED');
let dbS4 = await prisma.availabilitySlot.findUnique({ where: { id: slotId4 } });
ok('Slot 4 — DB status=BOOKED', dbS4?.status === 'BOOKED');

// Slot 5: another BOOKED one-off
const s5 = await gql(`mutation { createAvailabilitySlot(input: {
  title: "Friday Afternoon Yoga"
  startTime: "2026-03-06T09:00:00.000Z"
  endTime:   "2026-03-06T10:00:00.000Z"
  timezone:  "Asia/Kuala_Lumpur"
  isRecurring: false
}) { id status } }`);
ok('createSlot 5 — one-off (will be booked)', !s5.errors, s5.errors);
const slotId5 = s5.data?.createAvailabilitySlot?.id;
createdIds.slots.push(slotId5);
await gql(`mutation { updateAvailabilitySlot(id: "${slotId5}", input: { status: BOOKED }) { id status } }`);
let dbS5 = await prisma.availabilitySlot.findUnique({ where: { id: slotId5 } });
ok('Slot 5 — DB status=BOOKED', dbS5?.status === 'BOOKED');

// ═══════════════════════════════════════════════════════════════════════════
// PHASE 3 — PEAK STATE (show the DB before any cleanup)
// ═══════════════════════════════════════════════════════════════════════════
console.log('▓'.repeat(70));
console.log('  PHASE 3 — PEAK STATE (data is live in the DB right now)');
console.log('▓'.repeat(70));
await snapshot('PEAK — mid-test, before cleanup');

// ═══════════════════════════════════════════════════════════════════════════
// PHASE 4 — MUTATIONS (update + cancel flows)
// ═══════════════════════════════════════════════════════════════════════════
console.log('▓'.repeat(70));
console.log('  PHASE 4 — MUTATIONS (update plan title, rename day, update exercise, cancel booking)');
console.log('▓'.repeat(70));

// Update plan title
const upPlan = await gql(`mutation { updateWorkoutPlan(id: "${planAId}", input: { title: "Chest & Triceps (Advanced)" }) { id title } }`);
ok('updateWorkoutPlan — title updated', upPlan.data?.updateWorkoutPlan?.title === 'Chest & Triceps (Advanced)');
let dbPlanAUpdated = await prisma.workoutPlan.findUnique({ where: { id: planAId } });
ok('updateWorkoutPlan — DB title updated', dbPlanAUpdated?.title === 'Chest & Triceps (Advanced)');

// Rename day and verify DB
const upDay = await gql(`mutation { updateWorkoutDay(planId: "${planAId}", dayId: "${dayA1Id}", input: { name: "Chest Power Day", dayOrder: 1 }) { id name } }`);
ok('updateWorkoutDay — name updated', upDay.data?.updateWorkoutDay?.name === 'Chest Power Day');
let dbDayA1 = await prisma.workoutDay.findUnique({ where: { id: dayA1Id } });
ok('updateWorkoutDay — DB name updated', dbDayA1?.name === 'Chest Power Day');

// Update an exercise — change sets + reps
const exToUpdate = exA1Res.data?.addExercise?.id;
const upEx = await gql(`mutation { updateExercise(planId: "${planAId}", dayId: "${dayA1Id}", exerciseId: "${exToUpdate}", input: { sets: 5, reps: "5" }) { id sets reps } }`);
ok('updateExercise — sets/reps updated', upEx.data?.updateExercise?.sets === 5 && upEx.data?.updateExercise?.reps === '5');
let dbEx = await prisma.exercise.findUnique({ where: { id: exToUpdate } });
ok('updateExercise — DB sets=5', dbEx?.sets === 5);
ok('updateExercise — DB reps=5', dbEx?.reps === '5');

// Cancel the booked slot (slot 4) — restore to OPEN
const cancel4 = await gql(`mutation { cancelBooking(slotId: "${slotId4}") { id status clientId } }`);
ok('cancelBooking slot 4 — status=OPEN', cancel4.data?.cancelBooking?.status === 'OPEN');
ok('cancelBooking slot 4 — clientId=null', cancel4.data?.cancelBooking?.clientId === null);
let dbS4After = await prisma.availabilitySlot.findUnique({ where: { id: slotId4 } });
ok('cancelBooking slot 4 — DB status=OPEN', dbS4After?.status === 'OPEN');
ok('cancelBooking slot 4 — DB clientId=null', dbS4After?.clientId === null);

// Toggle slot 2 recurring OFF → verify DB
const toggleRecur = await gql(`mutation { updateAvailabilitySlot(id: "${slotId2}", input: { isRecurring: false }) { id isRecurring } }`);
ok('updateSlot — toggle recurring OFF', toggleRecur.data?.updateAvailabilitySlot?.isRecurring === false);
let dbS2After = await prisma.availabilitySlot.findUnique({ where: { id: slotId2 } });
ok('updateSlot — DB isRecurring=false', dbS2After?.isRecurring === false);

// ═══════════════════════════════════════════════════════════════════════════
// PHASE 5 — AFTER (data is permanently in the DB — no cleanup)
// ═══════════════════════════════════════════════════════════════════════════
console.log('▓'.repeat(70));
console.log('  PHASE 5 — AFTER (all records are live in the DB)');
console.log('▓'.repeat(70));
await snapshot('AFTER — data permanently written, no cleanup');

console.log('  Created IDs (for manual reference):');
for (const id of createdIds.plans.filter(Boolean))    console.log(`    plan  : ${id}`);
for (const id of createdIds.days.filter(Boolean))     console.log(`    day   : ${id}`);
for (const id of createdIds.exercises.filter(Boolean))console.log(`    ex    : ${id}`);
for (const id of createdIds.slots.filter(Boolean))    console.log(`    slot  : ${id}`);

await prisma.$disconnect();
console.log('\n' + '▓'.repeat(70));
console.log(`  TOTAL: ${passed} passed, ${failed} failed`);
console.log('▓'.repeat(70) + '\n');
if (failed > 0) process.exit(1);
