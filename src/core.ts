import type { AttachmentInput } from './attachments';
/**
 * The contract with emanet-core's `FieldApi` entrypoint (2earl/emanet-core src/index.ts,
 * src/claims.ts, src/agents.ts), as this app uses it. The core is the source of truth.
 */

export type Result<T> = { ok: true; value: T } | { ok: false; error: string; detail?: string };

export type AgentStatus = 'applied' | 'kyc_pending' | 'active' | 'suspended' | 'banned';
export type TaxProfile = 'individual' | 'sole_trader' | 'company';
export const TAX_PROFILES: readonly TaxProfile[] = ['individual', 'sole_trader', 'company'];
/** Within a profile (emanet-core src/tax.ts): decides the document and the withholding. */
export type TaxRegime = 'non_taxpayer' | 'esnaf_exempt' | 'commercial' | 'professional';
/** The five ways to be paid, as the form offers them: a profile and its regime. */
export type TaxClass = TaxRegime | 'company';
export const TAX_CLASSES: readonly TaxClass[] = [
  'non_taxpayer',
  'esnaf_exempt',
  'commercial',
  'professional',
  'company',
];
export const CLASS_PROFILE: Record<TaxClass, TaxProfile> = {
  non_taxpayer: 'individual',
  esnaf_exempt: 'individual',
  commercial: 'sole_trader',
  professional: 'sole_trader',
  company: 'company',
};

export interface AgentProfile {
  status: AgentStatus;
  legal_name: string | null;
  city: string | null;
  phone: string | null;
  iban: string | null;
  iban_verified: boolean;
  /** The address the agent proved with a code, or null. */
  email?: string | null;
  /** Whether an ID number is on record (only a keyed hash of it is kept). */
  id_given?: boolean;
  birth_year?: number | null;
  tax_profile: TaxProfile;
  tax_regime?: TaxRegime | null;
  tax_class?: TaxClass;
  vkn: string | null;
  terms_version: string | null;
  current_terms: string;
  submitted_at: number | null;
  strikes: number;
  open_claims: number;
  /** What staff asked the applicant to correct, while the application is back with them. */
  review_note?: string | null;
  address?: string | null;
  /** The person's data was erased; the account can't be used until re-registered. */
  erased?: boolean;
  /** True when the agent was erased on request (not banned) and may register again. */
  can_reregister?: boolean;
  /** Things staff asked for that wait for the agent. */
  requests_open?: number;
}

export interface ProfileInput {
  legalName: string;
  city: string;
  phone: string;
  iban: string;
  taxProfile: TaxProfile;
  taxRegime?: TaxRegime | null;
  vkn?: string | null;
  /** T.C. kimlik no: given once; empty afterwards to keep the one on record. */
  tckn?: string | null;
  birthYear?: number | null;
  address?: string | null;
}

/** A new IBAN or way of being paid an active agent asked for; null: that part stays. */
export interface PayoutChange {
  id: string;
  iban: string | null;
  tax_class: TaxClass | null;
  vkn: string | null;
  status: 'pending' | 'approved' | 'rejected' | 'withdrawn';
  /** Staff's reason, when they refused it. */
  note: string | null;
  created_at: number;
  decided_at: number | null;
}

/** A city and district with vehicles open to the agent (core `huntAreas`). */
export interface HuntArea {
  city: string;
  district: string;
  vehicles: number;
}

export interface Hunt {
  vehicle_id: string;
  plate: string;
  make: string;
  model: string;
  year: number | null;
  colour: string | null;
  areas: { district: string; city: string }[];
  earn_kurus: number;
}

export interface Claim {
  id: string;
  vehicle_id: string;
  state: 'searching' | 'reporting';
  claimed_at: number;
  expires_at: number;
}

export interface Place {
  kind: string;
  address: string;
  district: string;
  city: string;
  lat: number | null;
  lng: number | null;
  note: string | null;
  attributes: Record<string, unknown>;
}

export interface ClaimDetails {
  claim: Claim;
  plate: string;
  make: string;
  model: string;
  year: number | null;
  colour: string | null;
  /** What the agent earns for it; absent before core sends it. */
  earn_kurus?: number | null;
  /** The last sighting reported on this claim; absent before core sends it. */
  sighting?: { lat: number; lng: number; accuracy_m: number | null; taken_at: number } | null;
  places: Place[];
}

export type EvidenceKind =
  'scene' | 'police_report' | 'tow_report' | 'yediemin_receipt' | 'yediemin_vehicle';

export interface MyClaim {
  id: string;
  plate: string | null;
  make: string;
  model: string;
  state: 'searching' | 'reporting';
  claimed_at: number;
  expires_at: number;
  closed_at: number | null;
  close_reason: string | null;
  /** Staff's reason, when a reported delivery wasn't accepted. */
  close_note?: string | null;
  evidence: EvidenceKind[];
  under_review: boolean;
  payout_status: string | null;
}

/** One payment's tax document as the agent sees it (no ID number: the agent knows it). */
export interface PayoutDocumentView {
  id: string;
  document_kind: 'gider_pusulasi' | 'e_smm' | 'e_fatura' | null;
  document_no: string | null;
  document_at: number | null;
  gross_kurus: number;
  kdv_kurus: number;
  withholding_bp: number;
  withholding_basis: string | null;
  withholding_kurus: number;
  net_kurus: number;
  status: string;
  delivered_at: number;
  paid_at: number | null;
  plate: string | null;
  agent: { id: string; name: string | null; address: string | null; vkn: string | null };
  id_on_record?: boolean;
  bill_to: { name: string; address: string; taxOffice: string; vkn: string } | null;
}

export interface Earnings {
  payouts: {
    id: string;
    plate: string | null;
    gross_kurus: number;
    withholding_kurus: number;
    /** VAT on the agent's own document (agents registered for VAT). */
    kdv_kurus?: number;
    net_kurus: number;
    status: string;
    created_at: number;
    updated_at: number;
    tax_class?: TaxClass | null;
    withholding_bp?: number;
    withholding_basis?: string | null;
    /** Who issues the document: Emanet (gider pusulası) or the agent (e-Fatura, e-SMM). */
    document_kind?: 'gider_pusulasi' | 'e_smm' | 'e_fatura' | null;
    document_no?: string | null;
    document_at?: number | null;
    /** The bank's reference for the transfer, as Merkez shows it; absent before core has it. */
    bank_ref?: string | null;
  }[];
  pending_kurus: number;
  paid_kurus: number;
  /** Per calendar year of booking: for the agent's own return. */
  years?: {
    year: string;
    payouts: number;
    gross_kurus: number;
    kdv_kurus: number;
    withholding_kurus: number;
    net_kurus: number;
    unregistered_gross_kurus: number;
  }[];
  /** The accountant's yearly warning limit for gider-pusulası payments; 0 when none. */
  unregistered_limit_kurus?: number;
}

export interface Ticket {
  id: string;
  subject: string;
  category: string;
  status: 'open' | 'answered' | 'closed';
  created_at: number;
  updated_at: number;
  closed_at: number | null;
  /** Whether the agent said 2earl's answer helped; absent before core has it. */
  rating?: 'helped' | 'not_helped' | null;
}

export interface TicketMessage {
  id: string;
  author_kind: 'requester' | 'staff' | 'note';
  body: string;
  created_at: number;
  /** Older core versions send none. */
  attachments?: { id: string; name: string; content_type: string; size: number }[];
}

export interface TicketThread {
  ticket: Ticket;
  messages: TicketMessage[];
}

export interface AgreementText {
  title: string;
  intro: string;
  sections: { title: string; paragraphs: string[] }[];
}
export interface AgreementBundle {
  version: string;
  sha256: string;
  agreement: AgreementText;
  notice: AgreementText;
  consent: string;
}
export interface Acceptance {
  version: string;
  sha256: string;
  locale: string;
  accepted_at: number;
  current: boolean;
}
/** The two every applicant gives. */
export const DOCUMENT_KINDS = ['criminal_record', 'population_record'] as const;
/** Everything staff can ask for. */
export const ALL_DOCUMENT_KINDS = [
  'criminal_record',
  'population_record',
  'residence_record',
  'driving_licence',
  'tax_certificate',
  'bank_proof',
  'other',
] as const;
export type DocumentKind = (typeof ALL_DOCUMENT_KINDS)[number];
/** Documents from e-Devlet carry a barcode number. */
export const BARCODED: readonly string[] = [
  'criminal_record',
  'population_record',
  'residence_record',
];

export type InfoSubject =
  'legal_name' | 'id_number' | 'phone' | 'email' | 'address' | 'city' | 'iban' | 'tax' | 'other';

/** One thing staff asked this agent for. */
export interface AgentRequest {
  id: string;
  kind: 'info' | 'document';
  subject: InfoSubject | DocumentKind;
  note: string;
  status: 'open' | 'answered' | 'accepted' | 'cancelled';
  answer: string | null;
  created_at: number;
  due_at: number;
  answered_at: number | null;
}

export interface ErasureRequest {
  id: string;
  status: 'open' | 'done' | 'refused' | 'withdrawn';
  received_at: number;
  due_at: number;
  outcome: string | null;
  closed_at: number | null;
}
export interface ErasureView {
  request: ErasureRequest | null;
  blockers: { open_claims: number; payouts_pending: number; payouts_sent: number };
  answer_days: number;
  archive_years: number;
}
export interface AgentDocument {
  id: string;
  kind: DocumentKind;
  barcode: string;
  uploaded_at: number;
  status: 'uploaded' | 'verified' | 'rejected';
  outcome: string | null;
  note: string | null;
}

export interface FieldApi {
  /** An unexpected error: a route pattern and an error's name, for staff's System page. */
  reportError(event: string, detail: string): Promise<void>;
  /** `asStaff`: the person is 2earl staff (login), who may apply during a preview to test. */
  register(agentId: string, options?: { asStaff?: boolean }): Promise<Result<null>>;
  reregister(agentId: string, options?: { asStaff?: boolean }): Promise<Result<null>>;
  /** Whether register/reregister would take this person now (core §23). */
  takesApplications(options?: { asStaff?: boolean }): Promise<Result<boolean>>;
  /** Whether Emanet is still a preview (emanet-core docs/DESIGN.md §23). */
  status(): Promise<Result<{ preview: boolean; testing: boolean }>>;
  profile(agentId: string): Promise<Result<AgentProfile>>;
  /** Once active, an IBAN or tax detail that differs is refused here: approval_needed. */
  updateProfile(agentId: string, input: ProfileInput): Promise<Result<null>>;
  /** The latest change of IBAN or tax details asked for; null when there was none. */
  payoutChange(agentId: string): Promise<Result<PayoutChange | null>>;
  /** Asks staff for another IBAN or way of being paid; replaces one still waiting. */
  requestPayoutChange(
    agentId: string,
    input: Pick<ProfileInput, 'iban' | 'taxProfile' | 'taxRegime' | 'vkn'>,
  ): Promise<Result<PayoutChange>>;
  withdrawPayoutChange(agentId: string): Promise<Result<null>>;
  requestEmailCode(
    agentId: string,
    input: { email: string; locale: 'tr' | 'en' },
  ): Promise<Result<{ email: string }>>;
  confirmEmailCode(agentId: string, code: string): Promise<Result<{ email: string }>>;
  submit(
    agentId: string,
    termsVersion: string,
    consents?: { agreement: boolean; notice: boolean; consent: boolean },
    locale?: string,
  ): Promise<Result<null>>;
  agreement(locale: 'tr' | 'en'): Promise<Result<AgreementBundle>>;
  acceptance(agentId: string): Promise<Result<Acceptance | null>>;
  documents(agentId: string): Promise<Result<AgentDocument[]>>;
  addDocument(
    agentId: string,
    input: { kind: string; file_ref: string; sha256: string; barcode: string; request_id?: string },
  ): Promise<Result<{ id: string }>>;
  requests(agentId: string): Promise<Result<AgentRequest[]>>;
  /** Where the application stands, step by step (emanet-core src/journey.ts). */
  journey(agentId: string): Promise<Result<AgentJourney>>;
  /** Confirms the proposed call time, or asks for another with when suits them. */
  answerCall(
    agentId: string,
    reply: 'confirmed' | 'another_time',
    note?: string,
  ): Promise<Result<{ reply: 'confirmed' | 'another_time' }>>;
  answerRequest(agentId: string, requestId: string, answer: string): Promise<Result<null>>;
  erasure(agentId: string): Promise<Result<ErasureView>>;
  requestErasure(agentId: string, note: string): Promise<Result<{ id: string; due_at: number }>>;
  withdrawErasure(agentId: string): Promise<Result<null>>;
  hunts(
    agentId: string,
    query: { city?: string; district?: string; limit?: number },
  ): Promise<Result<Hunt[]>>;
  huntAreas(agentId: string): Promise<Result<HuntArea[]>>;
  /** Whether Emanet's emails to the agent are being refused. */
  mailProblem(
    agentId: string,
  ): Promise<Result<{ address: string; code: string; since: number } | null>>;
  claim(agentId: string, vehicleId: string): Promise<Result<Claim>>;
  release(agentId: string, claimId: string): Promise<Result<null>>;
  claimDetails(agentId: string, claimId: string): Promise<Result<ClaimDetails>>;
  sighting(
    agentId: string,
    claimId: string,
    sighting: {
      lat: number;
      lng: number;
      accuracy_m?: number;
      taken_at: number;
      /** When this photo is already the claim's, the sighting is too (repeated: true). */
      photo_sha256?: string;
    },
  ): Promise<Result<Claim & { repeated?: true }>>;
  evidence(
    agentId: string,
    claimId: string,
    evidence: {
      kind: EvidenceKind;
      file_ref: string;
      sha256: string;
      exif_time?: number;
      exif_lat?: number;
      exif_lng?: number;
    },
  ): Promise<Result<{ id: string; repeated?: true }>>;
  myClaims(agentId: string): Promise<Result<MyClaim[]>>;
  earnings(agentId: string): Promise<Result<Earnings>>;
  /** Emanet's details to bill, for the agent's own e-Fatura or e-SMM. */
  payoutDocument(agentId: string, payoutId: string): Promise<Result<PayoutDocumentView>>;
  /** The number and date of the agent's own e-Fatura or e-SMM for a payment. */
  recordPayoutDocument(
    agentId: string,
    payoutId: string,
    input: { number: string; date: string },
  ): Promise<Result<{ document_no: string; document_at: number }>>;
  openTicket(
    agentId: string,
    input: { subject: string; category: string; message: string; attachments?: AttachmentInput[] },
  ): Promise<Result<{ id: string }>>;
  myTickets(agentId: string): Promise<Result<Ticket[]>>;
  /** Three-in-four first-answer time, last `days` days; null until enough answers. */
  supportAnswerTime(): Promise<Result<{ p75: number | null; days: number }>>;
  myTicket(agentId: string, ticketId: string): Promise<Result<TicketThread>>;
  replyTicket(
    agentId: string,
    ticketId: string,
    body: string,
    attachments?: AttachmentInput[],
  ): Promise<Result<null>>;
  ticketAttachment(
    agentId: string,
    ticketId: string,
    attachmentId: string,
  ): Promise<Result<{ file_ref: string; name: string; content_type: string }>>;
  closeTicket(agentId: string, ticketId: string): Promise<Result<null>>;
  rateTicket(agentId: string, ticketId: string, helped: boolean): Promise<Result<null>>;
}

export const core = (env: Env): FieldApi => env.CORE as unknown as FieldApi;

export const JOURNEY_STEPS = [
  'email',
  'details',
  'documents',
  'send',
  'review',
  'call',
  'activate',
] as const;
export type JourneyStepKey = (typeof JOURNEY_STEPS)[number];
export type JourneyPhase =
  | 'email'
  | 'details'
  | 'documents'
  | 'send'
  | 'answer_requests'
  | 'review'
  | 'book_call'
  | 'reply_call'
  | 'make_call'
  | 'rebook_call'
  | 'activate'
  | 'active'
  | 'closed';

export interface AgentJourney {
  steps: { key: JourneyStepKey; owner: 'agent' | 'staff'; state: 'done' | 'now' | 'todo' }[];
  phase: JourneyPhase;
  turn: 'agent' | 'staff' | null;
  call: {
    at: number | null;
    booked_at: number | null;
    reply: 'confirmed' | 'another_time' | null;
    reply_note: string | null;
    replied_at: number | null;
  };
  call_result: 'passed' | 'failed' | 'review' | null;
  requests_open: number;
  requests_answered: number;
}

/**
 * Whether the signed-in person is 2earl staff (owner or admin) in login: they may apply during a
 * preview to test the journey (emanet-core docs/DESIGN.md §23). False if login can't be asked.
 */
export async function isStaffTester(env: Env, userId: string): Promise<boolean> {
  try {
    const directory = (
      env as unknown as { STAFF?: { roleOf?(id: string): Promise<string | null> } }
    ).STAFF;
    if (typeof directory?.roleOf !== 'function') return false;
    const role = await directory.roleOf(userId);
    return role === 'owner' || role === 'admin';
  } catch {
    return false;
  }
}
