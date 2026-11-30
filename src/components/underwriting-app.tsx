"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ChangeEvent,
  type FormEvent,
  type ReactNode,
} from "react";

type Role = "ADMIN" | "UNDERWRITER" | "AUDITOR";
type SessionUser = { username: string; role: Role };
type CaseState =
  | "DRAFT"
  | "EVIDENCE_UPLOADED"
  | "CONFIRMED"
  | "EVALUATED"
  | "FINALIZED";
type CaseRecord = {
  case_id: string;
  applicant_id: string;
  created_by: string;
  created_at: string;
  updated_at: string;
  state: CaseState;
  active_snapshot_id: string | null;
  final_decision_id: string | null;
};
type Candidate = {
  value?: number | string | null;
  currency?: string | null;
  period?: string | null;
  confidence?: number | null;
  page_number?: number | null;
  evidence?: string | null;
};
type DocumentRecord = {
  document_id: string;
  filename: string;
  content_type: string;
  extracted_at: string;
  expires_at: string;
  status: string;
  candidates?: Record<string, Candidate | string | null>;
};
type DecisionRecord = {
  decision_id: string;
  decided_at: string;
  decided_by: string;
  decision_rule: string;
  decision_reasons: string[];
  memo?: {
    application_id?: string;
    decision?: string;
    approved_loan_amount?: number | string;
  };
  llm_advisory?: {
    status?: string;
    suggested_decision?: string;
    risk_factors?: string[];
    detail?: string | null;
  } | null;
};
type DecisionPage = {
  items: DecisionRecord[];
  total: number;
};
type BackendStatus = {
  online: boolean;
  ready: boolean;
  environment?: string;
  independentVerification?: string;
  detail?: string | null;
};

const CASES_KEY = "aegis.caseIds.v1";

function storedCaseIds(username: string) {
  try {
    const saved = localStorage.getItem(`${CASES_KEY}:${username}`);
    const parsed: unknown = saved ? JSON.parse(saved) : [];
    if (!Array.isArray(parsed)) return { ids: [], error: Boolean(saved) };
    return {
      ids: parsed.filter((id): id is string => typeof id === "string"),
      error: false,
    };
  } catch {
    return { ids: [], error: true };
  }
}

function errorDetail(payload: unknown, fallback: string) {
  if (!payload || typeof payload !== "object" || !("detail" in payload)) {
    return fallback;
  }
  const detail = payload.detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    return detail
      .map((item) => {
        if (!item || typeof item !== "object") return "";
        const row = item as { loc?: unknown; msg?: unknown };
        const field = Array.isArray(row.loc)
          ? row.loc.filter((part) => typeof part === "string").join(".")
          : "";
        return [field, typeof row.msg === "string" ? row.msg : ""]
          .filter(Boolean)
          .join(": ");
      })
      .filter(Boolean)
      .join("; ");
  }
  return fallback;
}

async function backendApi<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api/backend${path}`, {
    ...init,
    cache: "no-store",
  });
  const type = response.headers.get("content-type") ?? "";
  const payload: unknown = type.includes("application/json")
    ? await response.json().catch(() => null)
    : null;
  if (!response.ok) {
    throw new Error(errorDetail(payload, `Backend request failed (${response.status}).`));
  }
  return payload as T;
}

function formatDate(value: string) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      }).format(date);
}

function formatMoney(value: number | string | null | undefined) {
  if (value === null || value === undefined || value === "") return "—";
  const amount = Number(value);
  if (!Number.isFinite(amount)) return "n/a";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount);
}

function Icon({
  name,
  size = 18,
}: {
  name: string;
  size?: number;
}) {
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.7,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true as const,
  };
  const paths: Record<string, ReactNode> = {
    grid: <><rect x="3.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="3.5" y="13.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="13.5" width="7" height="7" rx="1.5" /></>,
    file: <><path d="M13.5 3.5H6.8a1.8 1.8 0 0 0-1.8 1.8v13.4a1.8 1.8 0 0 0 1.8 1.8h10.4a1.8 1.8 0 0 0 1.8-1.8V9z" /><path d="M13 3.8V9h5.2M8.5 13h7M8.5 16.5h7" /></>,
    scale: <><path d="M12 3v18M5 6h14M7 6l-4 7h8zM17 6l-4 7h8zM8 21h8" /></>,
    search: <><circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 4.5 4.5" /></>,
    plus: <><path d="M12 5v14M5 12h14" /></>,
    arrow: <><path d="M5 12h14M13 6l6 6-6 6" /></>,
    chevron: <path d="m9 18 6-6-6-6" />,
    close: <><path d="m6 6 12 12M18 6 6 18" /></>,
    upload: <><path d="M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5" /><path d="M4.5 15.5v3A1.5 1.5 0 0 0 6 20h12a1.5 1.5 0 0 0 1.5-1.5v-3" /></>,
    lock: <><rect x="4.5" y="10" width="15" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3" /></>,
    check: <path d="m5 12 4.5 4.5L19 7" />,
    alert: <><path d="M12 3.5 21 20H3z" /><path d="M12 9v4.5M12 17.2v.1" /></>,
    clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.5 2" /></>,
    refresh: <><path d="M20 7v5h-5M4 17v-5h5" /><path d="M5.5 9A7 7 0 0 1 18 6l2 2M4 16l2 2a7 7 0 0 0 12.5-3" /></>,
    eye: <><path d="M2.5 12s3.2-6 9.5-6 9.5 6 9.5 6-3.2 6-9.5 6-9.5-6-9.5-6z" /><circle cx="12" cy="12" r="2.5" /></>,
    log: <><path d="M5 4h14v16H5zM8 8h8M8 12h8M8 16h5" /></>,
    logout: <><path d="M10 5H5v14h5M14 8l4 4-4 4M8 12h10" /></>,
    shield: <><path d="M12 3 20 6v5c0 5-3.4 8.4-8 10-4.6-1.6-8-5-8-10V6z" /><path d="m9 12 2 2 4-4" /></>,
    menu: <><path d="M4 6h16M4 12h16M4 18h16" /></>,
    trash: <><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></>,
  };
  return <svg {...common}>{paths[name] ?? paths.grid}</svg>;
}

function StateBadge({ state }: { state: CaseState }) {
  const labels: Record<CaseState, string> = {
    DRAFT: "Draft",
    EVIDENCE_UPLOADED: "Evidence uploaded",
    CONFIRMED: "Confirmed",
    EVALUATED: "Evaluated",
    FINALIZED: "Finalized",
  };
  return <span className={`state-badge state-${state.toLowerCase()}`}>{labels[state]}</span>;
}

function initials(name: string) {
  return name
    .split(/[ ._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join("");
}

export default function UnderwritingApp() {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [loginName, setLoginName] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [loginBusy, setLoginBusy] = useState(false);
  const [status, setStatus] = useState<BackendStatus | null>(null);
  const [cases, setCases] = useState<CaseRecord[]>([]);
  const [decisions, setDecisions] = useState<DecisionRecord[]>([]);
  const [decisionTotal, setDecisionTotal] = useState(0);
  const [selectedDecision, setSelectedDecision] = useState<DecisionRecord | null>(null);
  const [decisionError, setDecisionError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [loadingData, setLoadingData] = useState(false);
  const [activeNav, setActiveNav] = useState("Overview");
  const [search, setSearch] = useState("");
  const [selectedCase, setSelectedCase] = useState<CaseRecord | null>(null);
  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [documentsError, setDocumentsError] = useState("");
  const [documentsBusy, setDocumentsBusy] = useState(false);
  const [uploadBusy, setUploadBusy] = useState(false);
  const [confirmJson, setConfirmJson] = useState("");
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [confirmError, setConfirmError] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [applicantId, setApplicantId] = useState("");
  const [createBusy, setCreateBusy] = useState(false);
  const [createError, setCreateError] = useState("");
  const [manualCaseId, setManualCaseId] = useState("");
  const [notice, setNotice] = useState("");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const canWrite = user?.role === "ADMIN" || user?.role === "UNDERWRITER";

  const loadWorkspace = useCallback(async (currentUser: SessionUser) => {
    setLoadingData(true);
    setLoadError("");
    const savedCases = storedCaseIds(currentUser.username);
    const validIds = savedCases.ids;
    if (savedCases.error) {
      setLoadError("Saved case IDs could not be read from this browser.");
    }
    const [caseResults, decisionResult] = await Promise.all([
      Promise.all(
        validIds.map(async (id) => {
          try {
            return await backendApi<CaseRecord>(`/cases/${encodeURIComponent(id)}`);
          } catch (error) {
            setLoadError(
              error instanceof Error
                ? `Could not load saved case ${id}: ${error.message}`
                : `Could not load saved case ${id}.`,
            );
            return null;
          }
        }),
      ),
      backendApi<DecisionPage>("/decisions?limit=100&offset=0").catch((error: unknown) => {
        setLoadError(error instanceof Error ? error.message : "Could not load decisions.");
        return null;
      }),
    ]);
    setCases(
      caseResults
        .filter((record): record is CaseRecord => record !== null)
        .sort((a, b) => b.updated_at.localeCompare(a.updated_at)),
    );
    if (decisionResult) {
      setDecisions(decisionResult.items ?? []);
      setDecisionTotal(decisionResult.total ?? 0);
    }
    setLoadingData(false);
  }, []);

  const refreshStatus = useCallback(async () => {
    const response = await fetch("/api/status", { cache: "no-store" });
    const value = (await response.json().catch(() => null)) as BackendStatus | null;
    setStatus(value);
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch("/api/auth/me", { cache: "no-store" }),
      fetch("/api/status", { cache: "no-store" }),
    ])
      .then(async ([sessionResponse, statusResponse]) => {
        const sessionPayload = await sessionResponse.json().catch(() => null);
        const statusPayload = await statusResponse.json().catch(() => null);
        if (!active) return;
        setStatus(statusPayload as BackendStatus | null);
        if (sessionResponse.ok && sessionPayload?.user) {
          setUser(sessionPayload.user as SessionUser);
          await loadWorkspace(sessionPayload.user as SessionUser);
        }
      })
      .catch(() => {
        if (active) setStatus({ online: false, ready: false });
      })
      .finally(() => {
        if (active) setCheckingAuth(false);
      });
    return () => {
      active = false;
    };
  }, [loadWorkspace]);

  useEffect(() => {
    if (!createOpen && !selectedCase && !selectedDecision) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setCreateOpen(false);
        setSelectedCase(null);
        setSelectedDecision(null);
      }
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [createOpen, selectedCase, selectedDecision]);

  const refreshWorkspace = async () => {
    if (user) await loadWorkspace(user);
    await refreshStatus();
  };

  const filteredCases = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return cases;
    return cases.filter(
      (record) =>
        record.applicant_id.toLowerCase().includes(term) ||
        record.case_id.toLowerCase().includes(term) ||
        record.state.toLowerCase().includes(term),
    );
  }, [cases, search]);

  const openCase = async (record: CaseRecord) => {
    setSelectedCase(record);
    setDocuments([]);
    setDocumentsError("");
    setConfirmError("");
    setConfirmJson("");
    setDocumentsBusy(true);
    try {
      const [currentRecord, result] = await Promise.all([
        backendApi<CaseRecord>(`/cases/${encodeURIComponent(record.case_id)}`),
        backendApi<DocumentRecord[]>(`/cases/${encodeURIComponent(record.case_id)}/documents`),
      ]);
      setSelectedCase(currentRecord);
      setCases((current) =>
        current.map((item) => item.case_id === currentRecord.case_id ? currentRecord : item),
      );
      setDocuments(result);
    } catch (error) {
      setDocumentsError(error instanceof Error ? error.message : "Could not load evidence.");
    } finally {
      setDocumentsBusy(false);
    }
  };

  const rememberCase = (id: string, currentUser: SessionUser) => {
    const key = `${CASES_KEY}:${currentUser.username}`;
    const ids = storedCaseIds(currentUser.username).ids;
    try {
      localStorage.setItem(key, JSON.stringify([id, ...ids.filter((value) => value !== id)]));
      return true;
    } catch {
      return false;
    }
  };

  const submitLogin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLoginBusy(true);
    setLoginError("");
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: loginName, password: loginPassword }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(errorDetail(payload, "Sign-in failed."));
      const signedInUser = payload.user as SessionUser;
      setUser(signedInUser);
      setLoginPassword("");
      await loadWorkspace(signedInUser);
    } catch (error) {
      setLoginError(error instanceof Error ? error.message : "Sign-in failed.");
    } finally {
      setLoginBusy(false);
    }
  };

  const signOut = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    setCases([]);
    setDecisions([]);
    setDecisionTotal(0);
    setSelectedCase(null);
    setSelectedDecision(null);
    setActiveNav("Overview");
  };

  const createCase = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!user || !canWrite) return;
    const applicantReference = applicantId.trim();
    if (!/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$/.test(applicantReference)) {
      setCreateError("Use 1–64 letters, numbers, underscores, dots, colons or hyphens; start with a letter or number.");
      return;
    }
    setCreateBusy(true);
    setCreateError("");
    try {
      const record = await backendApi<CaseRecord>("/cases", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ applicant_id: applicantReference }),
      });
      const saved = rememberCase(record.case_id, user);
      setCreateOpen(false);
      setApplicantId("");
      await loadWorkspace(user);
      await openCase(record);
      if (!saved) {
        setLoadError(`Case ${record.case_id} was created, but this browser could not save its ID. Reopen it with the case ID field.`);
      }
    } catch (error) {
      setCreateError(error instanceof Error ? error.message : "Could not create case.");
    } finally {
      setCreateBusy(false);
    }
  };

  const addExistingCase = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!user) return;
    const id = manualCaseId.trim();
    if (!id) return;
    setLoadError("");
    try {
      const record = await backendApi<CaseRecord>(`/cases/${encodeURIComponent(id)}`);
      const saved = rememberCase(record.case_id, user);
      setManualCaseId("");
      await loadWorkspace(user);
      if (saved) {
        setNotice("Case added to this workspace.");
        window.setTimeout(() => setNotice(""), 3200);
      } else {
        setLoadError(`Case ${record.case_id} opened, but this browser could not save its ID.`);
      }
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Could not open this case.");
    }
  };

  const uploadDocument = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file || !selectedCase) return;
    event.target.value = "";
    if (file.size > 10 * 1024 * 1024) {
      setDocumentsError("Files must be 10 MB or smaller.");
      return;
    }
    setUploadBusy(true);
    setDocumentsError("");
    const form = new FormData();
    form.append("file", file);
    try {
      const result = await backendApi<DocumentRecord>(
        `/cases/${encodeURIComponent(selectedCase.case_id)}/documents`,
        { method: "POST", body: form },
      );
      setDocuments((current) => [result, ...current.filter((doc) => doc.document_id !== result.document_id)]);
      await reloadSelectedCase(selectedCase.case_id);
      setNotice("Evidence uploaded. Extracted values are unverified candidates.");
      window.setTimeout(() => setNotice(""), 4200);
    } catch (error) {
      setDocumentsError(error instanceof Error ? error.message : "Upload failed.");
    } finally {
      setUploadBusy(false);
    }
  };

  const reloadSelectedCase = async (caseId: string) => {
    const [record, docs] = await Promise.all([
      backendApi<CaseRecord>(`/cases/${encodeURIComponent(caseId)}`),
      backendApi<DocumentRecord[]>(`/cases/${encodeURIComponent(caseId)}/documents`),
    ]);
    setSelectedCase(record);
    setDocuments(docs);
    if (user) await loadWorkspace(user);
  };

  const openOriginal = async (documentId: string) => {
    if (!selectedCase) return;
    setDocumentsError("");
    try {
      const response = await fetch(
        `/api/backend/cases/${encodeURIComponent(selectedCase.case_id)}/documents/${encodeURIComponent(documentId)}/content`,
        { cache: "no-store" },
      );
      if (!response.ok) {
        const payload = await response.json().catch(() => null);
        throw new Error(errorDetail(payload, `Could not open original (${response.status}).`));
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (error) {
      setDocumentsError(error instanceof Error ? error.message : "Could not open original.");
    }
  };

  const unlinkDocument = async (documentId: string) => {
    if (!selectedCase || !window.confirm("Unlink this document from the case?")) return;
    setDocumentsError("");
    try {
      await backendApi<CaseRecord>(
        `/cases/${encodeURIComponent(selectedCase.case_id)}/documents/${encodeURIComponent(documentId)}`,
        { method: "DELETE" },
      );
      await reloadSelectedCase(selectedCase.case_id);
    } catch (error) {
      setDocumentsError(error instanceof Error ? error.message : "Could not unlink evidence.");
    }
  };

  const submitConfirmation = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedCase || !canWrite) return;
    let body: unknown;
    try {
      body = JSON.parse(confirmJson);
    } catch {
      setConfirmError("Enter a valid JSON confirmation request.");
      return;
    }
    if (!body || typeof body !== "object" || Array.isArray(body) || !("application" in body) || !("income_evidence" in body)) {
      setConfirmError("The request must include application and income_evidence from reviewed source documents.");
      return;
    }
    setConfirmBusy(true);
    setConfirmError("");
    try {
      await backendApi(
        `/cases/${encodeURIComponent(selectedCase.case_id)}/confirm`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
      );
      await reloadSelectedCase(selectedCase.case_id);
      setConfirmJson("");
      setNotice("Evidence confirmed by the backend policy. Evaluation remains unavailable.");
      window.setTimeout(() => setNotice(""), 4500);
    } catch (error) {
      setConfirmError(error instanceof Error ? error.message : "Could not confirm evidence.");
    } finally {
      setConfirmBusy(false);
    }
  };

  const reopenCase = async () => {
    if (!selectedCase) return;
    setDocumentsError("");
    try {
      await backendApi(
        `/cases/${encodeURIComponent(selectedCase.case_id)}/reopen`,
        { method: "POST" },
      );
      await reloadSelectedCase(selectedCase.case_id);
    } catch (error) {
      setDocumentsError(error instanceof Error ? error.message : "Could not reopen case.");
    }
  };

  const openDecision = async (decisionId: string) => {
    setDecisionError("");
    try {
      const record = await backendApi<DecisionRecord>(
        `/decisions/${encodeURIComponent(decisionId)}`,
      );
      setSelectedDecision(record);
    } catch (error) {
      setDecisionError(error instanceof Error ? error.message : "Could not load decision details.");
    }
  };

  const navTo = (item: string) => {
    setActiveNav(item);
    setMobileNavOpen(false);
    setSelectedCase(null);
  };

  if (checkingAuth) {
    return <main className="boot-screen"><div className="brand-mark">A</div><span>Opening secure workspace…</span></main>;
  }

  if (!user) {
    return (
      <main className="login-shell">
        <div className="login-visual">
          <div className="login-brand"><span className="brand-mark">A</span><span>AEGIS<span className="brand-light"> / UNDERWRITE</span></span></div>
          <div className="login-message">
            <div className="eyebrow light-eyebrow"><span className="eyebrow-line" /> TRUSTED CASE REVIEW</div>
            <h1>Clarity for<br />every decision.</h1>
            <p>A considered workspace for reviewing applications, source evidence and risk — with a clear view of what has and has not been verified.</p>
            <div className="login-art" aria-hidden="true">
              <div className="art-ring ring-one" /><div className="art-ring ring-two" />
              <div className="art-center"><Icon name="shield" size={38} /></div>
              <span className="art-dot dot-one" /><span className="art-dot dot-two" /><span className="art-dot dot-three" />
            </div>
          </div>
          <div className="login-foot">PRIVATE WORKSPACE <span>•</span> SECURE ACCESS</div>
        </div>
        <div className="login-panel">
          <div className="login-panel-inner">
            <div className="mobile-login-brand"><span className="brand-mark">A</span><span>AEGIS <span className="brand-light">/ UNDERWRITE</span></span></div>
            <div className="eyebrow"><span className="eyebrow-line" /> WORKSPACE SIGN IN</div>
            <h2>Welcome back</h2>
            <p className="form-subtitle">Use your assigned workspace credentials to continue.</p>
            <form className="login-form" onSubmit={submitLogin}>
              <label htmlFor="login-user">Username</label>
              <input id="login-user" autoComplete="username" value={loginName} onChange={(event) => setLoginName(event.target.value)} required placeholder="Enter your username" />
              <label htmlFor="login-password">Password</label>
              <input id="login-password" type="password" autoComplete="current-password" value={loginPassword} onChange={(event) => setLoginPassword(event.target.value)} required placeholder="Enter your password" />
              {loginError && <p className="form-error" role="alert">{loginError}</p>}
              <button className="button button-primary login-submit" disabled={loginBusy}>
                {loginBusy ? <span className="spinner" /> : <>Sign in securely <Icon name="arrow" size={17} /></>}
              </button>
            </form>
            <div className={`connection-note ${status?.online ? "connected" : "disconnected"}`}>
              <span className="connection-dot" />
              <span>{status?.online ? `Backend connected${status.environment ? ` · ${status.environment}` : ""}` : "Backend connection unavailable"}</span>
            </div>
            <div className="login-security"><Icon name="lock" size={15} /> Your credentials are validated on the server. API keys are never sent to the browser.</div>
          </div>
          <div className="login-legal">Aegis Underwriting <span>•</span> Internal use only</div>
        </div>
      </main>
    );
  }

  const currentLabel = activeNav === "Overview" ? "Portfolio overview" : activeNav;
  const openCases = cases.filter((record) => record.state !== "FINALIZED").length;
  const evidencePending = cases.filter((record) => record.state === "DRAFT").length;
  const workCase = selectedCase;
  const stageIndex: Record<CaseState, number> = {
    DRAFT: 0,
    EVIDENCE_UPLOADED: 1,
    CONFIRMED: 2,
    EVALUATED: 3,
    FINALIZED: 4,
  };
  const stages = ["Application", "Evidence", "Confirmation", "Evaluation", "Decision"];

  return (
    <div className="app-shell">
      {mobileNavOpen && <button className="mobile-scrim" aria-label="Close navigation" onClick={() => setMobileNavOpen(false)} />}
      <aside className={`sidebar ${mobileNavOpen ? "sidebar-open" : ""}`}>
        <div className="sidebar-brand">
          <span className="brand-mark">A</span>
          <div><strong>AEGIS</strong><small>UNDERWRITING</small></div>
          <button className="icon-button mobile-close" aria-label="Close navigation" onClick={() => setMobileNavOpen(false)}><Icon name="close" /></button>
        </div>
        <div className="workspace-switch"><span className="workspace-icon">A</span><span><b>Aegis Underwriting</b><small>Risk workspace</small></span><span className="switch-chevron">⌄</span></div>
        <div className="side-label">WORKSPACE</div>
        <nav className="side-nav" aria-label="Main navigation">
          {[
            { label: "Overview", icon: "grid" },
            { label: "Applications", icon: "file" },
            { label: "Decision log", icon: "scale" },
          ].map((item) => (
            <button key={item.label} className={`nav-item ${activeNav === item.label ? "nav-active" : ""}`} onClick={() => navTo(item.label)}>
              <Icon name={item.icon} size={18} /><span>{item.label}</span>
              {item.label === "Applications" && <span className="nav-count">{cases.length}</span>}
            </button>
          ))}
        </nav>
        <div className="side-divider" />
        <div className="side-label">SYSTEM</div>
        <div className="system-health">
          <span className={`health-indicator ${status?.ready ? "health-good" : "health-warn"}`} />
          <span><b>{status?.ready ? "Backend ready" : "Limited availability"}</b><small>{status?.independentVerification === "unavailable" ? "Verification integration pending" : status?.environment ?? "Check service status"}</small></span>
        </div>
        <div className="sidebar-bottom">
          <div className="help-card"><div className="help-icon"><Icon name="shield" size={17} /></div><b>Review with care</b><p>AI-extracted values are candidates. Confirm every figure against the original.</p></div>
          <button className="profile-button" onClick={signOut}>
            <span className="avatar">{initials(user.username)}</span>
            <span className="profile-text"><b>{user.username}</b><small>{user.role.toLowerCase()}</small></span>
            <Icon name="logout" size={17} />
          </button>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="topbar-leading">
            <button className="icon-button mobile-menu" aria-label="Open navigation" onClick={() => setMobileNavOpen(true)}><Icon name="menu" /></button>
            <div className="breadcrumb"><span>Workspace</span><Icon name="chevron" size={13} /><b>{currentLabel}</b></div>
          </div>
          <div className="topbar-actions">
            <div className={`topbar-status ${status?.online ? "" : "status-offline"}`}><span className="connection-dot" />{status?.online ? "System online" : "System offline"}</div>
            <button className="icon-button refresh-button" title="Refresh workspace" aria-label="Refresh workspace" onClick={refreshWorkspace}><Icon name="refresh" size={17} /></button>
            <span className="topbar-divider" />
            <span className="avatar avatar-small">{initials(user.username)}</span>
          </div>
        </header>

        <div className="page-content">
          {notice && <div className="toast"><Icon name="check" size={16} />{notice}<button onClick={() => setNotice("")} aria-label="Dismiss"><Icon name="close" size={15} /></button></div>}
          {loadError && <div className="inline-alert"><Icon name="alert" size={17} /><span>{loadError}</span><button onClick={() => setLoadError("")}><Icon name="close" size={15} /></button></div>}
          {status?.independentVerification === "unavailable" && (
            <div className="verification-banner">
              <span className="banner-icon"><Icon name="alert" size={17} /></span>
              <span><b>Independent verification is not connected.</b> Evaluation and finalization are unavailable. Existing decision records may predate this verification gate.</span>
              <a href="/api/status" target="_blank" rel="noreferrer">Service status <Icon name="arrow" size={14} /></a>
            </div>
          )}

          {activeNav === "Overview" && (
            <>
              <div className="page-heading">
                <div><div className="eyebrow"><span className="eyebrow-line" /> {new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "2-digit", month: "long", year: "numeric" }).format(new Date()).toUpperCase()}</div><h1>Good work, {user.username.split(/[ ._-]/)[0]}.</h1><p>Here’s what’s happening across your underwriting portfolio.</p></div>
                <button className="button button-primary" onClick={() => setCreateOpen(true)} disabled={!canWrite}><Icon name="plus" size={17} /> New application</button>
              </div>
              <section className="metrics-grid" aria-label="Portfolio summary">
                <MetricCard label="Open applications" value={String(openCases)} icon="file" tone="blue" trend={`${cases.length} tracked in this workspace`} />
                <MetricCard label="Awaiting evidence" value={String(evidencePending)} icon="clock" tone="amber" trend="Draft cases need documents" />
                <MetricCard label="Decision records" value={String(decisionTotal)} icon="scale" tone="green" trend="Historical records · review status" />
                <MetricCard label="Verification" value="Unavailable" icon="shield" tone="rose" trend="Evaluation gate is active" />
              </section>
              <section className="overview-grid">
                <div className="panel recent-panel">
                  <div className="panel-heading">
                    <div><h2>Recent applications</h2><p>Cases saved to this workspace</p></div>
                    <button className="text-button" onClick={() => navTo("Applications")}>View all <Icon name="arrow" size={15} /></button>
                  </div>
                  <CaseTable records={cases.slice(0, 5)} busy={loadingData} openCase={openCase} emptyAction={() => setCreateOpen(true)} canWrite={Boolean(canWrite)} />
                </div>
                <div className="panel activity-panel">
                  <div className="panel-heading"><div><h2>Review principles</h2><p>Evidence before outcomes</p></div><span className="panel-icon"><Icon name="shield" size={18} /></span></div>
                  <div className="principle-list">
                    <Principle number="01" title="Inspect the original" body="Extraction results are unverified candidates. Compare every value with the source document." />
                    <Principle number="02" title="Record genuine inputs" body="Only enter verification scores when supported by a real, independent source." />
                    <Principle number="03" title="No automated outcome" body="The backend blocks evaluation and finalization until independent verification is integrated." />
                  </div>
                  <div className="principle-footer"><Icon name="lock" size={14} /> Case activity is served through a secure backend connection.</div>
                </div>
              </section>
              <section className="panel quick-panel">
                <div className="quick-icon"><Icon name="plus" size={19} /></div>
                <div className="quick-copy"><h2>Start a new review</h2><p>Create an application case, then attach source documents for reviewer inspection.</p></div>
                <button className="button button-secondary" onClick={() => setCreateOpen(true)} disabled={!canWrite}>Create application <Icon name="arrow" size={15} /></button>
              </section>
              <div className="footnote"><Icon name="alert" size={14} /> This workspace does not perform KYC, sanctions, fraud or beneficial-ownership verification.</div>
            </>
          )}

          {activeNav === "Applications" && (
            <>
              <div className="page-heading applications-heading">
                <div><div className="eyebrow"><span className="eyebrow-line" /> CASE MANAGEMENT</div><h1>Applications</h1><p>Review cases and the source evidence attached to them.</p></div>
                <button className="button button-primary" onClick={() => setCreateOpen(true)} disabled={!canWrite}><Icon name="plus" size={17} /> New application</button>
              </div>
              <section className="panel applications-panel">
                <div className="list-toolbar">
                  <div><h2>All applications <span className="subtle-count">{cases.length}</span></h2><p>Only cases saved or opened in this browser are listed.</p></div>
                  <div className="list-actions">
                    <label className="search-field"><Icon name="search" size={17} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search applicant or case ID" /></label>
                    <button className="icon-button table-refresh" title="Refresh" aria-label="Refresh cases" onClick={() => user && loadWorkspace(user)}><Icon name="refresh" size={16} /></button>
                  </div>
                </div>
                <CaseTable records={filteredCases} busy={loadingData} openCase={openCase} emptyAction={() => setCreateOpen(true)} canWrite={Boolean(canWrite)} />
                <form className="add-case-form" onSubmit={addExistingCase}><label htmlFor="existing-case">Have a case ID already?</label><input id="existing-case" value={manualCaseId} onChange={(event) => setManualCaseId(event.target.value)} placeholder="Paste an existing case ID" /><button className="button button-secondary" type="submit">Open case</button></form>
              </section>
              <div className="footnote"><Icon name="alert" size={14} /> The backend does not expose a case-list endpoint; saved IDs are kept in this browser for each signed-in user.</div>
            </>
          )}

          {activeNav === "Decision log" && (
            <>
              <div className="page-heading"><div><div className="eyebrow"><span className="eyebrow-line" /> AUDIT HISTORY</div><h1>Decision log</h1><p>Historical decision records returned by the underwriting service.</p></div></div>
              <div className="history-warning"><Icon name="alert" size={18} /><div><b>Historical records are not proof of independent verification.</b><p>Some records may predate the current verification gate. Do not present them as verified approvals.</p></div></div>
              {decisionError && <div className="inline-alert" role="alert"><Icon name="alert" size={17} /><span>{decisionError}</span><button onClick={() => setDecisionError("")} aria-label="Dismiss"><Icon name="close" size={15} /></button></div>}
              <section className="panel decisions-panel">
                <div className="panel-heading"><div><h2>Decision records</h2><p>{decisionTotal} total records · latest first</p></div><button className="icon-button" aria-label="Refresh decisions" onClick={() => user && loadWorkspace(user)}><Icon name="refresh" size={16} /></button></div>
                {decisions.length === 0 ? <EmptyState title="No decision records" body="Decision history will appear here when the backend returns records." /> : (
                  <div className="decision-list">
                    {decisions.map((record) => (
                      <article className="decision-row" key={record.decision_id}>
                        <div className="decision-symbol"><Icon name="scale" size={18} /></div>
                        <div className="decision-primary"><b>{record.memo?.application_id ?? "Application"}</b><span>{record.decision_id}</span></div>
                        <div className="decision-result"><span className="decision-label">{(record.memo?.decision ?? "Recorded").replaceAll("_", " ")}</span><span>{formatMoney(record.memo?.approved_loan_amount)}</span></div>
                        <div className="decision-meta"><span>{formatDate(record.decided_at)}</span><span>{record.decided_by || "—"}</span></div>
                        <button className="icon-button" title="View decision details" aria-label="View decision details" onClick={() => openDecision(record.decision_id)}><Icon name="arrow" size={16} /></button>
                      </article>
                    ))}
                  </div>
                )}
              </section>
            </>
          )}
        </div>
        <footer className="page-footer"><span>AEGIS UNDERWRITING <span className="footer-dot">•</span> INTERNAL WORKSPACE</span><span>Secure case review <span className="footer-dot">·</span> {user.role.toLowerCase()} access</span></footer>
      </main>

      {createOpen && (
        <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && setCreateOpen(false)}>
          <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="create-title">
            <div className="modal-header"><span className="modal-icon"><Icon name="file" size={19} /></span><button className="icon-button" onClick={() => setCreateOpen(false)} aria-label="Close"><Icon name="close" /></button></div>
            <div className="eyebrow"><span className="eyebrow-line" /> NEW CASE</div><h2 id="create-title">Create an application</h2><p>Start a case with the applicant reference used in your source system.</p>
            <form onSubmit={createCase}>
              <label className="field-label" htmlFor="applicant-id">Applicant ID</label>
              <input id="applicant-id" value={applicantId} onChange={(event) => setApplicantId(event.target.value)} required maxLength={64} placeholder="e.g. APP-2048" />
              <small className="field-hint">Letters, numbers, underscores, dots, colons and hyphens; 64 characters max.</small>
              {createError && <p className="form-error" role="alert">{createError}</p>}
              <div className="modal-actions"><button type="button" className="button button-secondary" onClick={() => setCreateOpen(false)}>Cancel</button><button type="submit" className="button button-primary" disabled={createBusy}>{createBusy ? <span className="spinner" /> : <>Create case <Icon name="arrow" size={15} /></>}</button></div>
            </form>
          </section>
        </div>
      )}

      {selectedDecision && (
        <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && setSelectedDecision(null)}>
          <section className="modal-card decision-detail-card" role="dialog" aria-modal="true" aria-labelledby="decision-title">
            <div className="modal-header"><span className="modal-icon"><Icon name="scale" size={19} /></span><button className="icon-button" onClick={() => setSelectedDecision(null)} aria-label="Close decision details"><Icon name="close" /></button></div>
            <div className="eyebrow"><span className="eyebrow-line" /> HISTORICAL RECORD</div>
            <h2 id="decision-title">{selectedDecision.memo?.application_id ?? "Decision details"}</h2>
            <p className="decision-detail-id">{selectedDecision.decision_id}</p>
            <div className="decision-detail-meta"><span><small>Recorded outcome</small><b>{(selectedDecision.memo?.decision ?? "Recorded").replaceAll("_", " ")}</b></span><span><small>Recorded on</small><b>{formatDate(selectedDecision.decided_at)}</b></span><span><small>Decision rule</small><b>{selectedDecision.decision_rule || "—"}</b></span></div>
            <div className="decision-detail-warning"><Icon name="alert" size={15} /> Historical record only; it is not proof of independent verification.</div>
            <h3 className="decision-reasons-title">Recorded reasons</h3>
            {selectedDecision.decision_reasons?.length ? <ul className="decision-reasons">{selectedDecision.decision_reasons.map((reason, index) => <li key={`${index}-${reason}`}>{reason}</li>)}</ul> : <p className="no-reasons">No reasons were returned with this record.</p>}
            {selectedDecision.llm_advisory && <div className="advisory-detail"><b>Advisory status: {selectedDecision.llm_advisory.status ?? "—"}</b>{selectedDecision.llm_advisory.suggested_decision && <span>Suggested: {selectedDecision.llm_advisory.suggested_decision.replaceAll("_", " ")}</span>}</div>}
            {decisionError && <p className="form-error" role="alert">{decisionError}</p>}
          </section>
        </div>
      )}

      {workCase && (
        <div className="modal-backdrop case-backdrop" onMouseDown={(event) => event.target === event.currentTarget && setSelectedCase(null)}>
          <section className="case-drawer" role="dialog" aria-modal="true" aria-labelledby="case-title">
            <header className="drawer-header">
              <div><div className="eyebrow"><span className="eyebrow-line" /> APPLICATION REVIEW</div><div className="drawer-title-row"><h2 id="case-title">{workCase.applicant_id}</h2><StateBadge state={workCase.state} /></div><p className="case-id">Case ID <code>{workCase.case_id}</code></p></div>
              <button className="icon-button" onClick={() => setSelectedCase(null)} aria-label="Close case"><Icon name="close" /></button>
            </header>
            <div className="drawer-body">
              <div className="drawer-warning"><Icon name="alert" size={16} /><span>Evidence is not independently verified. Review the original before confirming any value.</span></div>
              <div className="stage-track">
                {stages.map((stage, index) => <div key={stage} className={`stage-item ${index < stageIndex[workCase.state] ? "stage-complete" : ""} ${index === stageIndex[workCase.state] ? "stage-current" : ""}`}><span className="stage-number">{index < stageIndex[workCase.state] ? <Icon name="check" size={13} /> : `0${index + 1}`}</span><span>{stage}</span></div>)}
              </div>
              <section className="drawer-section">
                <div className="section-title"><div><h3>Source documents</h3><p>PDF, PNG or JPEG · 10 MB maximum</p></div>{canWrite && workCase.state !== "FINALIZED" && <label className={`button button-secondary upload-button ${uploadBusy ? "button-busy" : ""}`}><Icon name="upload" size={15} />{uploadBusy ? "Extracting…" : "Upload"}<input type="file" accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg" onChange={uploadDocument} disabled={uploadBusy} hidden /></label>}</div>
                {uploadBusy && <div className="processing-note"><span className="spinner spinner-dark" /><span>Document extraction is processing. A cold start can take a few minutes; please wait before retrying.</span></div>}
                {documentsError && <div className="section-error" role="alert">{documentsError}</div>}
                {documentsBusy ? <div className="loading-row"><span className="spinner spinner-dark" /> Loading documents…</div> : documents.length === 0 ? <div className="document-empty"><span className="document-empty-icon"><Icon name="file" size={20} /></span><b>No evidence uploaded</b><span>Add source documents to begin reviewer inspection.</span></div> : (
                  <div className="document-list">
                    {documents.map((doc) => (
                      <article className="document-card" key={doc.document_id}>
                        <div className="document-file-icon"><Icon name="file" size={18} /></div>
                        <div className="document-info"><b title={doc.filename}>{doc.filename}</b><span>{doc.content_type} <i>·</i> Added {formatDate(doc.extracted_at)}</span><span className="candidate-tag"><Icon name="alert" size={12} /> Candidate extraction · unverified</span></div>
                        <button className="icon-button document-open" title="Open original" aria-label={`Open ${doc.filename}`} onClick={() => openOriginal(doc.document_id)}><Icon name="eye" size={17} /></button>
                        {canWrite && workCase.state !== "FINALIZED" && <button className="icon-button document-remove" title="Unlink document" aria-label={`Unlink ${doc.filename}`} onClick={() => unlinkDocument(doc.document_id)}><Icon name="trash" size={16} /></button>}
                        {doc.candidates && <div className="candidate-grid">{Object.entries(doc.candidates).filter(([key, value]) => key !== "document_type" && value && typeof value === "object").map(([key, value]) => {
                          const candidate = value as Candidate;
                          return <div className="candidate-item" key={key}><span>{key.replaceAll("_", " ")}</span><b>{candidate.value == null ? "Not detected" : formatMoney(candidate.value)}</b>{candidate.page_number != null && <small>Page {candidate.page_number}{candidate.confidence != null ? ` · model confidence ${(candidate.confidence * 100).toFixed(0)}%` : ""}</small>}{candidate.evidence && <small>Read: “{candidate.evidence}”</small>}</div>;
                        })}</div>}
                      </article>
                    ))}
                  </div>
                )}
              </section>
              {workCase.state !== "FINALIZED" && workCase.state !== "DRAFT" && (
                <section className="drawer-section confirmation-section">
                  <div className="section-title"><div><h3>Confirm reviewed evidence</h3><p>Send structured income evidence and genuine application inputs.</p></div><span className="manual-tag">REVIEWER INPUT</span></div>
                  <div className="confirmation-notice"><Icon name="lock" size={15} /><span>Do not guess KYC or tampering scores. Submit only genuine values with cited linked documents and pages.</span></div>
                  {workCase.state === "CONFIRMED" || workCase.state === "EVALUATED" ? (
                    <div className="confirmed-state"><Icon name="check" size={16} /> Snapshot confirmed <span>{workCase.active_snapshot_id ? `· ${workCase.active_snapshot_id}` : ""}</span></div>
                  ) : canWrite ? (
                    <form onSubmit={submitConfirmation}>
                      <label className="field-label" htmlFor="confirm-json">Confirmation request (JSON)</label>
                      <textarea id="confirm-json" className="json-editor" value={confirmJson} onChange={(event) => setConfirmJson(event.target.value)} placeholder="Paste a complete ConfirmCaseRequest. Use values and document references verified against the originals." rows={8} spellCheck={false} />
                      <p className="field-hint">Use the ConfirmCaseRequest schema from the backend docs. The server validates document links, page numbers and income policy.</p>
                      {confirmError && <p className="form-error" role="alert">{confirmError}</p>}
                      <button className="button button-primary confirmation-submit" type="submit" disabled={confirmBusy || !confirmJson.trim()}>{confirmBusy ? <span className="spinner" /> : <>Submit for policy validation <Icon name="arrow" size={15} /></>}</button>
                    </form>
                  ) : <p className="read-only-note">Auditor access is read-only. You can inspect evidence but cannot confirm it.</p>}
                </section>
              )}
              <section className="drawer-section outcome-section">
                <div className="section-title"><div><h3>Evaluation & decision</h3><p>Deterministic policy and decision services</p></div><span className="blocked-tag">UNAVAILABLE</span></div>
                <div className="blocked-explanation"><span className="blocked-icon"><Icon name="lock" size={16} /></span><p><b>Independent verification integration is pending.</b> The backend currently returns 503 for evaluations and finalization, including admin users. No approval or final decision can be issued.</p></div>
              </section>
              {canWrite && (workCase.state === "CONFIRMED" || workCase.state === "EVALUATED") && <button className="text-button reopen-button" onClick={reopenCase}><Icon name="refresh" size={15} /> Reopen case for evidence changes</button>}
            </div>
            <footer className="drawer-footer"><span>Created {formatDate(workCase.created_at)}</span><span>Updated {formatDate(workCase.updated_at)}</span></footer>
          </section>
        </div>
      )}
    </div>
  );
}

function MetricCard({ label, value, icon, tone, trend }: { label: string; value: string; icon: string; tone: string; trend: string }) {
  return <article className="metric-card"><div className="metric-top"><span>{label}</span><span className={`metric-icon metric-${tone}`}><Icon name={icon} size={18} /></span></div><strong>{value}</strong><div className="metric-trend"><span className={`trend-mark trend-${tone}`} />{trend}</div></article>;
}

function Principle({ number, title, body }: { number: string; title: string; body: string }) {
  return <div className="principle-item"><span className="principle-number">{number}</span><div><b>{title}</b><p>{body}</p></div></div>;
}

function EmptyState({ title, body, action }: { title: string; body: string; action?: () => void }) {
  return <div className="empty-state"><span className="empty-icon"><Icon name="file" size={22} /></span><b>{title}</b><p>{body}</p>{action && <button className="button button-secondary" onClick={action}>Create first case <Icon name="plus" size={15} /></button>}</div>;
}

function CaseTable({ records, busy, openCase, emptyAction, canWrite }: { records: CaseRecord[]; busy: boolean; openCase: (record: CaseRecord) => void; emptyAction: () => void; canWrite: boolean }) {
  if (busy) return <div className="table-loading"><span className="spinner spinner-dark" /> Loading cases…</div>;
  if (records.length === 0) return <EmptyState title="No applications yet" body="Create an application or open an existing case ID to begin." action={canWrite ? emptyAction : undefined} />;
  return (
    <div className="table-scroll"><table className="case-table"><thead><tr><th>APPLICANT</th><th>CASE ID</th><th>STATUS</th><th>LAST UPDATED</th><th aria-label="Open" /></tr></thead><tbody>
      {records.map((record) => <tr key={record.case_id} onClick={() => openCase(record)} tabIndex={0} onKeyDown={(event) => event.key === "Enter" && openCase(record)}>
        <td><span className="applicant-avatar">{initials(record.applicant_id)}</span><b>{record.applicant_id}</b></td><td><code>{record.case_id.slice(0, 8)}…</code></td><td><StateBadge state={record.state} /></td><td className="date-cell">{formatDate(record.updated_at)}</td><td><button className="row-arrow" aria-label={`Open ${record.applicant_id}`}><Icon name="chevron" size={17} /></button></td>
      </tr>)}
    </tbody></table></div>
  );
}
