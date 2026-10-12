'use strict';

const express = require('express');
const store = require('../data/customers');
const { validateIdParam, validateCustomerBody } = require('../middleware/validate');

const router = express.Router();

router.get('/customers', (req, res) => {
  res.status(200).json({ data: store.list() });
});

router.get('/customers/:id', validateIdParam, (req, res) => {
  const customer = store.findById(req.customerId);
  if (!customer) {
    return res.status(404).json({ error: 'Customer not found' });
  }
  return res.status(200).json({ data: customer });
});

router.post('/customers', validateCustomerBody, (req, res) => {
  const created = store.create(req.validatedCustomer);
  res.status(201).json({ data: created });
});

module.exports = router;
