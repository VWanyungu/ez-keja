// Mirrors backend/v1/modules/{visits,vacancy-reports}/service.ts (P2, merged).
import type { Me } from '@/types/auth';

export type AgentType = 'agent' | 'caretaker';

/** `GET /me` also carries `agentType`; the shared `Me` type does not declare it yet. */
export type MeWithAgentType = Me & { agentType?: AgentType | null };

export type DueState = 'due' | 'overdue' | 'ok';

export interface DueBuilding {
  buildingId: string;
  buildingName: string;
  lastVisitAt: string | null;
  state: DueState;
}

export interface VisitPhoto {
  fileId: string;
  uploadedAt: string;
}

export interface VisitCount {
  spaceTypeId: string;
  vacantCount: number;
}

export interface VisitInput {
  buildingId: string;
  photoFileId: string;
  counts: VisitCount[];
  note?: string;
}

export interface VisitResult {
  visit: { id: string; buildingId: string; visitedAt: string; confirmedTypes: number; changedTypes: number };
  earnedKes: number;
  changes: unknown[];
}

export type ReportStatus = 'submitted' | 'confirmed' | 'rejected';

export interface VacancyReport {
  id: string;
  buildingId: string;
  buildingName: string;
  spaceTypeId: string;
  spaceTypeName: string;
  reporterId: string;
  reporterName: string | null;
  oldCount: number;
  newCount: number;
  note: string | null;
  status: ReportStatus;
  rewardEligible: boolean;
  decidedAt: string | null;
  decisionNote: string | null;
  createdAt: string;
}

export interface VacancyReportInput {
  spaceTypeId: string;
  vacantCount: number;
  note?: string;
}

// ---- admin ---------------------------------------------------------------------------------------

export interface CoverageRow {
  buildingId: string;
  name: string;
  lastVisitAt: string | null;
  daysSinceLastVisit: number | null;
  assignedAgent: { id: string; displayName: string | null } | null;
}

export interface Coverage {
  totalBuildings: number;
  visitedLast7Days: number;
  percentVisitedLast7Days: number;
  buildings: CoverageRow[];
}

export interface AdminVisit {
  id: string;
  buildingId: string;
  buildingName: string;
  agentId: string;
  agentName: string | null;
  visitedAt: string;
  status: 'recorded' | 'rejected';
  confirmedTypes: number;
  changedTypes: number;
  note: string | null;
  photoFileId: string;
  rejectedReason: string | null;
  spotResult: 'ok' | 'failed' | null;
  spotNote: string | null;
}

export interface SpotCheckSample {
  percent: number;
  population: number;
  items: AdminVisit[];
}

export interface RewardConsentInput {
  buildingId: string;
  /** ISO time the landlord agreed. */
  agreedAt: string;
  evidenceFileId?: string;
}

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}
