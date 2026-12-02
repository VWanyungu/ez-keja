// Mirrors the lister-side responses of backend/v1/modules/{buildings,space-types,availability,files,verification}.
// Dates arrive as ISO strings; money is a plain number.

export type BuildingStatus = 'draft' | 'pending' | 'published' | 'suspended' | 'withdrawn';
export type ManagementType = 'agent' | 'landlord';
export type RentMode = 'fixed' | 'on_interest';
/** `not_applicable` is a Fully let space type: it has no freshness to speak of. */
export type Freshness = 'fresh' | 'may_be_outdated' | 'not_applicable';
export type VerificationStatus = 'unverified' | 'pending' | 'verified' | 'rejected' | 'revoked';

export interface PhotoUrls {
  thumb: string;
  medium: string;
  full: string;
}

export interface MyBuildingSpaceType {
  id: string;
  name: string;
  categoryId: string;
  sizeSqm: number | null;
  rentMode: RentMode;
  rentAmount: number | null;
  currencyId: string;
  depositAmount: number;
  vacantCount: number;
  /** ISO-8601 with microseconds: send it back unchanged in a bulk confirm. */
  lastConfirmedAt: string;
  daysSinceConfirmed: number;
  freshness: Freshness;
}

/** One row of `GET /buildings/mine`. */
export interface MyBuilding {
  id: string;
  name: string;
  areaId: string;
  status: BuildingStatus;
  verificationStatus: VerificationStatus;
  version: number;
  updatedAt: string;
  latestUpdate: string | null;
  freshness: Freshness;
  awaitingReplyCount: number;
  managementType: ManagementType;
  coverPhoto: PhotoUrls | null;
  spaceTypes: MyBuildingSpaceType[];
}

/** One space type as `GET /buildings/:id` and the space-type endpoints return it. */
export interface SpaceType {
  id: string;
  buildingId: string;
  name: string;
  categoryId: string;
  sizeSqm: number | null;
  rentMode: RentMode;
  currencyId: string;
  rentAmount: number | null;
  depositAmount: number;
  vacantCount: number;
  lastConfirmedAt: string;
  removedAt: string | null;
  version: number;
}

export interface Building {
  id: string;
  name: string;
  areaId: string;
  latitude: number;
  longitude: number;
  description: string | null;
  managementType: ManagementType;
  managingAgentId: string | null;
  landlordUserId: string | null;
  landlordName: string | null;
  status: BuildingStatus;
  verificationStatus: VerificationStatus;
  version: number;
  updatedAt: string;
}

export interface BuildingDetail extends Building {
  spaceTypes: SpaceType[];
}

export interface PublishBlockers {
  blockers: string[];
  canPublish: boolean;
  /** Only the lister's own verification is missing: publishing would park the building as Pending. */
  wouldBePending: boolean;
}

export interface PublishResult {
  outcome: 'published' | 'pending';
  building: Building;
}

export type BuildingPhotoCategory = 'cover' | 'grounds' | 'surroundings';

export interface Photo {
  id: string;
  buildingId: string | null;
  spaceTypeId: string | null;
  category: BuildingPhotoCategory | 'space_type';
  sortOrder: number;
  urls: PhotoUrls;
}

export interface BulkConfirmItem {
  spaceTypeId: string;
  lastConfirmedAt: string;
  vacantCount: number;
}

export interface BulkConfirmResult {
  confirmed: Array<{ spaceTypeId: string; vacantCount: number; lastConfirmedAt: string }>;
  skipped: Array<{ spaceTypeId: string; reason: 'CHANGED' | 'REMOVED' | 'BUILDING_UNAVAILABLE' }>;
}

export type CaseStatus = 'pending' | 'approved' | 'rejected' | 'revoked' | 'superseded';

export interface VerificationCase {
  id: string;
  subjectType: 'account' | 'building';
  building: { id: string; name: string } | null;
  status: CaseStatus;
  submittedAt: string;
  decidedAt: string | null;
  revokedAt: string | null;
  /** The rejection or revocation reason, as the applicant is meant to see it. */
  reason: string | null;
  evidenceTypes: string[];
}

export interface EvidenceFile {
  id: string;
  mimeType: string;
  sizeBytes: number;
  originalName: string;
}

export type EvidenceType = 'national_id' | 'proof_of_authority';

/** An account a building can be managed by, from `GET /agents`. */
export interface Agent {
  userId: string;
  displayName: string;
  agentType: 'agent' | 'caretaker' | null;
}
