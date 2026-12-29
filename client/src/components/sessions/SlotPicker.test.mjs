import test from 'node:test';
import assert from 'node:assert/strict';
import { getSlotStatus } from './slotStatus.js';

test('future booked slot with isBooked: true resolves to booked', () => {
  assert.equal(
    getSlotStatus({ available: false, isPast: false, isBooked: true }),
    'booked'
  );
});

test('past slot with isPast: true resolves to past', () => {
  assert.equal(
    getSlotStatus({ available: false, isPast: true, isBooked: false }),
    'past'
  );
});

test('available future slot resolves to available', () => {
  assert.equal(
    getSlotStatus({ available: true, isPast: false, isBooked: false }),
    'available'
  );
});

test('unavailable slot without flags resolves to unavailable', () => {
  assert.equal(
    getSlotStatus({ available: false, isPast: false, isBooked: false }),
    'unavailable'
  );
});

test('explicit status takes priority over flags', () => {
  assert.equal(
    getSlotStatus({ status: 'outside_availability', available: false, isBooked: true }),
    'outside_availability'
  );
  assert.equal(
    getSlotStatus({ status: 'booked', available: false }),
    'booked'
  );
});
