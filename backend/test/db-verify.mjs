/**
 * Proves data actually lands in PostgreSQL:
 * 1. Create plan + day + exercise via live GraphQL API
 * 2. Read them back directly from DB via Prisma (bypassing the API)
 * 3. Delete via API, confirm DB row is gone
 */

import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import { join, dirname } from 'path';
const _require = createRequire(import.meta.url);
const __dirname = dirname(fileURLToPath(import.meta.url));
_require('dotenv').config({ path: join(__dirname, '../.env') });

import { PrismaClient } from '../node_modules/.prisma/client/index.js';

const TOKEN = process.env.DEV_TOKEN;
if (!TOKEN) throw new Error('DEV_TOKEN not set in .env');

const prisma = new PrismaClient();

async function gql(query, variables = {}) {
  const res = await fetch('http://localhost:8000/graphql', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${TOKEN}` },
    body: JSON.stringify({ query, variables }),
  });
  return res.json();
}

let ok = 0;
let fail = 0;
function check(label, condition, detail = '') {
  if (condition) { console.log(`  ✅  ${label}`); ok++; }
  else { console.log(`  ❌  ${label}${detail ? ' — ' + detail : ''}`); fail++; }
}

console.log('\n══ Step 1: Write data via API ═══════════════════════════');

// Create plan
const p = await gql(
  `mutation { createWorkoutPlan(input: { title: "DB Verify Plan", notes: "live check" }) { id title notes } }`,
);
const plan = p.data?.createWorkoutPlan;
check('createWorkoutPlan via API', !!plan?.id, JSON.stringify(p.errors));
console.log(`     → planId: ${plan?.id}`);

// Add day
const d = await gql(
  `mutation { addWorkoutDay(planId: "${plan.id}", input: { muscleGroup: "Back" }) { id name muscleGroup } }`,
);
const day = d.data?.addWorkoutDay;
check('addWorkoutDay via API', !!day?.id, JSON.stringify(d.errors));
console.log(`     → dayId: ${day?.id}`);

// Add exercise
const e = await gql(
  `mutation { addExercise(planId: "${plan.id}", dayId: "${day.id}", input: { name: "Pull-up", sets: 4, reps: "8-10" }) { id name sets reps } }`,
);
const ex = e.data?.addExercise;
check('addExercise via API', !!ex?.id, JSON.stringify(e.errors));
console.log(`     → exerciseId: ${ex?.id}`);

console.log('\n══ Step 2: Verify directly in PostgreSQL (Prisma) ══════');

const dbPlan = await prisma.workoutPlan.findUnique({ where: { id: plan.id } });
check('WorkoutPlan row exists in DB', dbPlan !== null);
check('Title matches',               dbPlan?.title === 'DB Verify Plan');
check('Linked to correct trainer',   dbPlan?.trainerId === 'c386baec-67b9-457a-a776-1659e53f7656');
console.log(`     → DB row: { id: "${dbPlan?.id}", title: "${dbPlan?.title}", trainerId: "${dbPlan?.trainerId}" }`);

const dbDay = await prisma.workoutDay.findUnique({ where: { id: day.id } });
check('WorkoutDay row exists in DB', dbDay !== null);
check('Day linked to correct plan',  dbDay?.workoutPlanId === plan.id);
console.log(`     → DB row: { id: "${dbDay?.id}", name: "${dbDay?.name}", muscleGroup: "${dbDay?.muscleGroup}" }`);

const dbEx = await prisma.exercise.findUnique({ where: { id: ex.id } });
check('Exercise row exists in DB',   dbEx !== null);
check('Exercise name correct',       dbEx?.name === 'Pull-up');
check('Exercise reps correct',       dbEx?.reps === '8-10');
console.log(`     → DB row: { id: "${dbEx?.id}", name: "${dbEx?.name}", sets: ${dbEx?.sets}, reps: "${dbEx?.reps}" }`);

console.log('\n══ Step 3: Delete via API and confirm DB removal ════════');

await gql(`mutation { deleteExercise(planId: "${plan.id}", dayId: "${day.id}", exerciseId: "${ex.id}") { id } }`);
await gql(`mutation { deleteWorkoutDay(planId: "${plan.id}", dayId: "${day.id}") { id } }`);
await gql(`mutation { deleteWorkoutPlan(id: "${plan.id}") { id } }`);

const afterPlan = await prisma.workoutPlan.findUnique({ where: { id: plan.id } });
const afterDay  = await prisma.workoutDay.findUnique({ where: { id: day.id } });
const afterEx   = await prisma.exercise.findUnique({ where: { id: ex.id } });

check('WorkoutPlan removed from DB', afterPlan === null);
check('WorkoutDay removed from DB',  afterDay  === null);
check('Exercise removed from DB',    afterEx   === null);

await prisma.$disconnect();

console.log(`\n${'═'.repeat(56)}`);
console.log(`  ${ok + fail} checks — ${ok} passed, ${fail} failed`);
console.log(`${'═'.repeat(56)}\n`);
process.exit(fail > 0 ? 1 : 0);
