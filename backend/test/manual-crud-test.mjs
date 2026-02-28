/**
 * Workout CRUD — comprehensive live server test with DB diff proof.
 *
 * BEFORE snapshot → create plan + day + exercises → update each → AFTER snapshot.
 * Records are NOT deleted — the DB diff is the proof.
 *
 * Run: DEV_TOKEN=<jwt> node test/manual-crud-test.mjs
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

async function gql(query, variables = {}) {
  const res = await fetch(BASE, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${TOKEN}`,
    },
    body: JSON.stringify({ query, variables }),
  });
  return res.json();
}

function check(label, condition, detail = '') {
  if (condition) {
    console.log(`  ✅  ${label}`);
    passed++;
  } else {
    console.log(`  ❌  ${label}${detail ? ' — ' + detail : ''}`);
    failed++;
  }
}

async function dbCounts() {
  const [plans, days, exercises] = await Promise.all([
    prisma.workoutPlan.count(),
    prisma.workoutDay.count(),
    prisma.exercise.count(),
  ]);
  return { plans, days, exercises };
}

function printCounts(label, counts) {
  console.log(`\n  📊 DB [${label}] → Plans:${counts.plans}  Days:${counts.days}  Exercises:${counts.exercises}`);
}

// ─── Cleanup tracker ──────────────────────────────────────────────────────────
let planId, dayId, exId1, exId2;

// ─── BASELINE ─────────────────────────────────────────────────────────────────
const baseline = await dbCounts();
printCounts('BASELINE', baseline);

// ─── Tests ────────────────────────────────────────────────────────────────────

console.log('\n══ Workout Plan CRUD ════════════════════════════════════');

// 1. List plans (may be empty, just checks auth & shape)
{
  const r = await gql(`query { workoutPlans { id title notes } }`);
  check('workoutPlans — list returns array', Array.isArray(r.data?.workoutPlans));
  check('workoutPlans — no errors', !r.errors, JSON.stringify(r.errors));
}

// 2. Create plan
{
  const r = await gql(
    `mutation CreatePlan($input: CreateWorkoutPlanInput!) {
       createWorkoutPlan(input: $input) { id title notes }
     }`,
    { input: { title: 'Manual Test Plan', notes: 'Created by manual-crud-test.mjs' } },
  );
  const plan = r.data?.createWorkoutPlan;
  check('createWorkoutPlan — no errors', !r.errors, JSON.stringify(r.errors));
  check('createWorkoutPlan — returns id', !!plan?.id);
  check('createWorkoutPlan — title correct', plan?.title === 'Manual Test Plan');
  planId = plan?.id;

  const after = await dbCounts();
  printCounts('AFTER createWorkoutPlan', after);
  check('DB — plans +1 after create', after.plans === baseline.plans + 1,
    `expected ${baseline.plans + 1}, got ${after.plans}`);

  const dbPlan = await prisma.workoutPlan.findUnique({ where: { id: planId } });
  check('DB — plan persisted with correct title', dbPlan?.title === 'Manual Test Plan');
  check('DB — plan notes persisted', dbPlan?.notes === 'Created by manual-crud-test.mjs');
}

// 3. Fetch single plan
{
  const r = await gql(
    `query GetPlan($id: String!) { workoutPlan(id: $id) { id title notes } }`,
    { id: planId },
  );
  const plan = r.data?.workoutPlan;
  check('workoutPlan(id) — no errors', !r.errors, JSON.stringify(r.errors));
  check('workoutPlan(id) — returns correct plan', plan?.id === planId);
}

// 4. Update plan
{
  const r = await gql(
    `mutation UpdatePlan($id: String!, $input: UpdateWorkoutPlanInput!) {
       updateWorkoutPlan(id: $id, input: $input) { id title }
     }`,
    { id: planId, input: { title: 'Manual Test Plan (Updated)' } },
  );
  const plan = r.data?.updateWorkoutPlan;
  check('updateWorkoutPlan — no errors', !r.errors, JSON.stringify(r.errors));
  check('updateWorkoutPlan — title updated in response', plan?.title === 'Manual Test Plan (Updated)');

  const dbPlan = await prisma.workoutPlan.findUnique({ where: { id: planId } });
  check('DB — updated title persisted', dbPlan?.title === 'Manual Test Plan (Updated)');
}

console.log('\n══ Workout Day CRUD ═════════════════════════════════════');

// 5. List days (empty for new plan)
{
  const r = await gql(
    `query Days($planId: String!) { workoutDays(planId: $planId) { id name dayOrder muscleGroup } }`,
    { planId },
  );
  check('workoutDays — no errors', !r.errors, JSON.stringify(r.errors));
  check('workoutDays — returns array', Array.isArray(r.data?.workoutDays));
  check('workoutDays — new plan has 0 days', r.data?.workoutDays?.length === 0);
}

// 6. Add a day
{
  const r = await gql(
    `mutation AddDay($planId: String!, $input: CreateWorkoutDayInput!) {
       addWorkoutDay(planId: $planId, input: $input) { id name dayOrder muscleGroup }
     }`,
    { planId, input: { muscleGroup: 'Chest' } },
  );
  const day = r.data?.addWorkoutDay;
  check('addWorkoutDay — no errors', !r.errors, JSON.stringify(r.errors));
  check('addWorkoutDay — returns id', !!day?.id);
  check('addWorkoutDay — auto-names Day 1', day?.name === 'Day 1');
  check('addWorkoutDay — muscleGroup correct', day?.muscleGroup === 'Chest');
  dayId = day?.id;

  const after = await dbCounts();
  printCounts('AFTER addWorkoutDay', after);
  check('DB — days +1 after addWorkoutDay', after.days === baseline.days + 1,
    `expected ${baseline.days + 1}, got ${after.days}`);

  const dbDay = await prisma.workoutDay.findUnique({ where: { id: dayId } });
  check('DB — day persisted with muscleGroup=Chest', dbDay?.muscleGroup === 'Chest');
  check('DB — day belongs to created plan', dbDay?.workoutPlanId === planId);
}

// 7. Update day
{
  const r = await gql(
    `mutation UpdateDay($planId: String!, $dayId: String!, $input: UpdateWorkoutDayInput!) {
       updateWorkoutDay(planId: $planId, dayId: $dayId, input: $input) { id muscleGroup }
     }`,
    { planId, dayId, input: { muscleGroup: 'Chest & Triceps' } },
  );
  const day = r.data?.updateWorkoutDay;
  check('updateWorkoutDay — no errors', !r.errors, JSON.stringify(r.errors));
  check('updateWorkoutDay — muscleGroup updated in response', day?.muscleGroup === 'Chest & Triceps');

  const dbDay = await prisma.workoutDay.findUnique({ where: { id: dayId } });
  check('DB — muscleGroup update persisted', dbDay?.muscleGroup === 'Chest & Triceps');
}

console.log('\n══ Exercise CRUD ════════════════════════════════════════');

// 8. Add exercise 1
{
  const r = await gql(
    `mutation AddEx($planId: String!, $dayId: String!, $input: CreateExerciseInput!) {
       addExercise(planId: $planId, dayId: $dayId, input: $input) { id name sets reps exerciseOrder }
     }`,
    { planId, dayId, input: { name: 'Bench Press', sets: 4, reps: '8' } },
  );
  const ex = r.data?.addExercise;
  check('addExercise (Bench Press) — no errors', !r.errors, JSON.stringify(r.errors));
  check('addExercise — returns id', !!ex?.id);
  check('addExercise — name correct', ex?.name === 'Bench Press');
  check('addExercise — sets/reps correct', ex?.sets === 4 && ex?.reps === '8');
  check('addExercise — exerciseOrder = 1', ex?.exerciseOrder === 1);
  exId1 = ex?.id;

  const after = await dbCounts();
  printCounts('AFTER addExercise #1', after);
  check('DB — exercises +1', after.exercises === baseline.exercises + 1,
    `expected ${baseline.exercises + 1}, got ${after.exercises}`);
}

// 9. Add exercise 2
{
  const r = await gql(
    `mutation AddEx($planId: String!, $dayId: String!, $input: CreateExerciseInput!) {
       addExercise(planId: $planId, dayId: $dayId, input: $input) { id name sets reps exerciseOrder }
     }`,
    { planId, dayId, input: { name: 'Incline Dumbbell Press', sets: 3, reps: '12' } },
  );
  const ex = r.data?.addExercise;
  check('addExercise (Incline Press) — no errors', !r.errors, JSON.stringify(r.errors));
  check('addExercise — exerciseOrder increments to 2', ex?.exerciseOrder === 2);
  exId2 = ex?.id;

  const after = await dbCounts();
  printCounts('AFTER addExercise #2', after);
  check('DB — exercises +2 from baseline', after.exercises === baseline.exercises + 2,
    `expected ${baseline.exercises + 2}, got ${after.exercises}`);

  const [dbEx1, dbEx2] = await Promise.all([
    prisma.exercise.findUnique({ where: { id: exId1 } }),
    prisma.exercise.findUnique({ where: { id: ex?.id } }),
  ]);
  check('DB — Bench Press persisted', dbEx1?.name === 'Bench Press');
  check('DB — Incline Press persisted', dbEx2?.name === 'Incline Dumbbell Press');
  check('DB — both belong to correct day', dbEx1?.workoutDayId === dayId && dbEx2?.workoutDayId === dayId);
}

// 10. Update exercise
{
  const r = await gql(
    `mutation UpdateEx($planId: String!, $dayId: String!, $exerciseId: String!, $input: UpdateExerciseInput!) {
       updateExercise(planId: $planId, dayId: $dayId, exerciseId: $exerciseId, input: $input) { id name sets reps }
     }`,
    { planId, dayId, exerciseId: exId1, input: { sets: 5, reps: '5' } },
  );
  const ex = r.data?.updateExercise;
  check('updateExercise — no errors', !r.errors, JSON.stringify(r.errors));
  check('updateExercise — sets updated in response', ex?.sets === 5);
  check('updateExercise — reps updated in response', ex?.reps === '5');

  const dbEx = await prisma.exercise.findUnique({ where: { id: exId1 } });
  check('DB — sets update persisted (4→5)', dbEx?.sets === 5);
  check('DB — reps update persisted (8→5)', dbEx?.reps === '5');
}

// 11. List days with exercises nested
{
  const r = await gql(
    `query Days($planId: String!) {
       workoutDays(planId: $planId) {
         id name muscleGroup
         exercises { id name sets reps exerciseOrder }
       }
     }`,
    { planId },
  );
  const day = r.data?.workoutDays?.[0];
  check('workoutDays — exercises nested in day', day?.exercises?.length === 2);
  check('workoutDays — exercise order preserved (1 before 2)', day?.exercises?.[0]?.exerciseOrder === 1);
  check('workoutDays — Bench Press is exercise 1', day?.exercises?.[0]?.name === 'Bench Press');
}

// ─── PEAK STATE snapshot ──────────────────────────────────────────────────────
const peak = await dbCounts();
printCounts('AFTER all creates', peak);
check('AFTER — plans +1 from baseline', peak.plans === baseline.plans + 1,
  `expected ${baseline.plans + 1}, got ${peak.plans}`);
check('AFTER — days +1 from baseline', peak.days === baseline.days + 1,
  `expected ${baseline.days + 1}, got ${peak.days}`);
check('AFTER — exercises +2 from baseline', peak.exercises === baseline.exercises + 2,
  `expected ${baseline.exercises + 2}, got ${peak.exercises}`);

// ─── AFTER snapshot (records kept) ───────────────────────────────────────────
const after = await dbCounts();
printCounts('AFTER (records kept in DB)', after);
check('AFTER — plans increased by 1', after.plans === baseline.plans + 1,
  `expected ${baseline.plans + 1}, got ${after.plans}`);
check('AFTER — days increased by 1', after.days === baseline.days + 1,
  `expected ${baseline.days + 1}, got ${after.days}`);
check('AFTER — exercises increased by 2', after.exercises === baseline.exercises + 2,
  `expected ${baseline.exercises + 2}, got ${after.exercises}`);

await prisma.$disconnect();

// ─── Summary ──────────────────────────────────────────────────────────────────
console.log(`\n${'═'.repeat(56)}`);
console.log(`  BEFORE  → Plans:${baseline.plans}  Days:${baseline.days}  Exercises:${baseline.exercises}`);
console.log(`  AFTER   → Plans:${after.plans}  Days:${after.days}  Exercises:${after.exercises}`);
console.log(`  DIFF    → Plans:+${after.plans - baseline.plans}  Days:+${after.days - baseline.days}  Exercises:+${after.exercises - baseline.exercises}`);
console.log(`${'═'.repeat(56)}`);
console.log(`  ${passed + failed} checks — ${passed} passed, ${failed} failed`);
console.log(`${'═'.repeat(56)}\n`);
process.exit(failed > 0 ? 1 : 0);
