// Single source of truth for every farm collection.
// Server: validation, permissions, search, referential rules. Client: tables, filters and forms.
//
// field options: type text|textarea|number|date|datetime|time|select|ref|bool|email|tel
//   required, unique, options, ref, onDelete (restrict|cascade|clear), min, max, step, unit
//   list: show in table   filter: offer as a filter   createOnly / readOnly
// collection options: windowDays - time-keyed collection; only this many days are kept live in memory.

const f = (name, label, type = 'text', opts = {}) => ({ name, label, type, ...opts });
const ref = (name, label, to, opts = {}) => f(name, label, 'ref', { ref: to, ...opts });
const sel = (name, label, options, opts = {}) => f(name, label, 'select', { options, ...opts });

export const SCHEMA = {
  farms: {
    label: 'Farms', singular: 'farm', module: 'farms', title: 'name',
    fields: [
      f('name', 'Farm name', 'text', { required: true, unique: true, list: true }),
      f('address', 'Address', 'text', { list: true }),
      f('areaAcres', 'Area', 'number', { min: 0, unit: 'acres', list: true }),
      f('lat', 'Latitude', 'number', { min: -90, max: 90, step: 'any' }),
      f('lng', 'Longitude', 'number', { min: -180, max: 180, step: 'any' }),
      f('contact', 'Contact number', 'tel', { list: true }),
    ],
  },
  sheds: {
    label: 'Sheds', singular: 'shed', module: 'farms', title: 'name',
    fields: [
      f('name', 'Shed name', 'text', { required: true, list: true }),
      ref('farmId', 'Farm', 'farms', { required: true, list: true, filter: true }),
      f('capacity', 'Capacity', 'number', { min: 0, unit: 'animals', list: true }),
      f('notes', 'Notes', 'textarea'),
    ],
  },
  groups: {
    label: 'Cattle groups', singular: 'cattle group', module: 'farms', title: 'name',
    fields: [
      f('name', 'Group name', 'text', { required: true, unique: true, list: true }),
      ref('farmId', 'Farm', 'farms', { list: true, filter: true }),
      ref('employeeId', 'Caretaker', 'employees', { list: true, onDelete: 'clear' }),
      f('notes', 'Notes', 'textarea', { list: true }),
    ],
  },
  animals: {
    label: 'Cattle', singular: 'animal', module: 'cattle', title: 'tag', subtitle: 'name',
    fields: [
      f('tag', 'Cattle ID', 'text', { required: true, unique: true, list: true, hint: 'The number on the ear tag, for example C-0042' }),
      f('name', 'Name', 'text', { list: true }),
      sel('type', 'Animal type', ['Cow', 'Buffalo', 'Goat'], { required: true, list: true, filter: true }),
      f('breed', 'Breed', 'text', { list: true, filter: true }),
      sel('gender', 'Gender', ['Female', 'Male'], { required: true }),
      f('dob', 'Date of birth', 'date', { past: true }),
      f('weight', 'Weight', 'number', { min: 0, max: 2000, unit: 'kg', list: true }),
      f('purchaseDate', 'Purchase date', 'date', { past: true }),
      sel('healthStatus', 'Health status', ['Healthy', 'Under observation', 'Sick'], { required: true, default: 'Healthy', list: true, filter: true, badge: true }),
      sel('lactation', 'Lactation status', ['Lactating', 'Dry', 'Pregnant', 'Heifer', 'Not applicable'], { default: 'Not applicable', list: true, filter: true }),
      f('lactationNo', 'Lactation number', 'number', { min: 0, max: 20 }),
      f('calvingDate', 'Last calving date', 'date', { past: true }),
      ref('farmId', 'Farm', 'farms', { required: true, list: true, filter: true }),
      ref('shedId', 'Shed', 'sheds', { filter: true, onDelete: 'clear' }),
      ref('groupId', 'Cattle group', 'groups', { onDelete: 'clear' }),
      sel('status', 'Herd status', ['Active', 'Sold', 'Deceased'], { default: 'Active', required: true, filter: true }),
      f('notes', 'Notes', 'textarea'),
    ],
  },
  gateways: {
    label: 'Gateways and keys', singular: 'gateway', module: 'devices', title: 'name',
    fields: [
      f('name', 'Gateway name', 'text', { required: true, unique: true, list: true }),
      ref('farmId', 'Farm', 'farms', { required: true, list: true, filter: true }),
      f('notes', 'Location notes', 'textarea'),
    ],
  },
  sensors: {
    label: 'Cattle sensor nodes', singular: 'sensor node', module: 'devices', title: 'nodeId',
    fields: [
      f('nodeId', 'Node ID', 'text', { required: true, unique: true, list: true, pattern: '^[A-Za-z0-9_-]{1,24}$', hint: 'Must match the collar ID on the device setup page, for example LG-001' }),
      ref('animalId', 'Fitted to', 'animals', { list: true, unique: true, onDelete: 'clear', hint: 'One node per animal' }),
      f('notes', 'Notes', 'textarea'),
    ],
  },
  geofences: {
    label: 'Geofences', singular: 'geofence', module: 'gps', title: 'name',
    fields: [
      f('name', 'Zone name', 'text', { required: true, list: true }),
      ref('farmId', 'Farm', 'farms', { required: true, list: true, filter: true, onDelete: 'cascade' }),
      sel('kind', 'Zone type', ['Farm boundary', 'Zone 1', 'Zone 2', 'Restricted'], { required: true, list: true }),
      f('points', 'Boundary', 'polygon', { required: true }),
    ],
  },
  alerts: {
    label: 'Alerts', singular: 'alert', module: 'alerts', title: 'message', windowDays: 180, system: true,
    fields: [
      sel('priority', 'Priority', ['Critical', 'High', 'Medium', 'Low'], { list: true, filter: true, badge: true }),
      sel('type', 'Alert type', ['High body temperature', 'Low body temperature', 'Abnormal heart rate', 'Outside boundary', 'Restricted area', 'Missing cattle', 'Low battery', 'Device offline', 'Sensor fault', 'Vaccination due', 'Medical follow-up', 'Low stock'], { list: true, filter: true }),
      f('message', 'Message', 'text', { list: true }),
      sel('status', 'Status', ['Open', 'Acknowledged', 'Resolved'], { list: true, filter: true, badge: true }),
      ref('animalId', 'Cattle', 'animals', { list: true, onDelete: 'cascade' }),
      f('assignedTo', 'Assigned to', 'text', { list: true }),
      f('createdAt', 'Raised', 'datetime', { list: true }),
    ],
  },
  vets: {
    label: 'Veterinary doctors', singular: 'doctor', module: 'vet', title: 'name',
    fields: [
      f('name', 'Doctor name', 'text', { required: true, list: true }),
      f('specialisation', 'Specialisation', 'text', { list: true }),
      f('registrationNo', 'Registration number', 'text', { list: true }),
      f('phone', 'Phone', 'tel', { list: true }),
      f('email', 'Email', 'email', { list: true }),
      f('clinic', 'Clinic or hospital', 'text', { list: true }),
    ],
  },
  appointments: {
    label: 'Appointments', singular: 'appointment', module: 'vet', title: 'reason',
    fields: [
      f('date', 'Date', 'date', { required: true, list: true }),
      f('time', 'Time', 'time', { list: true }),
      ref('vetId', 'Doctor', 'vets', { required: true, list: true, filter: true }),
      ref('animalId', 'Cattle', 'animals', { list: true, onDelete: 'cascade' }),
      f('reason', 'Reason', 'text', { required: true, list: true }),
      sel('status', 'Status', ['Scheduled', 'Completed', 'Cancelled'], { default: 'Scheduled', required: true, list: true, filter: true, badge: true }),
      f('notes', 'Visit notes', 'textarea'),
    ],
  },
  medicalRecords: {
    label: 'Treatment records', singular: 'treatment record', module: 'vet', title: 'diagnosis',
    fields: [
      f('date', 'Date', 'date', { required: true, list: true, past: true }),
      ref('animalId', 'Cattle', 'animals', { required: true, list: true, onDelete: 'cascade' }),
      f('diagnosis', 'Disease or diagnosis', 'text', { required: true, list: true }),
      f('treatment', 'Treatment given', 'textarea'),
      f('medicine', 'Medicine and dosage', 'text', { list: true }),
      ref('vetId', 'Doctor', 'vets', { list: true, filter: true, onDelete: 'clear' }),
      f('cost', 'Expense', 'number', { min: 0, unit: '₹', list: true }),
      f('nextCheckup', 'Next checkup', 'date', { list: true }),
      sel('outcome', 'Outcome', ['Under treatment', 'Recovered', 'Referred'], { default: 'Under treatment', list: true, filter: true, badge: true }),
    ],
  },
  vaccinations: {
    label: 'Vaccination and deworming', singular: 'schedule entry', module: 'vaccination', title: 'name',
    fields: [
      ref('animalId', 'Cattle', 'animals', { required: true, list: true, onDelete: 'cascade' }),
      sel('kind', 'Kind', ['Vaccination', 'Deworming'], { required: true, default: 'Vaccination', list: true, filter: true }),
      f('name', 'Vaccine or medicine', 'text', { required: true, list: true }),
      f('dueDate', 'Due date', 'date', { required: true, list: true }),
      f('givenDate', 'Given on', 'date', { list: true, past: true }),
      sel('status', 'Status', ['Due', 'Given', 'Skipped'], { default: 'Due', required: true, list: true, filter: true, badge: true }),
      ref('vetId', 'Given by', 'vets', { onDelete: 'clear' }),
      f('batchNo', 'Batch number', 'text'),
      f('repeatDays', 'Repeat every', 'number', { min: 0, max: 3650, unit: 'days', hint: 'When marked Given, the next dose is scheduled automatically' }),
      f('cost', 'Cost', 'number', { min: 0, unit: '₹' }),
    ],
  },
  milk: {
    label: 'Milk records', singular: 'milk record', module: 'milk', title: 'date', windowDays: 400,
    fields: [
      f('date', 'Date', 'date', { required: true, list: true, past: true }),
      ref('animalId', 'Cattle', 'animals', { required: true, list: true, onDelete: 'cascade' }),
      f('morning', 'Morning', 'number', { min: 0, max: 60, step: 0.1, unit: 'L', list: true }),
      f('evening', 'Evening', 'number', { min: 0, max: 60, step: 0.1, unit: 'L', list: true }),
      f('fat', 'Fat', 'number', { min: 0, max: 15, step: 0.1, unit: '%', list: true }),
      f('snf', 'SNF', 'number', { min: 0, max: 15, step: 0.1, unit: '%', list: true }),
      f('notes', 'Notes', 'textarea'),
    ],
  },
  milkSales: {
    label: 'Milk sales', singular: 'milk sale', module: 'milk', title: 'buyer', windowDays: 400,
    fields: [
      f('date', 'Date', 'date', { required: true, list: true, past: true }),
      ref('farmId', 'Farm', 'farms', { required: true, list: true, filter: true }),
      f('buyer', 'Buyer', 'text', { required: true, list: true }),
      f('litres', 'Litres', 'number', { required: true, min: 0, step: 0.1, unit: 'L', list: true }),
      f('rate', 'Rate per litre', 'number', { required: true, min: 0, step: 0.01, unit: '₹', list: true }),
      f('amount', 'Amount', 'number', { readOnly: true, unit: '₹', list: true }),
      sel('payment', 'Payment', ['Pending', 'Received'], { default: 'Pending', required: true, list: true, filter: true, badge: true }),
    ],
  },
  inventory: {
    label: 'Stock items', singular: 'stock item', module: 'inventory', title: 'name',
    fields: [
      f('name', 'Item', 'text', { required: true, unique: true, list: true }),
      sel('category', 'Category', ['Hay and fodder', 'Concentrate feed', 'Mineral supplement', 'Medicine', 'Equipment'], { required: true, list: true, filter: true }),
      f('quantity', 'In stock', 'number', { min: 0, step: 'any', default: 0, list: true, createOnly: true, hint: 'Opening stock. Afterwards use Stock in and Stock out' }),
      f('unit', 'Unit', 'text', { required: true, default: 'kg', list: true }),
      f('reorderLevel', 'Reorder at', 'number', { min: 0, step: 'any', list: true }),
      f('unitCost', 'Cost per unit', 'number', { min: 0, step: 0.01, unit: '₹', list: true }),
      ref('supplierId', 'Supplier', 'suppliers', { list: true, filter: true, onDelete: 'clear' }),
      ref('farmId', 'Farm', 'farms', { filter: true }),
      f('expiry', 'Expiry date', 'date'),
    ],
  },
  stockMovements: {
    label: 'Stock in and out', singular: 'stock movement', module: 'inventory', title: 'reason', windowDays: 400, noEdit: true,
    fields: [
      f('date', 'Date', 'date', { required: true, list: true, past: true }),
      ref('itemId', 'Item', 'inventory', { required: true, list: true, filter: true, onDelete: 'cascade' }),
      sel('direction', 'Direction', ['Stock in', 'Stock out'], { required: true, list: true, filter: true, badge: true }),
      f('quantity', 'Quantity', 'number', { required: true, min: 0.001, step: 'any', list: true }),
      f('unitCost', 'Cost per unit', 'number', { min: 0, step: 0.01, unit: '₹', list: true }),
      ref('supplierId', 'Supplier', 'suppliers', { list: true, onDelete: 'clear' }),
      f('reason', 'Invoice or reason', 'text', { list: true }),
    ],
  },
  suppliers: {
    label: 'Suppliers', singular: 'supplier', module: 'inventory', title: 'name',
    fields: [
      f('name', 'Supplier', 'text', { required: true, unique: true, list: true }),
      f('supplies', 'Supplies', 'text', { list: true }),
      f('phone', 'Phone', 'tel', { list: true }),
      f('email', 'Email', 'email', { list: true }),
      f('address', 'Address', 'textarea'),
    ],
  },
  employees: {
    label: 'Employees', singular: 'employee', module: 'employees', title: 'name', subtitle: 'code',
    fields: [
      f('code', 'Employee ID', 'text', { required: true, unique: true, list: true }),
      f('name', 'Name', 'text', { required: true, list: true }),
      f('role', 'Role', 'text', { required: true, list: true }),
      f('department', 'Department', 'text', { list: true, filter: true }),
      sel('shift', 'Shift', ['Morning', 'Evening', 'Night', 'General'], { default: 'General', list: true, filter: true }),
      f('phone', 'Phone', 'tel', { list: true }),
      ref('farmId', 'Farm', 'farms', { list: true, filter: true }),
      f('joinDate', 'Joined on', 'date'),
      sel('status', 'Status', ['Active', 'Left'], { default: 'Active', required: true, list: true, filter: true, badge: true }),
    ],
  },
  attendance: {
    label: 'Attendance', singular: 'attendance entry', module: 'employees', title: 'date', windowDays: 400,
    fields: [
      f('date', 'Date', 'date', { required: true, list: true, past: true }),
      ref('employeeId', 'Employee', 'employees', { required: true, list: true, filter: true, onDelete: 'cascade' }),
      sel('status', 'Status', ['Present', 'Half day', 'Absent', 'Leave'], { required: true, default: 'Present', list: true, filter: true, badge: true }),
      f('checkIn', 'Check in', 'time', { list: true }),
      f('checkOut', 'Check out', 'time', { list: true }),
    ],
  },
  tasks: {
    label: 'Tasks', singular: 'task', module: 'tasks', title: 'title',
    fields: [
      f('title', 'Task', 'text', { required: true, list: true }),
      ref('employeeId', 'Assigned to', 'employees', { list: true, filter: true, onDelete: 'clear' }),
      ref('groupId', 'Cattle group', 'groups', { list: true, onDelete: 'clear' }),
      f('dueDate', 'Due date', 'date', { list: true }),
      sel('priority', 'Priority', ['High', 'Medium', 'Low'], { default: 'Medium', list: true, filter: true, badge: true }),
      sel('status', 'Status', ['To do', 'In progress', 'Done'], { default: 'To do', required: true, list: true, filter: true, badge: true }),
      f('notes', 'Notes', 'textarea'),
    ],
  },
  workRecords: {
    label: 'Daily work', singular: 'work record', module: 'tasks', title: 'work', windowDays: 400,
    fields: [
      f('date', 'Date', 'date', { required: true, list: true, past: true }),
      ref('employeeId', 'Employee', 'employees', { required: true, list: true, filter: true, onDelete: 'cascade' }),
      f('work', 'Work done', 'textarea', { required: true, list: true }),
      f('hours', 'Hours', 'number', { min: 0, max: 24, step: 0.5, list: true }),
    ],
  },
};

// Written by the telemetry pipeline, never through the generic API.
export const INTERNAL = {
  settings: {},
  dailyStats: { windowDays: 62 },
  herdHourly: { windowDays: 8 },
};

export const DEFAULT_SETTINGS = {
  timezone: 'Asia/Kolkata',
  thresholds: {
    bodyTempHigh: 40, bodyTempLow: 36.5, heartRateHigh: 120, heartRateLow: 35, batteryLow: 20,
    offlineMinutes: 15, missingMinutes: 120, confirmReadings: 2, dueSoonDays: 7,
  },
  review: null,
  notify: { minPriority: 'High', emails: [], sms: [], whatsapp: [] },
  retentionDays: 90,
};

export const THRESHOLD_FIELDS = [
  { name: 'bodyTempHigh', label: 'Body temperature above', unit: '°C', min: 37, max: 45, step: 0.1 },
  { name: 'bodyTempLow', label: 'Body temperature below', unit: '°C', min: 25, max: 39, step: 0.1 },
  { name: 'heartRateHigh', label: 'Heart rate above', unit: 'BPM', min: 60, max: 250, step: 1 },
  { name: 'heartRateLow', label: 'Heart rate below', unit: 'BPM', min: 10, max: 80, step: 1 },
  { name: 'batteryLow', label: 'Battery below', unit: '%', min: 1, max: 80, step: 1 },
  { name: 'confirmReadings', label: 'Readings in a row before alerting', unit: 'readings', min: 1, max: 10, step: 1 },
  { name: 'offlineMinutes', label: 'Device offline after', unit: 'minutes', min: 1, max: 1440, step: 1 },
  { name: 'missingMinutes', label: 'Cattle missing after', unit: 'minutes', min: 5, max: 10080, step: 1 },
  { name: 'dueSoonDays', label: 'Remind before due dates', unit: 'days', min: 0, max: 60, step: 1 },
];

export const REPORTS = {
  cattle: 'Total cattle', health: 'Individual cattle health', sensor: 'Daily sensor readings', abnormal: 'Abnormal health events',
  gps: 'GPS tracking', missing: 'Missing cattle', milk: 'Milk production', vaccination: 'Vaccination',
  medical: 'Medical treatment', vetExpense: 'Veterinary expenses', feed: 'Feed consumption', inventoryCost: 'Inventory value',
  attendance: 'Employee attendance', performance: 'Employee performance', farm: 'Farm performance',
};

/** Besides "reports", a role needs read access to the module the data belongs to. */
export const REPORT_MODULE = {
  cattle: 'cattle', health: 'monitoring', sensor: 'monitoring', abnormal: 'alerts', missing: 'alerts', gps: 'gps', milk: 'milk', vaccination: 'vaccination',
  medical: 'vet', vetExpense: 'vet', feed: 'inventory', inventoryCost: 'inventory', attendance: 'employees', performance: 'employees', farm: 'farms',
};
