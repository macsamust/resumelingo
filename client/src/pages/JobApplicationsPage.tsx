import { AccentIcon } from "../components/common/AccentIcon";
import { FormEvent, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AppShell } from "../components/layout/AppShell";
import { ParrotLogo } from "../components/brand/ParrotLogo";
import { ConfirmDialog } from "../components/common/ConfirmDialog";
import { useToast } from "../components/common/Toast";
import { useAuth } from "../context/AuthContext";
import { ApiError, careerLoopApi, jobApplicationApi, resumeApi } from "../api";
import { JobApplication, JobApplicationStatus, JobApplicationStatusHistoryEntry, Resume } from "../types";
import { formatUpdatedDate } from "../utils/time";

const STATUS_LABEL: Record<JobApplicationStatus, string> = {
  applied: "Applied",
  interviewing: "Interviewing",
  offer: "Offer",
  rejected: "Rejected",
  withdrawn: "Withdrawn",
};
const STATUSES = Object.keys(STATUS_LABEL) as JobApplicationStatus[];

/**
 * The application-tracker state machine — mirrors
 * JOB_APPLICATION_ALLOWED_NEXT_STATUSES in the worker's
 * JobApplicationService.ts, which is what's actually enforced; this copy
 * just lets the dropdown below disable a choice up front instead of letting
 * the person pick it and then showing an error. From "applied", every
 * status is reachable. From "interviewing", everything is still reachable
 * except going back to "applied". "offer", "rejected", and "withdrawn" are
 * each a final outcome — nothing else is reachable from any of them.
 */
const ALLOWED_NEXT_STATUSES: Record<JobApplicationStatus, JobApplicationStatus[]> = {
  applied: ["applied", "interviewing", "offer", "rejected", "withdrawn"],
  interviewing: ["interviewing", "offer", "rejected", "withdrawn"],
  offer: ["offer"],
  rejected: ["rejected"],
  withdrawn: ["withdrawn"],
};

const EMPTY_NEW = { company: "", role: "", resumeId: "", status: "applied" as JobApplicationStatus, appliedDate: "", link: "" };

type Draft = { company: string; role: string; resumeId: string; status: JobApplicationStatus; appliedDate: string; link: string; notes: string };

/**
 * Only renders the "job posting link" field as a clickable href when it's
 * actually http(s) — the field is free text the user types themselves, so
 * without this check a pasted (or mistyped) "javascript:..." value would
 * execute on click instead of navigating anywhere. Returns null for
 * anything else, so callers can just skip rendering the link.
 */
function safeExternalHref(link: string): string | null {
  try {
    const url = new URL(link);
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

/**
 * The status timeline to actually render — falls back to a single
 * best-effort entry (current status + createdAt) for an application that
 * already existed before status history shipped and hasn't changed status
 * since, so the "Status history" block always shows at least one line
 * rather than nothing. See JobApplication.statusHistory's doc comment.
 */
function timelineFor(a: JobApplication): JobApplicationStatusHistoryEntry[] {
  if (a.statusHistory && a.statusHistory.length > 0) return a.statusHistory;
  return [{ status: a.status, changedAt: a.createdAt }];
}

function toDraft(a: JobApplication): Draft {
  return {
    company: a.company,
    role: a.role,
    resumeId: a.resumeId ?? "",
    status: a.status,
    appliedDate: a.appliedDate ?? "",
    link: a.link,
    notes: a.notes,
  };
}

function JobApplicationsLocked() {
  return (
    <AppShell>
      <div className="app-page-head">
        <h1 className="page-title"><AccentIcon name="list" tone="teal" />Application Tracker</h1>
      </div>
      <div className="empty-state">
        <div className="poly-row" style={{ justifyContent: "center" }}>
          <div className="poly-avatar-slot">
            <ParrotLogo size={40} decorative={false} />
          </div>
          <p style={{ margin: 0 }}>
            I can help you track applications, but that's a Professional/Premium perk. Upgrade to start tracking where you've applied.
          </p>
        </div>
        <Link to="/dashboard" className="btn btn-primary" style={{ marginTop: 16 }}>
          Upgrade my plan
        </Link>
      </div>
    </AppShell>
  );
}

/**
 * Job application tracker — where a resume was actually sent, and what
 * happened after. Sits alongside Clone ("save a copy of this resume for a
 * new target role") as the missing other half: Clone answers "which resume
 * did I make for this?", this answers "did I ever hear back?".
 * Professional/Premium only (see JobApplicationService's class comment) —
 * server-enforced on every route, this is just the same "don't show a
 * Starter subscriber a form that will 402" treatment CareerCoachPage.tsx
 * gives Career Coach.
 */
export function JobApplicationsPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [applications, setApplications] = useState<JobApplication[]>([]);
  const [resumes, setResumes] = useState<Resume[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [newApp, setNewApp] = useState(EMPTY_NEW);
  const [creating, setCreating] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [editing, setEditing] = useState<Record<string, Draft>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<JobApplication | null>(null);
  const [statusFilter, setStatusFilter] = useState<"all" | JobApplicationStatus>("all");
  // limit/warningThreshold/staleCount all come from the server (see
  // JobApplicationController.list) rather than being hardcoded here, so the
  // banners below can never drift from the server's own cap/cutoff.
  const [limit, setLimit] = useState<number | null>(null);
  const [warningThreshold, setWarningThreshold] = useState<number | null>(null);
  const [staleCount, setStaleCount] = useState(0);
  const [confirmingCleanup, setConfirmingCleanup] = useState(false);
  const [cleaningUp, setCleaningUp] = useState(false);

  const load = () => {
    setLoading(true);
    setError(null);
    Promise.all([jobApplicationApi.list(), resumeApi.list()])
      .then(([appsRes, resumesRes]) => {
        setApplications(appsRes.applications);
        setResumes(resumesRes.resumes);
        setLimit(appsRes.limit);
        setWarningThreshold(appsRes.warningThreshold);
        setStaleCount(appsRes.staleCount);
        const nextEditing: Record<string, Draft> = {};
        appsRes.applications.forEach((a) => (nextEditing[a.id] = toDraft(a)));
        setEditing(nextEditing);
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : "Couldn't load your applications."))
      .finally(() => setLoading(false));
  };

  // Skips the fetch entirely for a Starter subscriber — the server would
  // just 402 it, and the locked-state return below never renders anything
  // that needs this data anyway.
  useEffect(() => {
    if (user && user.subscriptionTier === "starter") return;
    load();
  }, [user]);

  if (user && user.subscriptionTier === "starter") return <JobApplicationsLocked />;

  const resumeTitle = (resumeId: string | null) => resumes.find((r) => r.id === resumeId)?.title;

  const onCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!newApp.company.trim() || !newApp.role.trim()) return;
    setCreating(true);
    setError(null);
    try {
      const resumeIdForCelebration = newApp.resumeId || null;
      // Checked BEFORE creating the application, same reasoning as
      // CoverLetterPage's markLettersUsed: Track is derived live from
      // job_applications (see worker's CareerLoopService.ts), so without
      // this "was it already true" check, logging a 2nd/3rd application
      // against an already-complete resume would re-fire the "full circle"
      // celebration every time. Swallowed on failure (including
      // CAREER_LOOP_ENABLED being off) since this is bookkeeping, not the
      // actual point of this action.
      const before = resumeIdForCelebration ? await careerLoopApi.getProgress(resumeIdForCelebration).catch(() => null) : null;
      await jobApplicationApi.create({
        company: newApp.company.trim(),
        role: newApp.role.trim(),
        resumeId: resumeIdForCelebration,
        status: newApp.status,
        appliedDate: newApp.appliedDate || null,
        link: newApp.link.trim(),
      });
      if (before && !before.progress.track && resumeIdForCelebration) {
        // Logs the Track step_done/completed events (see worker's
        // CareerLoopService.logTrackStepDone's doc comment for why Track
        // alone needs a dedicated client-triggered call instead of
        // piggybacking on a mark* mutation like Share/Letters do).
        // Independent of the toast-decision getProgress call below —
        // one writes to the event log, the other reads progress to decide
        // whether to show the toast.
        careerLoopApi.logTrackDone(resumeIdForCelebration).catch(() => {});
        careerLoopApi
          .getProgress(resumeIdForCelebration)
          .then((after) => {
            if (after.progress.completed) {
              showToast("success", "Full circle — you've come back around on this resume.");
            }
          })
          .catch(() => {});
      }
      setNewApp(EMPTY_NEW);
      load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't add that application.");
    } finally {
      setCreating(false);
    }
  };

  /** Status is the one field that changes often without opening the row — saved immediately on change rather than waiting for the row's own "Save changes" click. */
  const onStatusChange = async (a: JobApplication, status: JobApplicationStatus) => {
    setEditing((prev) => ({ ...prev, [a.id]: { ...prev[a.id], status } }));
    setBusyId(a.id);
    try {
      await jobApplicationApi.update(a.id, { status });
      load();
    } catch (err) {
      showToast("error", err instanceof ApiError ? err.message : "Couldn't update status.");
    } finally {
      setBusyId(null);
    }
  };

  const onSave = async (id: string) => {
    const draft = editing[id];
    if (!draft.company.trim() || !draft.role.trim()) return;
    setBusyId(id);
    try {
      await jobApplicationApi.update(id, {
        company: draft.company.trim(),
        role: draft.role.trim(),
        resumeId: draft.resumeId || null,
        status: draft.status,
        appliedDate: draft.appliedDate || null,
        link: draft.link.trim(),
        notes: draft.notes,
      });
      showToast("success", "Saved.");
      load();
    } catch (err) {
      showToast("error", err instanceof ApiError ? err.message : "Couldn't save that application.");
    } finally {
      setBusyId(null);
    }
  };

  const onDelete = async () => {
    if (!confirmDelete) return;
    const a = confirmDelete;
    setBusyId(a.id);
    try {
      await jobApplicationApi.remove(a.id);
      showToast("success", `${a.role} at ${a.company} removed.`);
      setConfirmDelete(null);
      if (expandedId === a.id) setExpandedId(null);
      load();
    } catch (err) {
      showToast("error", err instanceof ApiError ? err.message : "Couldn't remove that application.");
    } finally {
      setBusyId(null);
    }
  };

  /** "Clean up old applications" — only ever runs after the confirm dialog below; the server recomputes which applications are actually over 12 months old itself rather than trusting a client-supplied list (see JobApplicationService.deleteStale). Never automatic. */
  const onCleanupStale = async () => {
    setCleaningUp(true);
    try {
      const { deletedCount } = await jobApplicationApi.cleanupStale();
      showToast("success", `Removed ${deletedCount} application${deletedCount === 1 ? "" : "s"} older than 12 months.`);
      setConfirmingCleanup(false);
      load();
    } catch (err) {
      showToast("error", err instanceof ApiError ? err.message : "Couldn't clean up old applications.");
    } finally {
      setCleaningUp(false);
    }
  };

  const visible = statusFilter === "all" ? applications : applications.filter((a) => a.status === statusFilter);
  const nearLimit = limit !== null && warningThreshold !== null && applications.length >= warningThreshold;
  const atLimit = limit !== null && applications.length >= limit;

  return (
    <AppShell>
      <div className="app-page-head">
        <h1 className="page-title"><AccentIcon name="list" tone="teal" />Application Tracker</h1>
        <span className="app-page-head-count">
          {applications.length}
          {limit !== null ? ` / ${limit}` : ""} tracked
        </span>
      </div>
      <p className="hero-note" style={{ marginBottom: 20 }}>
        Track which resume you sent where, and what happened after. Clone a resume per target role, then log the
        application here to keep it all in one place.
        {limit !== null && ` Up to ${limit} at a time — plenty for an active search, and you can always clean up old ones to make room.`}
      </p>
      {error && <div className="form-error">{error}</div>}

      {nearLimit && (
        <div className={`job-app-banner ${atLimit ? "job-app-banner-limit" : "job-app-banner-warning"}`}>
          {atLimit
            ? `You've reached the ${limit}-application limit. Remove one (or clean up old ones below) before adding another.`
            : `You're at ${applications.length} of ${limit} tracked applications, worth cleaning up old ones before you hit the limit.`}
        </div>
      )}

      {staleCount > 0 && (
        <div className="job-app-banner">
          <span>
            {staleCount} application{staleCount === 1 ? " is" : "s are"} older than 12 months, probably safe to clean up.
          </span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirmingCleanup(true)}>
            Clean up old applications
          </button>
        </div>
      )}

      <form className="admin-new-template" onSubmit={onCreate} style={{ marginBottom: 24 }}>
        <h2>Log an application</h2>
        <div className="job-app-form-row">
          <div className="field">
            <label>Company</label>
            <input value={newApp.company} onChange={(e) => setNewApp({ ...newApp, company: e.target.value })} required />
          </div>
          <div className="field">
            <label>Role</label>
            <input value={newApp.role} onChange={(e) => setNewApp({ ...newApp, role: e.target.value })} required />
          </div>
          <div className="field">
            <label>Resume used</label>
            <select value={newApp.resumeId} onChange={(e) => setNewApp({ ...newApp, resumeId: e.target.value })}>
              <option value="">(none)</option>
              {resumes.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.title}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="job-app-form-row">
          <div className="field">
            <label>Status</label>
            <select value={newApp.status} onChange={(e) => setNewApp({ ...newApp, status: e.target.value as JobApplicationStatus })}>
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABEL[s]}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label>Applied on</label>
            <input type="date" value={newApp.appliedDate} onChange={(e) => setNewApp({ ...newApp, appliedDate: e.target.value })} />
          </div>
          <div className="field">
            <label>Job posting link</label>
            <input value={newApp.link} onChange={(e) => setNewApp({ ...newApp, link: e.target.value })} placeholder="https://…" />
          </div>
        </div>
        <button className="btn btn-primary" type="submit" disabled={creating}>
          {creating ? "Adding…" : "Add application"}
        </button>
      </form>

      {!loading && applications.length > 0 && (
        <div className="field" style={{ maxWidth: 260, marginBottom: 12 }}>
          <label>Filter by status</label>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as "all" | JobApplicationStatus)}>
            <option value="all">All statuses</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </div>
      )}

      {loading ? (
        <p className="hero-note">Loading…</p>
      ) : applications.length === 0 ? (
        <p className="hero-note">No applications logged yet. Add one above once you've sent a resume out.</p>
      ) : (
        <div className="job-app-list">
          {visible.map((a) => {
            const draft = editing[a.id] ?? toDraft(a);
            const expanded = expandedId === a.id;
            const href = a.link ? safeExternalHref(a.link) : null;
            // Every status change after the initial "Applied" gets its own
            // line below the existing "Sent with X · Created <date>" line,
            // right on the collapsed card — a subscriber who never clicks
            // "Edit" should still be able to see the full timeline, not just
            // a hint that one exists. That line uses createdAt (when the row
            // was added to the tracker) rather than the real-world appliedDate
            // — the manually-entered "Applied On" date instead lives in the
            // Status History list below (see its first entry), since that's
            // the more natural place to read "the day I actually applied"
            // alongside every later status change. Each later line is
            // formatted the same "yyyy-mm-dd" way so every line reads
            // consistently, rather than switching to a human date like
            // "Jul 4, 2026".
            const laterChanges = timelineFor(a).slice(1);
            // What this application can actually move to next, per the
            // state machine above — enforced again server-side (see
            // JobApplicationService.update's JobApplicationInvalidStatusError),
            // this just keeps the dropdown from offering a choice that would
            // just be rejected.
            const allowedNext = ALLOWED_NEXT_STATUSES[a.status];
            return (
              <div className={`resume-card job-app-card job-app-card-${a.status}`} key={a.id}>
                <div className="job-app-card-head">
                  <div>
                    <h3>
                      {a.role} <span className="hero-note">at</span> {a.company}
                    </h3>
                    <p className="hero-note">
                      {resumeTitle(a.resumeId) ? `Sent with "${resumeTitle(a.resumeId)}"` : "No resume linked"}
                      {` · Created ${a.createdAt.slice(0, 10)}`}
                      {href && (
                        <>
                          {" · "}
                          <a href={href} target="_blank" rel="noopener noreferrer">
                            View posting ↗
                          </a>
                        </>
                      )}
                    </p>
                    {laterChanges.map((h, i) => (
                      <p className="hero-note" key={i}>
                        {STATUS_LABEL[h.status]} {h.changedAt.slice(0, 10)}
                      </p>
                    ))}
                  </div>
                  <div className="job-app-card-actions">
                    <select
                      className={`job-app-status job-app-status-${a.status}`}
                      value={a.status}
                      disabled={busyId === a.id}
                      onChange={(e) => onStatusChange(a, e.target.value as JobApplicationStatus)}
                    >
                      {STATUSES.map((s) => (
                        <option key={s} value={s} disabled={!allowedNext.includes(s)}>
                          {STATUS_LABEL[s]}
                        </option>
                      ))}
                    </select>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setExpandedId(expanded ? null : a.id)}>
                      {expanded ? "Close" : "Edit"}
                    </button>
                    <button type="button" className="btn btn-ghost btn-sm admin-danger" onClick={() => setConfirmDelete(a)}>
                      Delete
                    </button>
                  </div>
                </div>

                {expanded && (
                  <div className="job-app-card-body">
                    <div className="job-app-status-history">
                      <span className="hero-note" style={{ display: "block", marginBottom: 6 }}>
                        Status history
                      </span>
                      <ul>
                        {timelineFor(a).map((h, i) => (
                          <li key={i}>
                            <span className={`job-app-status-dot job-app-status-${h.status}`} aria-hidden="true" />
                            {/* The first entry is always the initial "applied" status recorded at
                                creation (see JobApplicationService.create), stamped with createdAt —
                                but the real-world "Applied On" date the person actually entered is
                                more useful here than "when I got around to logging this," so this
                                specific entry prefers appliedDate when it's set (falling back to the
                                same createdAt shown on the collapsed card's "Created <date>" line
                                otherwise, e.g. an application that's never had its Applied On date
                                filled in). */}
                            {STATUS_LABEL[h.status]} —{" "}
                            {formatUpdatedDate(i === 0 && h.status === "applied" && a.appliedDate ? a.appliedDate : h.changedAt)}
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div className="job-app-form-row">
                      <div className="field">
                        <label>Company</label>
                        <input value={draft.company} onChange={(e) => setEditing({ ...editing, [a.id]: { ...draft, company: e.target.value } })} />
                      </div>
                      <div className="field">
                        <label>Role</label>
                        <input value={draft.role} onChange={(e) => setEditing({ ...editing, [a.id]: { ...draft, role: e.target.value } })} />
                      </div>
                      <div className="field">
                        <label>Resume used</label>
                        <select value={draft.resumeId} onChange={(e) => setEditing({ ...editing, [a.id]: { ...draft, resumeId: e.target.value } })}>
                          <option value="">(none)</option>
                          {resumes.map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.title}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div className="job-app-form-row">
                      <div className="field">
                        <label>Applied on</label>
                        <input
                          type="date"
                          value={draft.appliedDate}
                          onChange={(e) => setEditing({ ...editing, [a.id]: { ...draft, appliedDate: e.target.value } })}
                        />
                      </div>
                      <div className="field">
                        <label>Job posting link</label>
                        <input value={draft.link} onChange={(e) => setEditing({ ...editing, [a.id]: { ...draft, link: e.target.value } })} />
                      </div>
                    </div>
                    <div className="field">
                      <label>Notes</label>
                      <textarea
                        rows={3}
                        value={draft.notes}
                        onChange={(e) => setEditing({ ...editing, [a.id]: { ...draft, notes: e.target.value } })}
                        placeholder="Interviewer names, recruiter contact, next steps…"
                      />
                    </div>
                    <button type="button" className="btn btn-primary btn-sm" disabled={busyId === a.id} onClick={() => onSave(a.id)}>
                      {busyId === a.id ? "Saving…" : "Save changes"}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {confirmDelete && (
        <ConfirmDialog
          title="Remove application"
          message={`Remove ${confirmDelete.role} at ${confirmDelete.company} from your tracker? This can't be undone.`}
          confirmLabel="Remove"
          danger
          onConfirm={onDelete}
          onCancel={() => setConfirmDelete(null)}
        />
      )}

      {confirmingCleanup && (
        <ConfirmDialog
          title="Clean up old applications"
          message={`Remove ${staleCount} application${staleCount === 1 ? "" : "s"} older than 12 months (based on when it was applied, or logged if no date was set)? This can't be undone.`}
          confirmLabel={cleaningUp ? "Removing…" : "Remove them"}
          danger
          onConfirm={onCleanupStale}
          onCancel={() => setConfirmingCleanup(false)}
        />
      )}
    </AppShell>
  );
}
