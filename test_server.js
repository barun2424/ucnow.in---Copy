const http = require('http');

const BASE_URL = 'http://localhost:3000';
const ADMIN_PASSCODE = 'AshokPolitical#2026';

function request(method, path, headers = {}, body = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, BASE_URL);
    const options = {
      method: method,
      hostname: url.hostname,
      port: url.port || 3000,
      path: url.pathname + url.search,
      headers: {
        'Content-Type': 'application/json',
        ...headers
      }
    };

    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => {
        data += chunk;
      });
      res.on('end', () => {
        resolve({
          statusCode: res.statusCode,
          headers: res.headers,
          body: data
        });
      });
    });

    req.on('error', (err) => {
      reject(err);
    });

    if (body) {
      req.write(JSON.stringify(body));
    }
    req.end();
  });
}

async function runTests() {
  console.log('🚀 Starting integration tests against local server...');
  let failed = false;

  const assert = (condition, message) => {
    if (condition) {
      console.log(`✅ ${message}`);
    } else {
      console.error(`❌ FAILED: ${message}`);
      failed = true;
    }
  };

  try {
    // Test 1: Static page serving (Homepage and Appointment form)
    const res1 = await request('GET', '/index.html');
    assert(res1.statusCode === 200, 'GET /index.html returns 200 OK');
    assert(res1.body.includes('Office of Ashok Singhal'), 'Homepage body contains title');

    const res1_appt = await request('GET', '/appointment.html');
    assert(res1_appt.statusCode === 200, 'GET /appointment.html returns 200 OK');
    assert(res1_appt.body.includes('Public Appointments Portal'), 'Appointment page body contains title');

    // Test 2: Submit appointment validation failure
    const res2 = await request('POST', '/api/submit', {}, {});
    assert(res2.statusCode === 400, 'POST /api/submit with empty body returns 400 Bad Request');
    const body2 = JSON.parse(res2.body);
    assert(body2.success === false && Array.isArray(body2.errors), 'Response contains errors list');

    // Test 3: Valid appointment submission
    const testAppointment = {
      name: 'Integration Test User',
      phone: '9876543210',
      address: 'Test House, Dispur',
      district: 'Kamrup Metropolitan',
      subject: 'Discussion regarding integration test runs',
      department: 'Political',
      accompanying: '1',
      date: '2026-07-01',
      place: 'M16, Minister Colony, Dispur, Guwahati, Assam 781006'
    };
    const res3 = await request('POST', '/api/submit', {}, testAppointment);
    assert(res3.statusCode === 200, 'POST /api/submit with valid data returns 200 OK');
    const body3 = JSON.parse(res3.body);
    assert(body3.success === true && body3.id.startsWith('AS-2026-'), `Appointment created with ID: ${body3.id}`);
    const createdId = body3.id;

    // Test 4: Get appointments without passcode (Unauthorized)
    const res4 = await request('GET', '/api/appointments');
    assert(res4.statusCode === 401, 'GET /api/appointments without passcode returns 401 Unauthorized');

    // Test 5: Get appointments with invalid passcode
    const res5 = await request('GET', '/api/appointments', { 'X-Admin-Passcode': 'WrongPass' });
    assert(res5.statusCode === 401, 'GET /api/appointments with wrong passcode returns 401 Unauthorized');

    // Test 6: Get appointments with correct passcode
    const res6 = await request('GET', '/api/appointments', { 'X-Admin-Passcode': ADMIN_PASSCODE });
    assert(res6.statusCode === 200, 'GET /api/appointments with correct passcode returns 200 OK');
    const list = JSON.parse(res6.body);
    assert(Array.isArray(list), 'Response body is an array');
    const found = list.find(appt => appt.id === createdId);
    assert(found !== undefined, 'Created appointment is present in the list');
    assert(found.name === testAppointment.name, 'Appointment details match');

    // Test 7: Delete appointment without passcode
    const res7 = await request('DELETE', `/api/appointments?id=${createdId}`);
    assert(res7.statusCode === 401, 'DELETE /api/appointments without passcode returns 401 Unauthorized');

    // Test 8: Delete appointment with correct passcode
    const res8 = await request('DELETE', `/api/appointments?id=${createdId}`, { 'X-Admin-Passcode': ADMIN_PASSCODE });
    assert(res8.statusCode === 200, 'DELETE /api/appointments with correct passcode returns 200 OK');

    // Test 9: Verify deletion
    const res9 = await request('GET', '/api/appointments', { 'X-Admin-Passcode': ADMIN_PASSCODE });
    const listAfterDelete = JSON.parse(res9.body);
    const foundAfterDelete = listAfterDelete.find(appt => appt.id === createdId);
    assert(foundAfterDelete === undefined, 'Appointment is successfully removed from the database');

  } catch (error) {
    console.error('Test Execution Error:', error);
    failed = true;
  }

  if (failed) {
    console.error('\n🔴 Some checks failed!');
    process.exit(1);
  } else {
    console.log('\n🟢 All checks passed successfully!');
    process.exit(0);
  }
}

runTests();
