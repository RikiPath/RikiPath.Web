import {
  GraduationCap,
  Layers,
  Mic,
  PenLine,
  Route,
  Sparkles,
  Ticket,
  TicketCheck,
} from 'lucide-react';

/**
 * Single source of truth for study plan category & AI credit icons across Plans,
 * Modals (Active Subscriptions, Purchase History, Benefits, Checkout), and Admin Plan Groups.
 *
 * Canonical 3 product groups:
 * - self_study: GraduationCap
 * - ai_pack: Sparkles
 * - combo: Layers
 * Legacy categories kept for historical orders & Admin legacy archive: speaking, writing, ai_grading, learning_path.
 */
export const AI_CREDIT_ICON = Ticket;
export const AI_CREDIT_GRANTED_ICON = TicketCheck;

export const PLAN_GROUP_ICONS = {
  study: GraduationCap,
  ai: Sparkles,
  combo: Layers,
  speaking: Mic,
  writing: PenLine,
  credit: Ticket,
  path: Route,
};

export const PLAN_KIND_ICONS = {
  self_study: GraduationCap,
  ai_pack: Sparkles,
  combo: Layers,
  speaking: Mic,
  writing: PenLine,
  ai_grading: Ticket,
  learning_path: Route,
};

export function resolvePlanGroupIcon(iconKey) {
  return PLAN_GROUP_ICONS[iconKey] ?? Sparkles;
}

export function resolvePlanKindIcon(kind) {
  const normalized = String(kind || '').trim().toLowerCase();
  return PLAN_KIND_ICONS[normalized] ?? GraduationCap;
}
