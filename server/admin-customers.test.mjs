import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCustomerIndex, buildFunnel, summarizeCustomers } from './admin-customers.mjs';

const now = new Date('2026-12-17T15:00:00Z');
const day = 86400000;
const iso = (offset) => new Date(now.getTime() + offset).toISOString();
const facts = {
  users: [
    { id: 'a', email: 'a@x.com', name: 'A', emailVerified: true, createdAt: iso(-10 * day) },
    { id: 'b', email: 'b@x.com', name: 'B', emailVerified: true, createdAt: iso(-5 * day) },
    { id: 'c', email: 'c@x.com', name: 'C', emailVerified: false, createdAt: iso(-3 * day) },
    { id: 'd', email: 'd@x.com', name: 'D', emailVerified: true, createdAt: iso(-1 * 3600000) },
    { id: 'e', email: 'e@x.com', name: 'E', emailVerified: true, createdAt: iso(-20 * day) },
  ],
  subs: [
    { email_key: 'a@x.com', user_id: 'a', plan: 'reach', billing_period: 'monthly', status: 'active', trial_ends_at: null, access_until: iso(20 * day) },
    { email_key: 'b@x.com', user_id: 'b', plan: 'trial', billing_period: 'monthly', status: 'trialing', trial_ends_at: iso(2 * day), access_until: iso(2 * day) },
    { email_key: 'e@x.com', user_id: null, plan: 'trial', billing_period: 'monthly', status: 'trialing', trial_ends_at: iso(-2 * day), access_until: iso(-2 * day) },
  ],
  usage: [{ user_id: 'a', used: 300 }, { user_id: 'b', used: 8 }],
  leads: [{ user_id: 'a', leads: 40 }],
};

test('classifies paid, trial, expired trial and visitors', () => {
  const list = buildCustomerIndex(facts, now);
  const state = Object.fromEntries(list.map((item) => [item.uid, item.state]));
  assert.deepEqual(state, { a: 'paid', b: 'trial', c: 'none', d: 'none', e: 'trial_expired' });
});

test('funnel counts, lists and summary', () => {
  const funnel = buildFunnel(buildCustomerIndex(facts, now), now);
  assert.deepEqual(funnel.steps.map((step) => step.count), [5, 4, 3, 2, 1, 1]);
  assert.deepEqual(funnel.trialEnding.map((item) => item.email), ['b@x.com']);
  assert.equal(funnel.trialEnding[0].daysLeft, 2);
  assert.deepEqual(funnel.trialExpired.map((item) => item.email), ['e@x.com']);
  assert.equal(funnel.topUsers[0].email, 'a@x.com');
  assert.deepEqual(funnel.stalled.map((item) => item.email).sort(), ['c@x.com', 'e@x.com']);
  assert.equal(funnel.summary.paid, 1);
  assert.equal(funnel.summary.trialsActive, 1);
  assert.equal(funnel.summary.signupsToday, 1);
  assert.equal(funnel.summary.conversion, 33.3);
  assert.equal(summarizeCustomers([], now).conversion, 0);
});
