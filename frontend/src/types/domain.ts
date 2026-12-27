export interface Profile {
  id: string;
  full_name: string;
  preferred_language: "en" | "hi";
  phone_number: string | null;
  state: string | null;
  district: string | null;
  village: string | null;
  onboarding_completed: number;
  notification_consent?: number;
}

export interface AuthUser {
  id: string;
  email: string;
  is_demo: boolean;
  profile: Profile | null;
}

export interface Farm {
  id: string;
  farmer_id: string;
  farm_name: string;
  survey_or_khasra_number: string | null;
  state: string;
  district: string;
  tehsil_or_block: string | null;
  village: string | null;
  area_hectares: number;
  irrigation_type: string | null;
}

export interface Policy {
  id: string;
  farmer_id: string;
  policy_number: string | null;
  scheme_name: string;
  insurer_name: string | null;
  season: string | null;
  crop_name: string | null;
  state: string | null;
  district: string | null;
  coverage_start_date: string | null;
  coverage_end_date: string | null;
  sum_insured_inr: number | null;
  extracted_conditions: {
    coverage_risks?: string[];
    exclusions?: string[];
    intimation_window_hours?: number;
    deadline_clause_ref?: string;
    required_documents?: string[];
    is_demo?: boolean;
  };
}

export interface Claim {
  id: string;
  farmer_id: string;
  farm_id: string | null;
  policy_id: string | null;
  claim_reference: string;
  crop_name: string;
  damage_cause: string;
  damage_date: string | null;
  incident_time?: string | null;
  crop_season?: string | null;
  cultivation_details?: string | null;
  loss_category?: string | null;
  official_submission_date?: string | null;
  follow_up_notes?: string | null;
  reported_date: string;
  description: string | null;
  affected_area_hectares: number | null;
  status: string;
  eligibility_status: string | null;
  readiness_score: number | null;
  claim_draft: string | null;
  is_demo_data: number;
  farmer_approved_at: string | null;
  submitted_confirmation_ref: string | null;
  farm_name?: string | null;
  scheme_name?: string | null;
  policy_number?: string | null;
  created_at: string;
  updated_at: string;
}

export interface ClaimDocument {
  id: string;
  claim_id: string | null;
  original_filename: string;
  mime_type: string;
  file_size_bytes: number;
  document_type: string;
  extraction_status: string;
  extraction_method: string | null;
  extraction_confidence: number | null;
  description?: string | null;
  gps_latitude?: number | null;
  gps_longitude?: number | null;
  gps_consent?: number;
  is_duplicate?: number;
  created_at: string;
}

export interface EvidenceItem {
  id: string;
  claim_id: string;
  document_id: string | null;
  fact_key: string;
  fact_value: string;
  source_page: number | null;
  extraction_method: string | null;
  confidence: number | null;
  verification_status: "VERIFIED" | "CORROBORATED" | "UNVERIFIED" | "CONTRADICTED" | "MISSING";
  notes: string | null;
  extracted_at: string;
}

export interface ClaimTask {
  id: string;
  claim_id: string;
  title: string;
  description: string | null;
  priority: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  status: "OPEN" | "IN_PROGRESS" | "DONE" | "DISMISSED";
  due_date: string | null;
  created_by_agent: string | null;
  claim_reference?: string;
  crop_name?: string;
  created_at: string;
}

export interface Reminder {
  id: string;
  claim_id: string;
  title: string;
  message: string | null;
  remind_at: string;
  source_clause: string | null;
  is_acknowledged: number;
  claim_reference?: string;
  crop_name?: string;
}

export interface AgentRun {
  id: string;
  claim_id: string;
  agent_name: string;
  input_summary: string;
  selected_tool: string | null;
  tool_arguments: Record<string, unknown>;
  tool_result: Record<string, unknown> | null;
  execution_status: string;
  error_information: string | null;
  claim_reference?: string;
  crop_name?: string;
  created_at: string;
}

export interface DashboardSummary {
  total_claims: number;
  action_required_count: number;
  ready_for_review_count: number;
  rejected_count: number;
  farms_count: number;
  documents_count: number;
  missing_documents_count: number;
  avg_readiness_score: number;
  open_tasks: ClaimTask[];
  upcoming_reminders: Reminder[];
  recent_claims: Claim[];
  recent_agent_activity: AgentRun[];
  is_demo_account: boolean;
}

export interface ClaimDetailResponse {
  claim: Claim;
  farm: Farm | null;
  policy: Policy | null;
  documents: ClaimDocument[];
  evidence_items: EvidenceItem[];
  tasks: ClaimTask[];
  reminders: Reminder[];
  audit_events: Array<{
    id: string;
    actor_type: string;
    event_type: string;
    from_status: string | null;
    to_status: string | null;
    detail: string;
    created_at: string;
  }>;
  timeline: Array<{
    timestamp: string;
    category: string;
    title: string;
    detail: string;
  }>;
  scheme_guide: {
    code: string;
    name: string;
    official_portal: string;
    helpline: string;
    app_name: string;
    summary_en: string;
    summary_hi: string;
    steps_en: string[];
    steps_hi: string[];
    match_confidence: string;
    loss_category: string;
    loss_category_info: {
      label_en: string;
      label_hi: string;
      typical_note_en: string;
      typical_note_hi: string;
    };
  };
  intimation_letter: string;
  reconciliation: {
    documents_scanned: number;
    structured_docs_parsed: number;
    match_count: number;
    mismatch_count: number;
    warning_count: number;
    rows: Array<{
      field: string;
      key: string;
      status: "MATCH" | "MISMATCH" | "WARNING" | "MISSING";
      claim_value: string;
      sources: Array<{ source: string; doc_type: string; value: string }>;
      note: string;
    }>;
    warnings: Array<{ severity: string; title: string; detail: string }>;
    portal_autofill_fields: Array<{ label: string; value: string }>;
  };
  intelligence: {
    gaps: {
      total_requirements: number;
      completed_requirements: number;
      missing_count: number;
      present_items: Array<{ requirement: string; label: string; status: string }>;
      missing_items: Array<{ requirement: string; label: string; reason: string; priority: string }>;
      summary: string;
    };
    contradictions: {
      contradiction_count: number;
      contradictions: Array<{ field: string; severity: string; message: string; sources: string[] }>;
      corroborated: Array<{ field: string; message: string }>;
      summary: string;
    };
    deadline: {
      status: string;
      urgency?: string;
      intimation_window_hours: number | null;
      deadline_date: string | null;
      days_remaining?: number | null;
      hours_remaining?: number | null;
      is_overdue: boolean | null;
      source_clause: string | null;
      next_action?: string;
      summary: string;
    };
    eligibility: {
      outcome: string;
      findings: Array<{ check: string; result: string; basis: string }>;
      summary: string;
      disclaimer: string;
    };
    readiness: {
      readiness_score: number;
      completeness_points: number;
      verification_points: number;
      contradiction_penalty: number;
      label: string;
      disclaimer: string;
    };
  };
}

export interface RejectionAnalysis {
  id: string;
  claim_id: string;
  extracted_reasons: string[];
  referenced_clauses: string[];
  factual_inconsistencies: string[];
  missing_evidence: string[];
  grievance_draft: string;
  appeal_draft: string;
  created_at: string;
}

export interface WeatherResult {
  provider: string;
  status: string;
  corroborates_event: boolean | null;
  precipitation_mm?: number | null;
  max_wind_kmh?: number | null;
  max_temp_c?: number | null;
  location?: string;
  date?: string;
  series?: Array<{
    date: string;
    precipitation_mm: number;
    max_wind_kmh: number;
    max_temp_c: number;
    is_incident_date: boolean;
  }>;
  summary: string;
  disclaimer: string;
}

export interface WorkflowRunResponse {
  workflow_state_id: string;
  status: string;
  intent: string;
  language: string;
  steps_executed: number;
  plan: Array<{ agent: string; title: string; tool: string }>;
  missing_count: number;
  summary: string;
}
