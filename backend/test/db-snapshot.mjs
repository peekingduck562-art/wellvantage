/**
 * Captures a full DB snapshot — row counts + all record IDs/titles per table.
 * Run before and after the test suite to prove records are created, mutated,
 * and cleaned up, and to show the net diff.
 *
 *   node test/db-snapshot.mjs [label]
 */
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import { join, dirname } from 'path';
const _require = createRequire(import.meta.url);
const __dirname = dirname(fileURLToPath(import.meta.url));
_require('dotenv').config({ path: join(__dirname, '../.env') });

import { PrismaClient } from '../prisma/generated/index.js';

const prisma = new PrismaClient();
const label = process.argv[2] ?? 'snapshot';

async function snapshot() {
  const [users, plans, days, exercises, slots] = await Promise.all([
    prisma.user.findMany({ select: { id: true, email: true, role: true, createdAt: true }, orderBy: { createdAt: 'asc' } }),
    prisma.workoutPlan.findMany({ select: { id: true, title: true, trainerId: true, createdAt: true }, orderBy: { createdAt: 'asc' } }),
    prisma.workoutDay.findMany({ select: { id: true, name: true, workoutPlanId: true }, orderBy: { dayOrder: 'asc' } }),
    prisma.exercise.findMany({ select: { id: true, name: true, sets: true, reps: true, workoutDayId: true }, orderBy: { exerciseOrder: 'asc' } }),
    prisma.availabilitySlot.findMany({ select: { id: true, title: true, status: true, trainerId: true, clientId: true, startTime: true }, orderBy: { startTime: 'asc' } }),
  ]);

  const result = {
    label,
    timestamp: new Date().toISOString(),
    counts: {
      users: users.length,
      workoutPlans: plans.length,
      workoutDays: days.length,
      exercises: exercises.length,
      availabilitySlots: slots.length,
    },
    records: { users, workoutPlans: plans, workoutDays: days, exercises, availabilitySlots: slots },
  };

  console.log('\n' + '═'.repeat(60));
  console.log(`  DB SNAPSHOT — ${label.toUpperCase()}`);
  console.log('═'.repeat(60));
  console.log(`  Timestamp : ${result.timestamp}`);
  console.log(`  users              : ${result.counts.users}`);
  console.log(`  workoutPlans       : ${result.counts.workoutPlans}`);
  console.log(`  workoutDays        : ${result.counts.workoutDays}`);
  console.log(`  exercises          : ${result.counts.exercises}`);
  console.log(`  availabilitySlots  : ${result.counts.availabilitySlots}`);
  console.log('─'.repeat(60));

  if (users.length) {
    console.log('\n  users:');
    users.forEach(u => console.log(`    ${u.id}  ${u.email}  [${u.role}]`));
  }
  if (plans.length) {
    console.log('\n  workoutPlans:');
    plans.forEach(p => console.log(`    ${p.id}  "${p.title}"  trainer:${p.trainerId}`));
  }
  if (days.length) {
    console.log('\n  workoutDays:');
    days.forEach(d => console.log(`    ${d.id}  "${d.name}"  plan:${d.workoutPlanId}`));
  }
  if (exercises.length) {
    console.log('\n  exercises:');
    exercises.forEach(e => console.log(`    ${e.id}  "${e.name}"  sets:${e.sets} reps:${e.reps}`));
  }
  if (slots.length) {
    console.log('\n  availabilitySlots:');
    slots.forEach(s => console.log(`    ${s.id}  "${s.title}"  status:${s.status}  trainer:${s.trainerId}  client:${s.clientId ?? 'null'}`));
  }

  console.log('\n' + '═'.repeat(60) + '\n');

  await prisma.$disconnect();
  return result;
}

snapshot().catch(e => { console.error(e); process.exit(1); });
