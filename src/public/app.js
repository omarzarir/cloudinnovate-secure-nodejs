'use strict';

// Rendering uses textContent only (never innerHTML) so API data cannot inject markup.
function cell(text) {
  const td = document.createElement('td');
  td.textContent = String(text);
  return td;
}

function statusCell(active) {
  const td = document.createElement('td');
  const span = document.createElement('span');
  span.className = 'pill ' + (active ? 'active' : 'inactive');
  span.textContent = active ? 'Active' : 'Inactive';
  td.appendChild(span);
  return td;
}

async function loadDashboard() {
  const tbody = document.getElementById('customer-rows');
  try {
    const [customersRes, healthRes] = await Promise.all([fetch('/api/customers'), fetch('/health')]);
    const customers = (await customersRes.json()).data;
    const health = await healthRes.json();

    document.getElementById('stat-total').textContent = String(customers.length);
    document.getElementById('stat-active').textContent = String(customers.filter((c) => c.active).length);
    document.getElementById('stat-health').textContent = health.status === 'ok' ? 'Healthy' : 'Degraded';

    customers.forEach((c) => {
      const tr = document.createElement('tr');
      tr.appendChild(cell(c.id));
      tr.appendChild(cell(c.name));
      tr.appendChild(cell(c.email));
      tr.appendChild(cell(c.plan));
      tr.appendChild(statusCell(c.active));
      tbody.appendChild(tr);
    });
  } catch (err) {
    document.getElementById('stat-health').textContent = 'Unavailable';
  }
}

loadDashboard();
