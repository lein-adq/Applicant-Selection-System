import type {
  ApplicantDetail,
  ApplicantFilter,
  ApplicantListItem,
  AuditEntry,
  LearnedRule,
  NewPosition,
  Position,
  PositionSettings,
  PositionSummary,
  Ranking,
  RuleStatus,
  User,
} from "./types";

/** Everything the frontend needs from the backend. Mock and HTTP both implement it. */
export interface Api {
  login(email: string, password: string): Promise<User>;
  logout(): Promise<void>;
  me(): Promise<User | null>;
  users(): Promise<User[]>;

  positions(): Promise<PositionSummary[]>;
  position(id: string): Promise<Position>;
  createPosition(input: NewPosition): Promise<Position>;
  updatePositionSettings(id: string, settings: PositionSettings): Promise<Position>;
  ranking(positionId: string): Promise<Ranking>;

  applicants(filter?: ApplicantFilter): Promise<ApplicantListItem[]>;
  applicant(id: string): Promise<ApplicantDetail>;
  selectApplicant(id: string): Promise<void>;

  rules(status?: RuleStatus): Promise<LearnedRule[]>;
  editRule(id: string, text: string): Promise<LearnedRule>;
  approveRule(id: string): Promise<LearnedRule>;
  rejectRule(id: string): Promise<LearnedRule>;

  audit(limit?: number): Promise<AuditEntry[]>;
}
