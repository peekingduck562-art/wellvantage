#!/bin/bash
export DEV_TOKEN="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJjMzg2YmFlYy02N2I5LTQ1N2EtYTc3Ni0xNjU5ZTUzZjc2NTYiLCJlbWFpbCI6ImplcnJ5dGhpbW90aHlAZ21haWwuY29tIiwibmFtZSI6IkpFUlJZIFRISU1PVEhZIEoiLCJyb2xlIjoiVFJBSU5FUiIsImlhdCI6MTc3MjI5NzA3NiwiZXhwIjoxNzcyMzgzNDc2fQ.nEPJzaOMwmDIGh7VEWi6paE0Mq_NWACUdovhX4IrCzE"
export JWT_TOKEN="$DEV_TOKEN"
cd /Users/jerrythimothyj/Documents/CODES/WellVantage/backend

echo ""
echo "══════════════════════════════ WORKOUT CRUD ══════════════════════════════"
node test/manual-crud-test.mjs 2>&1 | grep -E "(✅|❌|📊|BASELINE|PEAK|FINAL|checks|══)"

echo ""
echo "══════════════════════════ AVAILABILITY CRUD ══════════════════════════════"
node test/availability-crud-test.mjs 2>&1 | grep -E "(✅|❌|📊|BASELINE|PEAK|FINAL|checks|══)"

echo ""
echo "══════════════════════════════ BOOKING e2e ════════════════════════════════"
npm run test:e2e -- --testPathPattern="booking" 2>&1 | grep -E "(PASS|FAIL|✓|✗|Tests:|Time:)"
