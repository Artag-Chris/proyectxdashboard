export type OutreachSegment =
  | "nearshore_studio"
  | "ai_startup"
  | "b2b_saas"
  | "industrial_ai"
  | "local_colombia";

export type OutreachLanguage = "en" | "es";

export type OutreachApprovalStatus =
  | "pending_review"
  | "approved"
  | "rejected"
  | "sent";

export type OutreachCompanyStatus =
  | "discovered"
  | "qualified"
  | "disqualified"
  | "in_outreach"
  | "replied"
  | "archived";

export type OutreachEventType =
  | "sent"
  | "replied_positive"
  | "replied_later"
  | "no_fit"
  | "bounce";

export interface EvidenceHook {
  fact: string;
  url: string;
  sourceType?: string;
}

export interface HonestGap {
  skill: string;
  note: string;
  evidenceUrl?: string;
}

export interface OutreachEventItem {
  id: string;
  draftId: string;
  eventType: OutreachEventType;
  notes: string | null;
  occurredAt: string;
}

export interface OutreachCompanyItem {
  id: string;
  domain: string;
  companyName: string;
  websiteUrl: string;
  countryRegion: string | null;
  language: OutreachLanguage;
  segment: OutreachSegment;
  detectedStack: string[];
  evidenceHooks: EvidenceHook[];
  socialLinks?: Partial<
    Record<
      "linkedin" | "instagram" | "facebook" | "x" | "youtube" | "tiktok" | "github",
      string
    >
  >;
  contactEmail: string | null;
  contactName: string | null;
  contactRole: string | null;
  fitScore: number;
  honestGaps: HonestGap[];
  status: OutreachCompanyStatus;
  createdAt: string;
  updatedAt: string;
}

export interface OutreachDraftItem {
  id: string;
  companyId: string;
  sequenceStep: number;
  language: OutreachLanguage;
  subject: string;
  bodyText: string;
  recommendedCvVariant: string | null;
  artagCaseStudyUrl: string | null;
  approvalStatus: OutreachApprovalStatus;
  approvedAt: string | null;
  sentAt: string | null;
  externalMessageId: string | null;
  createdAt: string;
  company: {
    id: string;
    domain: string;
    companyName: string;
    segment: OutreachSegment;
    language: OutreachLanguage;
    fitScore: number;
    contactEmail: string | null;
    contactName: string | null;
    contactRole: string | null;
    honestGaps: HonestGap[];
    evidenceHooks: EvidenceHook[];
  };
  events: OutreachEventItem[];
}

export interface OutreachStats {
  totalCompanies: number;
  qualifiedCompanies: number;
  draftsByStatus: Record<string, number>;
  dailySendLimit: number;
  sentToday: number;
  remainingToday: number;
  bySegment: Record<string, { sent: number; replied: number; replyRate: number }>;
  byLanguage: Record<string, { sent: number; replied: number; replyRate: number }>;
}

export interface DiscoverySourcePreset {
  id: string;
  label: string;
  scope: "global" | "local_colombia";
  url: string;
  defaultSegment: OutreachSegment;
  defaultLanguage: OutreachLanguage;
  description: string;
  sampleQueries: string[];
}

export const SEGMENT_LABELS: Record<OutreachSegment, string> = {
  nearshore_studio: "Nearshore Studio",
  ai_startup: "AI Startup",
  b2b_saas: "B2B SaaS",
  industrial_ai: "Industrial AI",
  local_colombia: "Local Colombia",
};

export const COMPANY_STATUS_LABELS: Record<OutreachCompanyStatus, string> = {
  discovered: "Descubierta",
  qualified: "Calificada",
  disqualified: "Descartada",
  in_outreach: "En outreach",
  replied: "Respondió",
  archived: "Archivada",
};

export const APPROVAL_LABELS: Record<OutreachApprovalStatus, string> = {
  pending_review: "Por revisar",
  approved: "Aprobado",
  rejected: "Rechazado",
  sent: "Enviado",
};

export function countWords(text: string): number {
  return text
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0).length;
}
