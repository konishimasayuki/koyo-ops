async function request(path, { method = 'GET', data } = {}) {
  const res = await fetch(path, {
    method,
    credentials: 'same-origin',
    headers: data ? { 'Content-Type': 'application/json' } : undefined,
    body: data ? JSON.stringify(data) : undefined,
  });
  let json = {};
  try {
    json = await res.json();
  } catch {
    json = {};
  }
  if (!res.ok) {
    const err = new Error(json.error || `通信エラー（${res.status}）`);
    err.status = res.status;
    throw err;
  }
  return json;
}

export const api = {
  me: () => request('/api/auth'),
  login: (username, password) => request('/api/auth', { method: 'POST', data: { username, password } }),
  logout: () => request('/api/auth', { method: 'DELETE' }),
  users: () => request('/api/users'),
  addUser: (u) => request('/api/users', { method: 'POST', data: u }),
  updateUser: (u) => request('/api/users', { method: 'PUT', data: u }),
  deleteUser: (id) => request(`/api/users?id=${encodeURIComponent(id)}`, { method: 'DELETE' }),
  tasks: () => request('/api/tasks'),
  addTask: (t) => request('/api/tasks', { method: 'POST', data: t }),
  updateTask: (t) => request('/api/tasks', { method: 'PUT', data: t }),
  deleteTask: (id) => request(`/api/tasks?id=${encodeURIComponent(id)}`, { method: 'DELETE' }),
  taskConfig: () => request('/api/config'),
  aiOffice: () => request('/api/ai'),
  aiChat: () => request('/api/ai?view=chat'),
  aiSend: (text) => request('/api/ai?action=chat', { method: 'POST', data: { text } }),
  aiClearChat: () => request('/api/ai?action=clear-chat', { method: 'POST', data: {} }),
  aiCases: () => request('/api/ai?view=cases'),
  aiKick: (caseId) => request('/api/ai?action=kick', { method: 'POST', data: { caseId } }),
  aiAuto: (caseId, on) => request('/api/ai?action=auto', { method: 'POST', data: { caseId, on } }),
  aiRun: (caseId, taskId) => request('/api/ai?action=run', { method: 'POST', data: { caseId, taskId } }),
  aiDeleteCase: (id) => request(`/api/ai?caseId=${encodeURIComponent(id)}`, { method: 'DELETE' }),
  aiInbox: () => request('/api/ai?view=inbox'),
  aiDecide: (id, decision, note) => request('/api/ai?action=decide', { method: 'POST', data: { id, decision, note } }),
  aiOutputs: () => request('/api/ai?view=outputs'),
  aiOutput: (id) => request(`/api/ai?view=output&id=${encodeURIComponent(id)}`),
  events: (from, to) => request(`/api/events?from=${from}&to=${to}`),
  addEvent: (e) => request('/api/events', { method: 'POST', data: e }),
  updateEvent: (e) => request('/api/events', { method: 'PUT', data: e }),
  deleteEvent: (id) => request(`/api/events?id=${encodeURIComponent(id)}`, { method: 'DELETE' }),
  companies: () => request('/api/companies'),
  updateCompany: (c) => request('/api/companies', { method: 'PUT', data: c }),
  docs: () => request('/api/docs'),
  docChunk: (id, i) => request(`/api/docs?id=${encodeURIComponent(id)}&chunk=${i}`),
  addDoc: (d) => request('/api/docs', { method: 'POST', data: d }),
  putDocChunk: (id, i, data) => request(`/api/docs?id=${encodeURIComponent(id)}&chunk=${i}`, { method: 'PUT', data: { data } }),
  finishDoc: (id) => request(`/api/docs?action=finish&id=${encodeURIComponent(id)}`, { method: 'POST' }),
  updateDoc: (d) => request('/api/docs', { method: 'PUT', data: d }),
  deleteDoc: (id) => request(`/api/docs?id=${encodeURIComponent(id)}`, { method: 'DELETE' }),
  saveTaskConfig: (c) => request('/api/config', { method: 'PUT', data: c }),
  vehicles: () => request('/api/vehicles'),
  addVehicle: (v) => request('/api/vehicles', { method: 'POST', data: v }),
  updateVehicle: (v) => request('/api/vehicles', { method: 'PUT', data: v }),
  deleteVehicle: (id) => request(`/api/vehicles?id=${encodeURIComponent(id)}`, { method: 'DELETE' }),
  rental: () => request('/api/rental'),
  addRentalCar: (c) => request('/api/rental', { method: 'POST', data: c }),
  updateRentalCar: (c) => request('/api/rental', { method: 'PUT', data: c }),
  deleteRentalCar: (id) => request(`/api/rental?id=${encodeURIComponent(id)}`, { method: 'DELETE' }),
  orderRentalCars: (ids) => request('/api/rental?action=order', { method: 'POST', data: { ids } }),
  seedRental: () => request('/api/rental?action=seed', { method: 'POST', data: {} }),
  saveRentalSettings: (s) => request('/api/rental?action=settings', { method: 'PUT', data: s }),
  putRentalPhoto: (id, data) => request(`/api/rental?action=photo&id=${encodeURIComponent(id)}`, { method: 'PUT', data: { data } }),
  deleteRentalPhoto: (id) => request(`/api/rental?action=photo&id=${encodeURIComponent(id)}`, { method: 'DELETE' }),
};
