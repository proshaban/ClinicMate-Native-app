/** What the backend sends. The source is Backend-CM/src/routes and prisma/schema.prisma. */

export type PatientStatus = "new" | "walked_in" | "followup" | "operating" | "diagnosed" | "referred" | "completed";
export type Relation = "self" | "spouse" | "child" | "parent" | "other";
export type CallType = "inbound_new" | "inbound_followup" | "outbound_new" | "outbound_followup";
export type CallStatus = "ringing" | "in_progress" | "hangup" | "normal_hangup" | "missed" | "no_answer";
export type Quality = "good" | "average" | "poor";

export type Named = { id: string; name: string };

export type Me = Named & {
  email: string;
  role: Named & { isSystem: boolean };
  mustChangePassword: boolean;
  permissions: string[];
  /** Whether the AI takes and makes calls */
  aiEnabled: boolean;
};

export type ClientRef = { id: string; name: string | null; phone: string };
/** With what one should know before calling them. */
export type Reachable = ClientRef & { doNotCall: boolean };
export type Client = ClientRef & { doNotCall: boolean; createdAt: string; updatedAt: string };
export type ClientRow = Client & { patients: (Named & { status: PatientStatus })[] };
export type ClientProfile = Client & { patients: Patient[]; calls: Call[]; summaries: Summary[] };

export type Patient = Named & {
  clientId: string;
  client: ClientRef & { doNotCall: boolean };
  phone: string;
  relation: Relation;
  age: number | null;
  weight: number | null;
  problem: string | null;
  emergencyCase: boolean;
  status: PatientStatus;
  nextDate: string | null;
  nextCallAt: string | null;
  assignedDoctor: (Named & { designation: string; speciality: string }) | null;
  assignedTo: { type: "ai" } | { type: "member"; id: string; name: string };
  createdAt: string;
};
export type PatientProfile = Patient & { summary: Summary[] };

export type Summary = {
  id: string;
  patientId: string | null;
  callId: string | null;
  dateTime: string;
  status: PatientStatus | null;
  title: string;
  details: string;
  source: "ai" | "manual";
  createdBy: Named | null;
};

export type Call = {
  id: string;
  type: CallType;
  status: CallStatus;
  handledBy: "ai" | "member";
  user: Named | null;
  client: Reachable | null;
  patient: Named | null;
  from: string;
  to: string;
  retryCount: number;
  quality: Quality | null;
  callerName: string | null;
  purpose: string | null;
  startedAt: string;
  answeredAt: string | null;
  endedAt: string | null;
  durationSeconds: number | null;
  hasRecording: boolean;
};
export type CallDetail = Call & {
  qualityReason: string | null;
  hangupCause: string | null;
  transcript: { role: "agent" | "caller" | "speaker"; text: string }[] | null;
  summaryState: "pending" | "processing" | "done" | "failed" | "skipped" | null;
  summary: Summary | null;
  phoneNumber: { id: string; number: string; label: string } | null;
};

export type Shift = { weekday: number; start: string; end: string };
export type Doctor = Named & {
  designation: string;
  speciality: string;
  slotMinutes: number;
  active: boolean;
  timings: (Shift & { id: string })[];
};

export type Role = Named & { isSystem: boolean; permissions: string[]; _count: { users: number } };
export type Member = Named & {
  email: string;
  active: boolean;
  mustChangePassword: boolean;
  role: Named & { isSystem: boolean };
  _count: { patients: number };
};

export type Dashboard = {
  clients: number;
  patientsByStatus: Partial<Record<PatientStatus, number>>;
  callsToday: {
    byType: Partial<Record<CallType, number>>;
    byStatus: Partial<Record<CallStatus, number>>;
    live: number;
  };
  missedToday: { id: string; from: string; startedAt: string; client: Reachable | null }[];
  visitsToday: Patient[];
  overdueVisits: number;
  emergencies: Patient[];
};

export type Scenario = { opening: string; instructions: string };
export type AiSettings = {
  clinicName: string;
  agentName: string;
  agentGender: "male" | "female";
  personality: string;
  recordingNotice: boolean;
  scenarios: Record<CallType, Scenario>;
};

export type CallSettings = {
  aiEnabled: boolean;
  businessHours: { open: boolean; start: string; end: string }[];
  outboundWindow: { start: string; end: string };
  outboundDays: number[];
  autoDialerEnabled: boolean;
  retryCount: number;
  retryGapMinutes: number;
  firstCallDelayMinutes: number;
  followupLeadMinutes: number;
  maxConcurrentCalls: number;
  maxCallMinutes: number;
  ringTimeoutSeconds: number;
  ringMemberFirst: boolean;
  memberRingSeconds: number;
  recordingEnabled: boolean;
};
export type Limits = Record<string, [number, number]>;

export type VoiceSettings = {
  stt: {
    model: string;
    languageCode: string;
    mode: string;
    streamType: string;
    threshold: number;
    prefixPaddingMs: number;
    silenceDurationMs: number;
    minSpeechDurationMs: number;
    keyterms: string[];
    prompt: string;
  };
  llm: { model: string; temperature: number; maxTokens: number; reasoningEffort: string };
  tts: {
    model: string;
    speaker: string;
    languageCode: string;
    pace: number;
    pitch: number;
    loudness: number;
    temperature: number;
    minBufferSize: number;
    maxChunkLength: number;
    enablePreprocessing: boolean;
  };
};
export type VoiceOptions = {
  stt: { models: string[]; languages: string[]; modes: string[]; streamTypes: string[]; limits: Limits };
  llm: { models: string[]; reasoningEfforts: string[]; minTokensWithReasoning: number; limits: Limits };
  tts: { models: string[]; languages: string[]; voices: Record<string, string[]>; limits: Limits };
  defaults: VoiceSettings;
};

export type PhoneNumber = {
  id: string;
  number: string;
  label: string;
  active: boolean;
  prompt: string | null;
  settings: { [K in keyof VoiceSettings]?: Partial<VoiceSettings[K]> } | null;
};
export type Keys = Record<"sarvamApiKey" | "plivoAuthId" | "plivoAuthToken", { set: boolean; last4?: string }>;
