const http = require('http');
const fs = require('fs');
const path = require('path');
const url = require('url');

const PORT = 3000;
const PUBLIC_DIR = path.join(__dirname, 'public_html');
const CSV_FILE = path.join(__dirname, 'appointments.csv');
const ADMIN_PASSCODE = 'AshokPolitical#2026';

// Helper to initialize CSV
function initCSV() {
  if (!fs.existsSync(CSV_FILE)) {
    const headers = 'id,timestamp,name,organization,address,phone,district,subject,department,accompanying,date,place\n';
    fs.writeFileSync(CSV_FILE, headers, 'utf8');
  }
}

initCSV();

// Helper to parse CSV
function parseCSV() {
  try {
    if (!fs.existsSync(CSV_FILE)) return [];
    const content = fs.readFileSync(CSV_FILE, 'utf8');
    const lines = content.split(/\r?\n/);
    if (lines.length <= 1) return [];
    
    const headers = lines[0].split(',').map(h => h.trim());
    const result = [];
    
    for (let i = 1; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;
      
      const row = [];
      let insideQuote = false;
      let entry = '';
      
      for (let j = 0; j < line.length; j++) {
        const char = line[j];
        if (char === '"') {
          insideQuote = !insideQuote;
        } else if (char === ',' && !insideQuote) {
          row.push(entry);
          entry = '';
        } else {
          entry += char;
        }
      }
      row.push(entry);
      
      // Clean quotes and pad row if fields are missing
      const cleanRow = row.map(val => val.replace(/^"|"$/g, '').replace(/""/g, '"'));
      
      if (cleanRow.length > 0 && cleanRow[0] !== '') {
        const obj = {};
        headers.forEach((h, index) => {
          obj[h] = index < cleanRow.length ? cleanRow[index] : '';
        });
        result.push(obj);
      }
    }
    
    return result;
  } catch (error) {
    console.error('Error parsing CSV:', error);
    return [];
  }
}

// Helper to escape CSV values to prevent CSV Injection (Formula Injection)
function escapeCSVValue(val) {
  let str = String(val === undefined || val === null ? '' : val).trim();
  if (/^[=\+\-@]/.test(str)) {
    str = "'" + str;
  }
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    str = '"' + str.replace(/"/g, '""') + '"';
  }
  return str;
}

// Helper to write to CSV
function writeCSV(appointments) {
  const headers = 'id,timestamp,name,organization,address,phone,district,subject,department,accompanying,date,place';
  const rows = appointments.map(appt => {
    return [
      appt.id,
      appt.timestamp,
      appt.name,
      appt.organization || '',
      appt.address,
      appt.phone,
      appt.district,
      appt.subject,
      appt.department,
      appt.accompanying,
      appt.date,
      appt.place
    ].map(escapeCSVValue).join(',');
  });
  
  fs.writeFileSync(CSV_FILE, [headers, ...rows, ''].join('\n'), 'utf8');
}

const server = http.createServer((req, res) => {
  const parsedUrl = url.parse(req.url, true);
  const pathname = parsedUrl.pathname;
  const method = req.method;

  // CORS headers
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Admin-Passcode');

  if (method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  // API Route: Get Appointments
  if (pathname === '/api/appointments' && method === 'GET') {
    const passcode = req.headers['x-admin-passcode'];
    if (passcode !== ADMIN_PASSCODE) {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: false, error: 'Unauthorized: Invalid Passcode' }));
      return;
    }

    const data = parseCSV();
    // Sort by timestamp descending
    data.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(data));
    return;
  }

  // API Route: Submit Appointment
  if (pathname === '/api/submit' && method === 'POST') {
    let body = '';
    req.on('data', chunk => {
      body += chunk.toString();
    });
    req.on('end', () => {
      try {
        const payload = JSON.parse(body);
        
        // Validate payload
        const errors = [];
        if (!payload.name) errors.push('Full Name is required');
        if (!payload.phone) errors.push('Mobile Number is required');
        if (!payload.address) errors.push('Address is required');
        if (!payload.district) errors.push('District/Constituency is required');
        if (!payload.subject) errors.push('Subject/Core Matter is required');
        if (!payload.department) errors.push('Related To is required');
        if (payload.department === 'Other' && !payload.departmentOther) {
          errors.push('Please specify other option');
        }
        const accompanying = parseInt(payload.accompanying, 10) || 0;
        if (accompanying < 0 || accompanying > 4) {
          errors.push('Number of Accompanying Persons must be between 0 and 4');
        }
        if (!payload.date) errors.push('Date is required');
        if (!payload.place) errors.push('Place is required');

        if (errors.length > 0) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ success: false, errors }));
          return;
        }

        // Generate unique ID and timestamp
        const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
        let uniqueSuffix = '';
        for (let i = 0; i < 5; i++) {
          uniqueSuffix += chars[Math.floor(Math.random() * chars.length)];
        }
        const id = `AS-2026-${uniqueSuffix}`;
        const timestamp = new Date().toISOString();
        const deptValue = payload.department === 'Other' ? `Other: ${payload.departmentOther}` : payload.department;

        const newAppt = {
          id,
          timestamp,
          name: payload.name,
          organization: payload.organization || '',
          address: payload.address,
          phone: payload.phone,
          district: payload.district,
          subject: payload.subject,
          department: deptValue,
          accompanying,
          date: payload.date,
          place: payload.place
        };

        const appointments = parseCSV();
        appointments.push(newAppt);
        writeCSV(appointments);

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true, id }));
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: false, error: 'Internal Server Error' }));
      }
    });
    return;
  }

  // API Route: Delete Appointment
  if (pathname === '/api/appointments' && method === 'DELETE') {
    const passcode = req.headers['x-admin-passcode'];
    if (passcode !== ADMIN_PASSCODE) {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: false, error: 'Unauthorized: Invalid Passcode' }));
      return;
    }

    const id = parsedUrl.query.id;
    if (!id) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: false, error: 'Appointment ID is required' }));
      return;
    }

    const appointments = parseCSV();
    const initialLength = appointments.length;
    const filtered = appointments.filter(appt => appt.id !== id);

    if (filtered.length === initialLength) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: false, error: 'Appointment not found' }));
      return;
    }

    writeCSV(filtered);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ success: true }));
    return;
  }

  // Serve static files
  let safePath = pathname === '/' ? '/index.html' : pathname;
  let filePath = path.join(PUBLIC_DIR, safePath);
  
  // Safe path traversal check
  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  const extname = String(path.extname(filePath)).toLowerCase();
  if (extname === '.csv') {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  const mimeTypes = {
    '.html': 'text/html',
    '.js': 'text/javascript',
    '.css': 'text/css',
    '.json': 'application/json',
    '.png': 'image/png',
    '.jpg': 'image/jpg',
    '.gif': 'image/gif',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon'
  };

  const contentType = mimeTypes[extname] || 'application/octet-stream';

  fs.readFile(filePath, (error, content) => {
    if (error) {
      if (error.code == 'ENOENT') {
        res.writeHead(404);
        res.end('File Not Found');
      } else {
        res.writeHead(500);
        res.end(`Server Error: ${error.code}`);
      }
    } else {
      res.writeHead(200, { 'Content-Type': contentType });
      res.end(content, 'utf-8');
    }
  });
});

server.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}/`);
});
