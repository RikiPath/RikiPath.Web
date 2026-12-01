import { api } from '@/api/client.js';

/** TanStack Query keys for Chấm công & KPI (Mentor, Admin detail, centre overview, KPI policy). */
export const mentorKpiKeys = {
  all: ['mentor-kpi'],
  mine: (filters) => ['mentor-kpi', 'mine', filters],
  mentor: (mentorId, filters) => ['mentor-kpi', 'mentor', Number(mentorId), filters],
  overview: (filters) => ['mentor-kpi', 'overview', filters],
  policies: ['mentor-kpi', 'policies'],
  currentPolicy: ['mentor-kpi', 'policies', 'current'],
};

const clean = (filters = {}) => Object.fromEntries(Object.entries(filters).filter(([, v]) => v !== undefined && v !== null && v !== ''));

export const getMyKpiDashboard = async (filters) =>
  (await api.get('/mentor/kpi/dashboard', { params: clean(filters) })).result;

export const getMentorKpiDashboard = async (mentorId, filters) =>
  (await api.get(`/admin/mentor-kpi/mentors/${mentorId}/dashboard`, { params: clean(filters) })).result;

export const getKpiOverview = async (filters) =>
  (await api.get('/admin/mentor-kpi/overview', { params: clean(filters) })).result;

export const reconcileTimesheet = async (mentorId, sessionId, body) =>
  (await api.post(`/admin/mentor-kpi/mentors/${mentorId}/sessions/${sessionId}/reconcile`, body)).result;

export const getKpiPolicyHistory = async () => (await api.get('/admin/mentor-kpi-policies')).result || [];
export const publishKpiPolicy = async (body) => (await api.post('/admin/mentor-kpi-policies', body)).result;
export const deleteKpiPolicy = async (id) => (await api.delete(`/admin/mentor-kpi-policies/${id}`)).result;
