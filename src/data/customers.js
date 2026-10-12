'use strict';

/**
 * In-memory store with FICTIONAL customers only.
 * No real people, emails or phone numbers. Domains use example.com (RFC 2606).
 */
const customers = [
  { id: 1, name: 'Aurora Bakery', email: 'hello@aurora-bakery.example.com', plan: 'starter', active: true },
  { id: 2, name: 'Blue Harbor Books', email: 'team@blueharbor-books.example.com', plan: 'growth', active: true },
  { id: 3, name: 'Cedar & Pine Hardware', email: 'ops@cedarpine.example.com', plan: 'starter', active: false },
  { id: 4, name: 'Delta Print Studio', email: 'info@deltaprint.example.com', plan: 'business', active: true }
];

let nextId = customers.length + 1;

function list() {
  return customers.map((c) => ({ ...c }));
}

function findById(id) {
  const found = customers.find((c) => c.id === id);
  return found ? { ...found } : null;
}

function create({ name, email, plan }) {
  const record = { id: nextId++, name, email, plan, active: true };
  customers.push(record);
  return { ...record };
}

function reset() {
  customers.length = 4;
  nextId = 5;
}

module.exports = { list, findById, create, reset };
