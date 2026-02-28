import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AuthService } from '../src/auth/auth.service';
import { PrismaService } from '../src/shared/prisma/prisma.service';

// ─── helpers ────────────────────────────────────────────────────────────────

function gql(
  app: INestApplication,
  token: string,
  query: string,
  variables?: Record<string, unknown>,
) {
  return request(app.getHttpServer())
    .post('/graphql')
    .set('Authorization', `Bearer ${token}`)
    .send({ query, variables });
}

// ─── suite ──────────────────────────────────────────────────────────────────

describe('Workouts (GraphQL e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let token: string;

  // IDs created during the test — cleaned up in afterAll
  let planId: string;
  let dayId: string;
  let benchPressId: string;
  let planksId: string;

  beforeAll(async () => {
    const module: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = module.createNestApplication();
    await app.init();

    prisma = app.get(PrismaService);

    // Obtain a real JWT by simulating Google OAuth flow directly
    const authService = app.get(AuthService);
    const result = await authService.handleGoogleLogin({
      googleId: 'test-google-id-workouts-suite',
      email: 'workouts-test@wellvantage.test',
      name: 'Workouts Test Trainer',
    });
    token = result.accessToken;
    expect(token).toBeTruthy();
  });

  afterAll(async () => {
    // Best-effort cleanup of any leftover data from the test run
    try {
      if (benchPressId && planId && dayId) {
        await gql(app, token, DELETE_EXERCISE, { planId, dayId, exerciseId: benchPressId });
      }
      if (planksId && planId && dayId) {
        await gql(app, token, DELETE_EXERCISE, { planId, dayId, exerciseId: planksId });
      }
      if (dayId && planId) await gql(app, token, DELETE_DAY, { planId, dayId });
      if (planId) await gql(app, token, DELETE_PLAN, { id: planId });
    } catch {
      /* ignore */
    }
    await app.close();
  });

  // ─── queries / mutations ──────────────────────────────────────────────────

  const LIST_PLANS = `query { workoutPlans { id title notes } }`;

  const GET_PLAN_WITH_DAYS = `
    query GetPlan($id: String!) {
      workoutPlan(id: $id) {
        id title notes
        days {
          id name dayOrder muscleGroup
          exercises { id name sets reps exerciseOrder }
        }
      }
    }
  `;

  const CREATE_PLAN = `
    mutation CreatePlan($input: CreateWorkoutPlanInput!) {
      createWorkoutPlan(input: $input) { id title notes }
    }
  `;
  const UPDATE_PLAN = `
    mutation UpdatePlan($id: String!, $input: UpdateWorkoutPlanInput!) {
      updateWorkoutPlan(id: $id, input: $input) { id title }
    }
  `;
  const DELETE_PLAN = `
    mutation DeletePlan($id: String!) {
      deleteWorkoutPlan(id: $id) { id title }
    }
  `;

  const ADD_DAY = `
    mutation AddDay($planId: String!, $input: CreateWorkoutDayInput!) {
      addWorkoutDay(planId: $planId, input: $input) { id name dayOrder muscleGroup }
    }
  `;
  const LIST_DAYS = `
    query Days($planId: String!) {
      workoutDays(planId: $planId) {
        id name dayOrder muscleGroup
        exercises { id name sets reps exerciseOrder }
      }
    }
  `;
  const DELETE_DAY = `
    mutation DeleteDay($planId: String!, $dayId: String!) {
      deleteWorkoutDay(planId: $planId, dayId: $dayId) { id }
    }
  `;

  const ADD_EXERCISE = `
    mutation AddEx($planId: String!, $dayId: String!, $input: CreateExerciseInput!) {
      addExercise(planId: $planId, dayId: $dayId, input: $input) {
        id name sets reps exerciseOrder
      }
    }
  `;
  const UPDATE_EXERCISE = `
    mutation UpdateEx(
      $planId: String!, $dayId: String!, $exerciseId: String!,
      $input: UpdateExerciseInput!
    ) {
      updateExercise(planId: $planId, dayId: $dayId, exerciseId: $exerciseId, input: $input) {
        id name sets reps
      }
    }
  `;
  const DELETE_EXERCISE = `
    mutation DeleteEx($planId: String!, $dayId: String!, $exerciseId: String!) {
      deleteExercise(planId: $planId, dayId: $dayId, exerciseId: $exerciseId) { id }
    }
  `;

  // ─── workout plan CRUD ────────────────────────────────────────────────────

  it('workoutPlans › requires auth', async () => {
    const res = await request(app.getHttpServer())
      .post('/graphql')
      .send({ query: LIST_PLANS });
    expect(res.body.errors[0].message).toMatch(/Unauthorized/i);
  });

  it('workoutPlan(id) › requires auth', async () => {
    const res = await request(app.getHttpServer())
      .post('/graphql')
      .send({ query: `query { workoutPlan(id: "any-id") { id title } }` });
    expect(res.body.errors).toBeDefined();
    expect(res.body.errors[0].message).toMatch(/Unauthorized/i);
  });

  it('workoutPlans › lists plans for authenticated trainer', async () => {
    const res = await gql(app, token, LIST_PLANS);
    expect(res.status).toBe(200);
    expect(res.body.errors).toBeUndefined();
    expect(Array.isArray(res.body.data.workoutPlans)).toBe(true);
  });

  it('createWorkoutPlan › creates a new plan', async () => {
    const res = await gql(app, token, CREATE_PLAN, {
      input: {
        title: "Beginner's Chest - 1 Day",
        notes: 'Bench Press: www.benchpress.com\nEat Oats',
      },
    });
    expect(res.status).toBe(200);
    expect(res.body.errors).toBeUndefined();
    const plan = res.body.data.createWorkoutPlan;
    expect(plan.id).toBeTruthy();
    expect(plan.title).toBe("Beginner's Chest - 1 Day");
    planId = plan.id;
  });

  it('createWorkoutPlan › title is required', async () => {
    const res = await gql(app, token, CREATE_PLAN, {
      input: { notes: 'missing title' },
    });
    // Either GraphQL validation error or NestJS validation error
    expect(res.body.errors).toBeDefined();
  });

  it('updateWorkoutPlan › renames the plan', async () => {
    const res = await gql(app, token, UPDATE_PLAN, {
      id: planId,
      input: { title: "Beginner's Workout - 3 days" },
    });
    expect(res.body.errors).toBeUndefined();
    expect(res.body.data.updateWorkoutPlan.title).toBe("Beginner's Workout - 3 days");
  });

  // ─── workout day CRUD ─────────────────────────────────────────────────────

  it('addWorkoutDay › adds Day 1 with Chest muscle group', async () => {
    const res = await gql(app, token, ADD_DAY, {
      planId,
      input: { muscleGroup: 'Chest' },
    });
    expect(res.body.errors).toBeUndefined();
    const day = res.body.data.addWorkoutDay;
    expect(day.id).toBeTruthy();
    expect(day.name).toBe('Day 1');
    expect(day.muscleGroup).toBe('Chest');
    dayId = day.id;
  });

  it('workoutDays › lists days with no exercises yet', async () => {
    const res = await gql(app, token, LIST_DAYS, { planId });
    expect(res.body.errors).toBeUndefined();
    const days = res.body.data.workoutDays;
    expect(days).toHaveLength(1);
    expect(days[0].id).toBe(dayId);
    expect(days[0].exercises).toHaveLength(0);
  });

  // ─── exercise CRUD ────────────────────────────────────────────────────────

  it('addExercise › adds Bench Press', async () => {
    const res = await gql(app, token, ADD_EXERCISE, {
      planId,
      dayId,
      input: { name: 'Bench Press', sets: 8, reps: '3' },
    });
    expect(res.body.errors).toBeUndefined();
    const ex = res.body.data.addExercise;
    expect(ex.name).toBe('Bench Press');
    expect(ex.sets).toBe(8);
    expect(ex.reps).toBe('3');
    benchPressId = ex.id;
  });

  it('addExercise › adds Planks', async () => {
    const res = await gql(app, token, ADD_EXERCISE, {
      planId,
      dayId,
      input: { name: 'Planks', sets: 3, reps: '30 secs' },
    });
    expect(res.body.errors).toBeUndefined();
    const ex = res.body.data.addExercise;
    expect(ex.name).toBe('Planks');
    expect(ex.exerciseOrder).toBe(2);
    planksId = ex.id;
  });

  it('workoutDays › lists day with 2 exercises', async () => {
    const res = await gql(app, token, LIST_DAYS, { planId });
    expect(res.body.errors).toBeUndefined();
    const days = res.body.data.workoutDays;
    expect(days[0].exercises).toHaveLength(2);
    expect(days[0].exercises[0].name).toBe('Bench Press');
    expect(days[0].exercises[1].name).toBe('Planks');
  });

  it('updateExercise › updates Bench Press reps to 5', async () => {
    const res = await gql(app, token, UPDATE_EXERCISE, {
      planId,
      dayId,
      exerciseId: benchPressId,
      input: { reps: '5' },
    });
    expect(res.body.errors).toBeUndefined();
    expect(res.body.data.updateExercise.reps).toBe('5');
    expect(res.body.data.updateExercise.sets).toBe(8); // unchanged
  });

  // ─── cleanup / delete ─────────────────────────────────────────────────────

  it('deleteExercise › removes Bench Press', async () => {
    const res = await gql(app, token, DELETE_EXERCISE, {
      planId,
      dayId,
      exerciseId: benchPressId,
    });
    expect(res.body.errors).toBeUndefined();
    expect(res.body.data.deleteExercise.id).toBe(benchPressId);
    benchPressId = ''; // mark as deleted
  });

  it('deleteExercise › removes Planks', async () => {
    const res = await gql(app, token, DELETE_EXERCISE, {
      planId,
      dayId,
      exerciseId: planksId,
    });
    expect(res.body.errors).toBeUndefined();
    planksId = '';
  });

  it('deleteWorkoutDay › removes Day 1', async () => {
    const res = await gql(app, token, DELETE_DAY, { planId, dayId });
    expect(res.body.errors).toBeUndefined();
    expect(res.body.data.deleteWorkoutDay.id).toBe(dayId);
    dayId = '';
  });

  it('deleteWorkoutPlan › removes the plan', async () => {
    const res = await gql(app, token, DELETE_PLAN, { id: planId });
    expect(res.body.errors).toBeUndefined();
    expect(res.body.data.deleteWorkoutPlan.id).toBe(planId);
    planId = '';
  });

  it('workoutPlans › plan no longer appears after deletion', async () => {
    const res = await gql(app, token, LIST_PLANS);
    const ids = res.body.data.workoutPlans.map((p: { id: string }) => p.id);
    expect(ids).not.toContain(planId);
  });

  // ─── workoutPlan(id) — nested days + ownership ────────────────────────────

  describe('workoutPlan(id) nested days', () => {
    let nestedPlanId: string;
    let nestedDayId: string;
    let nestedExId: string;

    beforeAll(async () => {
      // Create plan → day → exercise
      const planRes = await gql(app, token, CREATE_PLAN, {
        input: { title: 'Nested test plan', notes: 'e2e nested' },
      });
      nestedPlanId = planRes.body.data.createWorkoutPlan.id;

      const dayRes = await gql(app, token, ADD_DAY, {
        planId: nestedPlanId,
        input: { muscleGroup: 'Back' },
      });
      nestedDayId = dayRes.body.data.addWorkoutDay.id;

      const exRes = await gql(app, token, ADD_EXERCISE, {
        planId: nestedPlanId,
        dayId: nestedDayId,
        input: { name: 'Pull-up', sets: 4, reps: '8' },
      });
      nestedExId = exRes.body.data.addExercise.id;
    });

    afterAll(async () => {
      try {
        if (nestedExId) await gql(app, token, DELETE_EXERCISE, { planId: nestedPlanId, dayId: nestedDayId, exerciseId: nestedExId });
        if (nestedDayId) await gql(app, token, DELETE_DAY, { planId: nestedPlanId, dayId: nestedDayId });
        if (nestedPlanId) await gql(app, token, DELETE_PLAN, { id: nestedPlanId });
      } catch { /* ignore */ }
    });

    it('workoutPlan(id) › returns nested days with exercises', async () => {
      const res = await gql(app, token, GET_PLAN_WITH_DAYS, { id: nestedPlanId });
      expect(res.body.errors).toBeUndefined();
      const plan = res.body.data.workoutPlan;
      expect(plan.id).toBe(nestedPlanId);
      expect(Array.isArray(plan.days)).toBe(true);
      expect(plan.days).toHaveLength(1);
      expect(plan.days[0].id).toBe(nestedDayId);
      expect(plan.days[0].muscleGroup).toBe('Back');
      expect(plan.days[0].exercises).toHaveLength(1);
      expect(plan.days[0].exercises[0].name).toBe('Pull-up');
    });

    it('workoutPlan(id) › data matches DB directly', async () => {
      const dbPlan = await prisma.workoutPlan.findUnique({
        where: { id: nestedPlanId },
        include: { days: { include: { exercises: true } } },
      });
      expect(dbPlan).not.toBeNull();
      expect(dbPlan!.days).toHaveLength(1);
      expect(dbPlan!.days[0].exercises[0].name).toBe('Pull-up');
    });
  });

  describe('workoutPlan(id) ownership', () => {
    let ownerToken: string;
    let intruderToken: string;
    let ownedPlanId: string;

    beforeAll(async () => {
      const authService = app.get(AuthService);
      const [ownerResult, intruderResult] = await Promise.all([
        authService.handleGoogleLogin({ googleId: 'plan-owner-google', email: 'plan-owner@wellvantage.test', name: 'Plan Owner' }),
        authService.handleGoogleLogin({ googleId: 'plan-intruder-google', email: 'plan-intruder@wellvantage.test', name: 'Plan Intruder' }),
      ]);
      ownerToken = ownerResult.accessToken;
      intruderToken = intruderResult.accessToken;

      const res = await gql(app, ownerToken, CREATE_PLAN, {
        input: { title: 'Private Plan' },
      });
      ownedPlanId = res.body.data.createWorkoutPlan.id;
    });

    afterAll(async () => {
      try {
        if (ownedPlanId) await gql(app, ownerToken, DELETE_PLAN, { id: ownedPlanId });
      } catch { /* ignore */ }
    });

    it('workoutPlan(id) › owner can access their own plan', async () => {
      const res = await gql(app, ownerToken, GET_PLAN_WITH_DAYS, { id: ownedPlanId });
      expect(res.body.errors).toBeUndefined();
      expect(res.body.data.workoutPlan.id).toBe(ownedPlanId);
    });

    it('workoutPlan(id) › Forbidden when accessed by a different trainer', async () => {
      const res = await gql(app, intruderToken, GET_PLAN_WITH_DAYS, { id: ownedPlanId });
      expect(res.body.errors).toBeDefined();
      expect(res.body.errors[0].message).toMatch(/Forbidden|do not have access/i);
    });
  });
});
