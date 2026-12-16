// Permission levels per module: 'r' read, 'w' read + create/update, 'd' everything including delete.
// The same table drives API authorisation (server) and what the UI shows (client).
export const ROLES = {
  superadmin: 'Super Administrator',
  owner: 'Farm Owner',
  manager: 'Farm Manager',
  vet: 'Veterinary Doctor',
  supervisor: 'Farm Supervisor',
  employee: 'Farm Employee',
};

export const TENANT_ROLES = ['owner', 'manager', 'vet', 'supervisor', 'employee'];

const all = (level) => ({
  dashboard: 'r', cattle: level, monitoring: 'r', gps: level, devices: level, alerts: level,
  vet: level, vaccination: level, milk: level, inventory: level, employees: level, tasks: level,
  farms: level, reports: 'r', settings: level,
});

export const PERMISSIONS = {
  // The platform operator manages customer accounts only and can never open a customer's farm data.
  superadmin: { platform: 'd' },
  owner: { ...all('d'), users: 'd', cloud: 'd', audit: 'r' },
  manager: { ...all('d'), audit: 'r' },
  vet: {
    dashboard: 'r', cattle: 'w', monitoring: 'r', gps: 'r', devices: 'r', alerts: 'w',
    vet: 'd', vaccination: 'd', milk: 'r', inventory: 'r', farms: 'r', reports: 'r', tasks: 'r', settings: 'r',
  },
  supervisor: {
    dashboard: 'r', cattle: 'w', monitoring: 'r', gps: 'r', devices: 'r', alerts: 'w',
    vet: 'r', vaccination: 'w', milk: 'w', inventory: 'w', employees: 'w', tasks: 'd', farms: 'r', reports: 'r',
  },
  employee: {
    dashboard: 'r', cattle: 'r', monitoring: 'r', gps: 'r', alerts: 'r', milk: 'w', tasks: 'w', farms: 'r',
  },
};

const rank = { r: 1, w: 2, d: 3 };
export const can = (role, module, level = 'r') =>
  (rank[PERMISSIONS[role]?.[module]] || 0) >= rank[level];
