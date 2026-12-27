import { apiClient } from "@/services/apiClient";
import type {
  AgentRun,
  AuthUser,
  Claim,
  ClaimDetailResponse,
  ClaimTask,
  DashboardSummary,
  Farm,
  Policy,
  Profile,
  RejectionAnalysis,
  Reminder,
  WeatherResult,
  WorkflowRunResponse,
} from "@/types/domain";

export const claimApi = {
  // Auth
  async register(data: {
    full_name: string;
    email: string;
    password: string;
    preferred_language: "en" | "hi";
  }) {
    const res = await apiClient.post<{ access_token: string; user: AuthUser }>("/auth/register", data);
    return res.data;
  },
  async login(data: { email: string; password: string }) {
    const res = await apiClient.post<{ access_token: string; user: AuthUser }>("/auth/login", data);
    return res.data;
  },
  async demoLogin() {
    const res = await apiClient.post<{ access_token: string; user: AuthUser }>("/auth/demo-login");
    return res.data;
  },
  async me() {
    const res = await apiClient.get<AuthUser>("/auth/me");
    return res.data;
  },

  // Dashboard & Profile
  async dashboard() {
    const res = await apiClient.get<DashboardSummary>("/dashboard/summary");
    return res.data;
  },
  async updateProfile(data: Partial<Profile>) {
    const res = await apiClient.put<Profile>("/profile", data);
    return res.data;
  },

  // Farms
  async listFarms() {
    const res = await apiClient.get<Farm[]>("/farms");
    return res.data;
  },
  async createFarm(data: Omit<Farm, "id" | "farmer_id">) {
    const res = await apiClient.post<Farm>("/farms", data);
    return res.data;
  },
  async deleteFarm(id: string) {
    await apiClient.delete(`/farms/${id}`);
  },

  // Policies
  async listPolicies() {
    const res = await apiClient.get<Policy[]>("/policies");
    return res.data;
  },
  async createPolicy(data: Record<string, unknown>) {
    const res = await apiClient.post<Policy>("/policies", data);
    return res.data;
  },

  // Claims
  async listClaims() {
    const res = await apiClient.get<Claim[]>("/claims");
    return res.data;
  },
  async createClaim(data: Record<string, unknown>) {
    const res = await apiClient.post<Claim>("/claims", data);
    return res.data;
  },
  async getClaimDetail(id: string) {
    const res = await apiClient.get<ClaimDetailResponse>(`/claims/${id}`);
    return res.data;
  },
  async transitionClaim(id: string, data: { target_status: string; confirmation_ref?: string; reason?: string }) {
    const res = await apiClient.post<Claim>(`/claims/${id}/transition`, data);
    return res.data;
  },
  async updateClaim(id: string, data: Record<string, unknown>) {
    const res = await apiClient.patch<Claim>(`/claims/${id}`, data);
    return res.data;
  },
  async downloadReportPdf(id: string, claimRef: string) {
    const res = await apiClient.get(`/claims/${id}/report.pdf`, { responseType: "blob" });
    const url = window.URL.createObjectURL(new Blob([res.data], { type: "application/pdf" }));
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", `ClaimSaathi_Report_${claimRef}.pdf`);
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  },
  async approveClaim(id: string) {
    const res = await apiClient.post<Claim>(`/claims/${id}/approve`);
    return res.data;
  },

  // Documents
  async uploadDocument(
    file: File,
    claimId?: string,
    documentTypeOverride?: string,
    meta?: {
      description?: string;
      gps_latitude?: number | null;
      gps_longitude?: number | null;
      gps_accuracy_m?: number | null;
      gps_consent?: boolean;
    },
  ) {
    const form = new FormData();
    form.append("file", file);
    if (claimId) form.append("claim_id", claimId);
    if (documentTypeOverride) form.append("document_type_override", documentTypeOverride);
    if (meta?.description) form.append("description", meta.description);
    if (meta?.gps_consent && meta.gps_latitude != null && meta.gps_longitude != null) {
      form.append("gps_consent", "true");
      form.append("gps_latitude", String(meta.gps_latitude));
      form.append("gps_longitude", String(meta.gps_longitude));
      if (meta.gps_accuracy_m != null) form.append("gps_accuracy_m", String(meta.gps_accuracy_m));
    }
    const res = await apiClient.post("/documents/upload", form, {
      headers: { "Content-Type": "multipart/form-data" },
    });
    return res.data;
  },
  async updateDocument(id: string, data: { description?: string; document_type?: string }) {
    const res = await apiClient.patch(`/documents/${id}`, data);
    return res.data;
  },
  async deleteDocument(id: string) {
    await apiClient.delete(`/documents/${id}`);
  },
  async analyzePhoto(id: string) {
    const res = await apiClient.post<{
      document_id: string;
      filename: string;
      model: string;
      observation: string;
      disclaimer: string;
    }>(`/documents/${id}/analyze-photo`);
    return res.data;
  },

  // Multi-agent & Intelligence
  async runAgentWorkflow(claimId: string, objective: string) {
    const res = await apiClient.post<WorkflowRunResponse>("/agents/run", {
      claim_id: claimId,
      objective,
    });
    return res.data;
  },
  async listAgentRuns(claimId: string) {
    const res = await apiClient.get<AgentRun[]>(`/claims/${claimId}/agent-runs`);
    return res.data;
  },
  async listRecentAgentRuns() {
    const res = await apiClient.get<AgentRun[]>("/agent-runs/recent");
    return res.data;
  },
  async verifyClaim(claimId: string) {
    const res = await apiClient.post(`/claims/${claimId}/verify`);
    return res.data;
  },
  async checkWeather(claimId: string) {
    const res = await apiClient.get<WeatherResult>(`/claims/${claimId}/weather`);
    return res.data;
  },
  async analyzeRejection(claimId: string) {
    const res = await apiClient.post<RejectionAnalysis>(`/claims/${claimId}/rejection-analysis`);
    return res.data;
  },
  async listRejectionAnalyses(claimId: string) {
    const res = await apiClient.get<RejectionAnalysis[]>(`/claims/${claimId}/rejection-analysis`);
    return res.data;
  },
  async assistantHistory() {
    const res = await apiClient.get<
      Array<{ id: string; claim_id: string | null; role: "user" | "assistant"; content: string; meta: string | null; created_at: string }>
    >("/assistant/history");
    return res.data;
  },
  async assistantChat(data: { message: string; claim_id?: string | null; language: "en" | "hi" }) {
    const res = await apiClient.post<{
      reply: string;
      provider: string;
      workflow_triggered: boolean;
      workflow: WorkflowRunResponse | null;
      error?: string;
    }>("/assistant/chat", data);
    return res.data;
  },

  // Tasks & Reminders
  async listTasks() {
    const res = await apiClient.get<ClaimTask[]>("/tasks");
    return res.data;
  },
  async updateTask(id: string, status: ClaimTask["status"]) {
    const res = await apiClient.patch<ClaimTask>(`/tasks/${id}`, { status });
    return res.data;
  },
  async listReminders() {
    const res = await apiClient.get<Reminder[]>("/reminders");
    return res.data;
  },
  async updateReminder(id: string, is_acknowledged: boolean) {
    const res = await apiClient.patch<Reminder>(`/reminders/${id}`, { is_acknowledged });
    return res.data;
  },
  async createReminder(data: { claim_id: string; title: string; message?: string; remind_at: string; source_clause?: string }) {
    const res = await apiClient.post<Reminder>("/reminders", data);
    return res.data;
  },
};
