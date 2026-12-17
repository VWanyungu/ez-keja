// Mirrors design 02 sections 4 and 5 (weekly verification visits, caretaker vacancy reports, reward consent).
import type { Me } from '@/types/auth';

export type AgentType = 'agent' | 'caretaker';

/** `GET /me` also carries `agentType`; the shared `Me` type does not declare it yet. */
export type MeWithAgentType = Me & { agentType?: AgentType | null };

export type DueState = 'due' | 'overdue' | 'ok';

export interface DueBuilding {
  buildingId: string;
  buildingName: string;
  areaName?: string | null;
  lastVisitedAt: string | null;
  daysSince: number | null;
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
  visit: { id: string; visitedAt: string };
  earnedKes: number;
  changes?: number | unknown[];
}

export type ReportStatus = 'submitted' | 'confirmed' | 'rejected';

export interface VacancyReport {
  id: string;
  buildingId: string;
  buildingName?: string;
  spaceTypeId: string;
  spaceTypeName?: string;
  reporterName?: string;
  oldCount: number;
  newCount: number;
  note: string | null;
  status: ReportStatus;
  rewardEligible: boolean;
  decisionNote?: string | null;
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
  buildingName: string;
  agentId: string | null;
  agentName: string | null;
  lastVisitedAt: string | null;
  daysSince: number | null;
}

export interface Coverage {
  percentVisited7d: number;
  buildings: CoverageRow[];
}

export interface SpotCheckVisit {
  id: string;
  buildingId: string;
  buildingName: string;
  agentName: string;
  visitedAt: string;
  status?: 'recorded' | 'rejected';
  photoUrl?: string | null;
}

export interface RewardConsentInput {
  buildingId: string;
  agreedAt: string;
  evidenceFileId?: string;
}
