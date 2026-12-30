import { FormEvent, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AppShell } from "../components/layout/AppShell";
import { CollapsibleSection, ForceOpenSignal } from "../components/builder/CollapsibleSection";
import { DynamicQuestionForm } from "../components/builder/DynamicQuestionForm";
import { ExperienceEditor } from "../components/builder/ExperienceEditor";
import { EducationEditor } from "../components/builder/EducationEditor";
import { AwardsEditor } from "../components/builder/AwardsEditor";
import { CertificationsEditor } from "../components/builder/CertificationsEditor";
import { AchievementEditor } from "../components/builder/AchievementEditor";
import { AchievementGeneratorPanel } from "../components/builder/AchievementGeneratorPanel";
import { PhotoUploader } from "../components/builder/PhotoUploader";
import { ResumeImportPanel } from "../components/builder/ResumeImportPanel";
import { PolyInterview } from "../components/builder/PolyInterview";
import { ResumePreview } from "../components/builder/ResumePreview";
import { ResumeEditSkeleton } from "../components/common/ResumeEditSkeleton";
import { Modal } from "../components/common/Modal";
import { TemplateUpgradeModal } from "../components/builder/TemplateUpgradeModal";
import { ApiError, catalogApi, resumeApi } from "../api";
import { ImportedResumeData } from "../api/ResumeImportApi";
import { useAuth } from "../context/AuthContext";
import { canUseTemplate, CATEGORY_MIN_TIER, TIER_LABEL, templateHasSkillsAndTools } from "../utils/templateAccess";
import { titleCase, formatPhoneNumber } from "../utils/textFormat";
import { getTemplateStyle } from "../config/templateStyles";
import { isAtsSafeFamily } from "../utils/atsCheck";
import { starBulletFromAchievement } from "../utils/starBullet";
import { withClearanceQuestion } from "../config/clearanceQuestion";
import {
  AchievementEntry,
  AwardEntry,
  CertificationEntry,
  EducationEntry,
  ProfessionDefinition,
  ProfessionSummary,
  SubscriptionPlan,
  SubscriptionTier,
  TemplateDefinition,
  WorkExperienceEntry,
} from "../types";

export function ResumeBuilderPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [professions, setProfessions] = useState<ProfessionSummary[]>([]);
  const [templates, setTemplates] = useState<TemplateDefinition[]>([]);
  const [professionKey, setProfessionKey] = useState("");
  const [professionDetail, setProfessionDetail] = useState<ProfessionDefinition | null>(null);
  const [templateKey, setTemplateKey] = useState("classic");
  const [fullName, setFullName] = useState(user?.name ?? "");
  const [contactEmail, setContactEmail] = useState(user?.email ?? "");
  const [contactPhone, setContactPhone] = useState("");
  const [contactLinkedIn, setContactLinkedIn] = useState("");
  const [photoUrl, setPhotoUrl] = useState("");
  const [title, setTitle] = useState("");
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [experience, setExperience] = useState<WorkExperienceEntry[]>([]);
  const [education, setEducation] = useState<EducationEntry[]>([]);
  const [awards, setAwards] = useState<AwardEntry[]>([]);
  const [certifications, setCertifications] = useState<CertificationEntry[]>([]);
  // Highlights and Key Achievements are the same underlying list — a
  // "highlight" is just an achievement with only Action filled in (see
  // HighlightsEditor.tsx). Populated either by hand (Challenge/Action/Result
  // form) or by "Import an existing resume" below.
  const [achievements, setAchievements] = useState<AchievementEntry[]>([]);
  const [coverLetterEnabled, setCoverLetterEnabled] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [forceOpen, setForceOpen] = useState<ForceOpenSignal | undefined>(undefined);
  /** Whether the "Expand" modal (a larger copy of the sidebar's live preview) is open — same pattern as ResumeEditPage. */
  const [previewExpanded, setPreviewExpanded] = useState(false);

  // "Let Poly interview me" is the default entry point for a brand-new
  // resume (Sep 2026 UX review, UX-11's hero-copy discussion — "The system
  // interviews you" wasn't true for New Resume's key sections before this).
  // Switches to false — permanently, for the rest of this page's life —
  // once PolyInterview finishes (onComplete) or someone bails out early
  // (onSwitchToClassic) to reach the exact same classic stacked-accordion
  // form this page always had, now pre-filled with whatever the interview
  // already collected. Also switched off the moment an import succeeds
  // below: someone who just imported a PDF/docx/txt already has this data,
  // so re-asking "what's your name" in a chat bubble would be worse than
  // the form, not better.
  const [showInterview, setShowInterview] = useState(true);

  // True only when the interview was actually completed (onComplete), not
  // when someone bailed out early via "Switch to classic form" — set once,
  // read once (by sections 3/4/5's defaultOpen below, at the moment they
  // first mount), so it doesn't need to be reset anywhere. Lets the classic
  // form open on handoff with Work Experience/Education/Achievements
  // collapsed, since the interview already filled them in, while Section 1
  // (profession, contact info — none of which the interview asks) and
  // Section 2 (template) stay open, since those still need attention either
  // way. A mid-interview bailout skips this because whatever's in
  // experience/education at that point is likely incomplete and worth
  // leaving visible rather than tucked away.
  const [interviewJustCompleted, setInterviewJustCompleted] = useState(false);

  // Checked up front, before the form renders at all — the server also
  // rejects a create() past the plan's resume limit (see ResumeService),
  // but that only surfaces as an error after someone has already filled out
  // the entire form and hit "Create my resume". Blocking here instead
  // means they never start filling it out only to be turned away at Save.
  const [limitStatus, setLimitStatus] = useState<{ reached: boolean; planName: string; resumeLimit: number } | null>(null);

  // Whether this account had zero resumes *before* this create — the gate
  // for FirstResumeEmailPreferencesModal below. Fetched once on mount
  // rather than derived from limitStatus's `remaining`, since `remaining`
  // is null for an unlimited plan and wouldn't distinguish "first resume
  // ever" from "5th resume on an unlimited plan."
  const [hadNoResumesBeforeCreate, setHadNoResumesBeforeCreate] = useState(false);

  useEffect(() => {
    resumeApi
      .list()
      .then((res) => setHadNoResumesBeforeCreate(res.resumes.length === 0))
      .catch(() => {});
  }, []);

  // One templateKey per profession — the most-used non-Classic template for
  // that profession, once it clears a minimum sample size. Feeds the dot
  // rendered in the template picker below (see popularTemplates on the worker).
  const [popularTemplates, setPopularTemplates] = useState<Record<string, string>>({});
  // Feeds TemplateUpgradeModal's price line — see ResumeEditPage.tsx's
  // identical fields for why this is fetched once here rather than per-click.
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [lockedTemplateModal, setLockedTemplateModal] = useState<{ name: string; tier: SubscriptionTier } | null>(null);

  useEffect(() => {
    catalogApi.listPlans().then((res) => setPlans(res.plans)).catch(() => {});
  }, []);

  useEffect(() => {
    catalogApi
      .dashboardSummary()
      .then((res) => {
        const { unlimited, remaining, planName, resumeLimit } = res.subscription;
        setLimitStatus({ reached: !unlimited && remaining !== null && remaining <= 0, planName, resumeLimit });
      })
      .catch(() => setLimitStatus({ reached: false, planName: "", resumeLimit: 0 }));
  }, []);

  // The photo upload only applies to templates that actually render a photo
  // (Portrait, Designer, Monochrome, Showcase) — hidden for every other template.
  const PHOTO_FAMILIES = ["photo-banner-sidebar", "corner-photo-sidebar", "photo-sidebar-underline", "pill-grid-cards", "photo-header-list", "dark-card-grid", "bordered-ledger"];
  const usesPhoto = PHOTO_FAMILIES.includes(getTemplateStyle(templateKey).family);

  // "Generate AI cover letter" is only offered for Premium-tier templates —
  // enforced again server-side (see ResumeService), this just keeps the
  // checkbox from appearing for a template that can't use it.
  const selectedTemplateIsPremium = templates.find((t) => t.key === templateKey)?.category === "premium";

  // Gate for both "Import an existing resume" and "Generate from keywords" —
  // same Professional/Premium tier as Resume Import (see worker's
  // ResumeImportController/AchievementGenerateController).
  const canUseAiAssist = user?.subscriptionTier === "professional" || user?.subscriptionTier === "premium";

  useEffect(() => {
    catalogApi.listProfessions().then((res) => {
      setProfessions(res.professions);
      // Prefer the profession the user picked at signup (User.profession —
      // see AuthService.register) over the catalog's first entry, so a
      // Sales signup doesn't land on "Software Engineer" by default just
      // because it happens to sort first. Falls back to the old behavior
      // if the account has no profession on file (e.g. pre-dates this
      // signup field, or it was left blank) or if that value somehow isn't
      // a real catalog key.
      const fromSignup = user?.profession && res.professions.some((p) => p.key === user.profession) ? user.profession : null;
      if (fromSignup) setProfessionKey(fromSignup);
      else if (res.professions.length > 0) setProfessionKey(res.professions[0].key);
    });
    catalogApi.listTemplates().then((res) => setTemplates(res.templates));
    catalogApi.popularTemplatesByProfession().then((res) => setPopularTemplates(res.popularTemplates));
  }, [user?.profession]);

  useEffect(() => {
    if (!professionKey) return;
    setAnswers({});
    catalogApi.getProfessionQuestions(professionKey).then((res) => setProfessionDetail(res.profession));
  }, [professionKey]);

  // Switching to a non-Premium template hides the checkbox — also uncheck
  // it, so it doesn't stay silently "on" in state for a template that can't use it.
  useEffect(() => {
    if (!selectedTemplateIsPremium) setCoverLetterEnabled(false);
  }, [selectedTemplateIsPremium]);

  // Drives each accordion section's progress dot (see CollapsibleSection's
  // `complete` prop) — same lightweight "has anything meaningful been
  // entered" check ResumeEditPage's sectionProgress uses, trimmed to just
  // the sections this page has.
  // requiredComplete/requiredTotal mirror ResumeEditPage's sectionProgress —
  // only the sections that meaningfully affect the generated resume (Info,
  // Work Experience, Education, Highlights & Achievements) count toward the
  // fraction. Awards and "Answer a few questions" are explicitly optional on
  // this page (see their hero-note copy below) — unlike Edit Resume, neither
  // gets a progress glyph here either, so every glyph shown maps 1:1 to the
  // "X of Y sections complete" count instead of a glyph appearing on a
  // section that isn't actually counted.
  const sectionProgress = useMemo(() => {
    const info = fullName.trim() !== "" && contactEmail.trim() !== "" && title.trim() !== "";
    const workExperience = experience.some((e) => e.company.trim() !== "" && e.title.trim() !== "");
    const educationDone = education.some((e) => e.school.trim() !== "" || e.degree.trim() !== "" || e.fieldOfStudy.trim() !== "");
    const achievementsDone = achievements.some(
      (a) => a.challenge.trim() !== "" || a.action.trim() !== "" || a.result.trim() !== ""
    );

    const required = [info, workExperience, educationDone, achievementsDone];

    return {
      info,
      workExperience,
      education: educationDone,
      achievements: achievementsDone,
      requiredComplete: required.filter(Boolean).length,
      requiredTotal: required.length,
    };
  }, [fullName, contactEmail, title, experience, education, achievements]);

  // Same profession-plus-Govt-Contractor-template merge as ResumeEditPage —
  // see config/clearanceQuestion.ts.
  const additionalQuestions = useMemo(
    () => withClearanceQuestion(professionDetail?.questions ?? [], templateKey),
    [professionDetail, templateKey]
  );

  // Live-preview bullets for the achievements entered so far. There's no AI
  // generation step on this page (that happens after creating the resume,
  // on Edit Resume — see ResumeEditPage's "Generate summary/bullets"), so
  // unlike ResumeEditPage this can't read resume.generatedBullets; this
  // computes the same lightweight local conversion the "combine Work
  // Experience with Achievements" preview already uses elsewhere
  // (starBulletFromAchievement — see utils/starBullet.ts) so a highlight
  // typed in here actually shows up on the live preview instead of only
  // appearing after the resume is created and generated.
  const previewBullets = useMemo(
    () => achievements.map(starBulletFromAchievement).filter((b): b is string => !!b),
    [achievements]
  );

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const { resume } = await resumeApi.create({
        fullName,
        contactEmail,
        contactPhone,
        contactLinkedIn,
        photoUrl,
        title: title || `${professionDetail?.label ?? "New"} Resume`,
        profession: professionKey,
        templateKey,
        coverLetterEnabled,
        answers,
        experience,
        education,
        awards,
        achievements,
        certifications,
      });
      // Every subscriber gets a one-time "nice work" nudge (celebrating Poly
      // included) right after their very first resume — shown on the edit
      // page itself (via this router state flag), not as a gate here before
      // navigating, so the "Resume created" moment reads as a
      // straightforward success rather than an interstitial. See
      // FirstResumeEmailPreferencesModal's doc comment — Starter accounts
      // see a shorter version of the same modal (just the celebration, no
      // email-preference toggles, since the weekly digest/AI Resume Refresh
      // nudge are Professional/Premium-only features). Can never resurface
      // on a 2nd+ resume since hadNoResumesBeforeCreate was captured before
      // this create ran.
      navigate(`/resumes/${resume.id}/edit`, {
        // justPublishedResumeId introduces the "Full Circle" concept on
        // every new resume, not just the account's first ever one — the
        // loop is per-resume, so it starts fresh each time. See
        // ResumeEditPage's effect: a one-time toast naming the loop, plus a
        // sessionStorage flag so that resume's badge pulses once on the
        // dashboard (ResumeLoopBadge.tsx). No modal — coexists fine with
        // justCreatedFirstResume, which still shows its own celebration.
        state: {
          ...(hadNoResumesBeforeCreate ? { justCreatedFirstResume: true } : {}),
          justPublishedResumeId: resume.id,
        },
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong creating your resume.");
    } finally {
      setSubmitting(false);
    }
  };

  if (!limitStatus) {
    return (
      <AppShell>
        <ResumeEditSkeleton />
      </AppShell>
    );
  }

  if (limitStatus.reached) {
    return (
      <AppShell>
        <div className="app-page-head">
          <h1>New Resume</h1>
        </div>
        <div className="empty-state">
          <p>
            Your {limitStatus.planName} plan is limited to {limitStatus.resumeLimit} resume(s), and you've reached
            that limit. Upgrade your plan to create another, or delete an existing resume to free up a slot.
          </p>
          <div style={{ display: "flex", gap: 12, justifyContent: "center", marginTop: 16 }}>
            <Link to="/#pricing" className="btn btn-primary">
              Upgrade plan
            </Link>
            <Link to="/dashboard" className="btn btn-ghost">
              Back to dashboard
            </Link>
          </div>
        </div>
      </AppShell>
    );
  }

  // Shared between the sidebar's scrollable preview column and the
  // "Expand" modal's larger copy — same reuse pattern as ResumeEditPage's
  // previewElement, so the two never drift out of sync.
  const previewElement = (
    <ResumePreview
      fullName={fullName}
      contactEmail={contactEmail}
      contactPhone={contactPhone}
      contactLinkedIn={contactLinkedIn}
      photoUrl={photoUrl}
      title={title}
      professionLabel={professionDetail?.label ?? ""}
      templateKey={templateKey}
      templateName={templates.find((t) => t.key === templateKey)?.name}
      summary=""
      bullets={previewBullets}
      experience={experience}
      education={education}
      awards={awards}
      certifications={certifications}
      showSkillsAndTools={templateHasSkillsAndTools(templateKey)}
      securityClearance={answers.clearanceLevel}
      militaryService={answers.military === "Yes"}
    />
  );

  return (
    <AppShell>
      <div className="app-page-head">
        <h1>New Resume</h1>
      </div>
      {error && <div className="form-error">{error}</div>}
      <ResumeImportPanel
        canImport={canUseAiAssist}
        onImported={(data: ImportedResumeData) => {
          // Only overwrite a field the import actually found something for —
          // e.g. contactEmail already defaults to the account's email above,
          // and an empty import result shouldn't blank that out.
          if (data.fullName) setFullName(data.fullName);
          if (data.contactEmail) setContactEmail(data.contactEmail);
          if (data.contactPhone) setContactPhone(data.contactPhone);
          if (data.contactLinkedIn) setContactLinkedIn(data.contactLinkedIn);
          if (data.experience.length > 0) setExperience(data.experience);
          if (data.education.length > 0) setEducation(data.education);
          if (data.awards.length > 0) setAwards(data.awards);
          if (data.achievements.length > 0) setAchievements(data.achievements);
          // See showInterview's own doc comment — an import already has
          // this data, so the interview would just be re-asking for it.
          setShowInterview(false);
        }}
      />
      <div className="builder-grid">
        <div className="builder-panel">
          {showInterview ? (
            <PolyInterview
              fullName={fullName}
              onFullNameChange={setFullName}
              title={title}
              onTitleChange={setTitle}
              experience={experience}
              onExperienceChange={setExperience}
              education={education}
              onEducationChange={setEducation}
              achievements={achievements}
              onAchievementsChange={setAchievements}
              canGenerateAchievements={canUseAiAssist}
              professionLabel={professionDetail?.label ?? ""}
              onSwitchToClassic={() => setShowInterview(false)}
              onComplete={() => {
                setShowInterview(false);
                setInterviewJustCompleted(true);
              }}
            />
          ) : (
          <form onSubmit={onSubmit}>
          <div className="builder-progress">
            <div className="builder-progress-label">
              <span>Resume Build Progress</span>
              {/* "key sections" (not bare "sections", and not "required
                  sections" either) on purpose. The form's numbered headers
                  go 1 through 7 (Info, Template, Work Experience, Education,
                  Highlights & Achievements, Awards, Answer a few questions),
                  but this fraction only ever counts 4 of them: Template
                  always starts pre-selected (nothing to "complete"), and
                  Awards/"Answer a few questions" are explicitly optional
                  (see their own hero-note copy below and sectionProgress's
                  doc comment above) — bare "sections" read as broken math
                  next to 7 visible numbered headers (Sep 2026 UX review,
                  UX-09). "Required" was tried first and rejected (CJ, Sep
                  2026): nothing in onSubmit actually blocks saving/
                  publishing on this count being incomplete, so "required"
                  overstated it — implies a hard gate, like HTML's own
                  `required` attribute blocking submission, that doesn't
                  exist here. "Key" says these are the sections that make a
                  complete, basic resume without claiming anything is
                  enforced. */}
              <span>
                {sectionProgress.requiredComplete} of {sectionProgress.requiredTotal} key sections complete
              </span>
            </div>
            <div className="builder-progress-track">
              <div
                className={`builder-progress-fill${((sectionProgress.requiredComplete / Math.max(1, sectionProgress.requiredTotal)) * 100) >= 100 ? " is-complete" : ""}`}
                style={{ width: `${(sectionProgress.requiredComplete / Math.max(1, sectionProgress.requiredTotal)) * 100}%` }}
              />
            </div>
          </div>

          <div className="builder-toggle-all">
            <button type="button" onClick={() => setForceOpen({ open: true, token: Date.now() })}>
              Expand all
            </button>
            <span aria-hidden="true">·</span>
            <button type="button" onClick={() => setForceOpen({ open: false, token: Date.now() })}>
              Collapse all
            </button>
          </div>

          <CollapsibleSection title="1. Tell us about the role" forceOpen={forceOpen} complete={sectionProgress.info}>
            <div className="field">
              <label>Your full name</label>
              <input value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="e.g. Jordan Lee" required />
            </div>
            <div className="field">
              <label>Email</label>
              <input
                type="email"
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                placeholder="e.g. jordan@example.com"
              />
            </div>
            <div className="field">
              <label>Phone</label>
              <input
                type="tel"
                value={contactPhone}
                onChange={(e) => setContactPhone(formatPhoneNumber(e.target.value))}
                placeholder="e.g. 555-123-4567"
              />
            </div>
            <div className="field">
              <label>LinkedIn URL</label>
              <input
                value={contactLinkedIn}
                onChange={(e) => setContactLinkedIn(e.target.value)}
                placeholder="e.g. https://www.linkedin.com/in/jordanlee"
              />
            </div>
            <div className="field">
              <label>Resume title</label>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                onBlur={(e) => setTitle(titleCase(e.target.value))}
                placeholder="e.g. Cloud Architect Resume"
              />
            </div>
            <div className="field">
              <label>Profession</label>
              <select value={professionKey} onChange={(e) => setProfessionKey(e.target.value)}>
                {professions.map((p) => (
                  <option key={p.key} value={p.key}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
          </CollapsibleSection>

          <CollapsibleSection title="2. Choose a template" forceOpen={forceOpen} defaultOpen={true}>
            <div className="template-choices">
              {templates.map((t) => {
                const locked = !!user && !canUseTemplate(user.subscriptionTier, t.category);
                const tier = CATEGORY_MIN_TIER[t.category];
                const upgradeHint = `Upgrade to ${TIER_LABEL[tier]} to use this template.`;
                const atsSafe = isAtsSafeFamily(getTemplateStyle(t.key).family);
                const isPopular = !!professionKey && popularTemplates[professionKey] === t.key;
                const professionLabel = professions.find((p) => p.key === professionKey)?.label ?? "your profession";
                // Text fallback for the tier dot/ATS tag, which are otherwise
                // color- and (for the dot) aria-hidden-only — so someone
                // relying on a screen reader, or who hasn't learned what the
                // dot colors mean, still gets tier + ATS info via the title.
                const tierNote = `${TIER_LABEL[tier]} template.${atsSafe ? " ATS friendly (single column layout)." : ""}${isPopular ? ` Most popular with ${professionLabel}.` : ""}`;
                return (
                  <span
                    key={t.key}
                    className={`template-pill ${templateKey === t.key ? "active" : ""} ${locked ? "locked" : ""} ${isPopular ? "template-pill-popular" : ""}`}
                    onClick={() => {
                      if (locked) {
                        setLockedTemplateModal({ name: t.name, tier });
                      } else {
                        setTemplateKey(t.key);
                      }
                    }}
                    title={locked ? `${upgradeHint} ${t.description}` : `${tierNote} ${t.description}`}
                  >
                    <span className={`template-pill-tier template-pill-tier-${tier}`} aria-hidden="true" />
                    {atsSafe && <span className="template-pill-ats-dot" aria-hidden="true" />}
                    {t.name}
                    {locked && (
                      <span className="template-pill-lock" aria-hidden="true">
                        🔒
                      </span>
                    )}
                  </span>
                );
              })}
            </div>
            <div className="template-legend">
              <div className="template-legend-dots">
                <span>
                  <span className="template-pill-tier template-pill-tier-starter" aria-hidden="true" />
                  Starter
                </span>
                <span>
                  <span className="template-pill-tier template-pill-tier-professional" aria-hidden="true" />
                  Professional
                </span>
                <span>
                  <span className="template-pill-tier template-pill-tier-premium" aria-hidden="true" />
                  Premium
                </span>
                <span>
                  <span className="template-pill-ats-dot" aria-hidden="true" />
                  ATS friendly
                </span>
              </div>
              <span className="template-pill-popular">Most popular with your profession</span>
            </div>
            {usesPhoto && <PhotoUploader value={photoUrl} onChange={setPhotoUrl} />}
            {selectedTemplateIsPremium && (
              <label className="checkbox-field">
                <input
                  type="checkbox"
                  checked={coverLetterEnabled}
                  onChange={(e) => setCoverLetterEnabled(e.target.checked)}
                />
                Have Poly write a cover letter for this resume
              </label>
            )}
          </CollapsibleSection>

          <CollapsibleSection
            title="3. Work experience"
            forceOpen={forceOpen}
            complete={sectionProgress.workExperience}
            defaultOpen={interviewJustCompleted && experience.length > 0 ? false : undefined}
          >
            <ExperienceEditor experience={experience} onChange={setExperience} />
          </CollapsibleSection>

          <CollapsibleSection
            title="4. Highlights & key achievements"
            forceOpen={forceOpen}
            complete={sectionProgress.achievements}
            defaultOpen={interviewJustCompleted && achievements.length > 0 ? false : undefined}
          >
            <p className="hero-note" style={{ marginBottom: 8 }}>
              Add a quick one line bullet, or describe a challenge, what you did, and the result for a more detailed,
              structured accomplishment; both turn into resume bullets.
            </p>
            {/* Deliberately NOT mirroring Edit Resume's "Combine Work
                Experience with Achievements" checkbox + per-achievement job
                dropdown here — this page is the guided, quick-start flow,
                and asking someone to assign each highlight to a specific
                job before they've even finished entering their work history
                (directly above, in section 3) is the kind of upfront
                complexity that fights the whole point of this page. Same
                "defer it" pattern as the Awards section's own note just
                below. The capability still exists — just from Edit Resume,
                once there's a saved resume and settled job list to link
                against. */}
            <div className="hero-tip-callout">
              <span className="hero-tip-callout-icon" aria-hidden="true">
                💡
              </span>
              <span>
                Want bullets grouped under the specific job they belong to instead of one flat list? You can link
                each highlight to a job from the Edit Resume page once this resume is saved.
              </span>
            </div>
            <AchievementGeneratorPanel
              canGenerate={canUseAiAssist}
              professionLabel={professionDetail?.label ?? ""}
              jobTitle={experience[0]?.title || undefined}
              onGenerated={(generated) => setAchievements((prev) => [...prev, ...generated])}
            />
            <AchievementEditor
              achievements={achievements}
              onChange={setAchievements}
              experience={experience}
              showJobLink={false}
              aiAssist={{ enabled: canUseAiAssist, professionLabel: professionDetail?.label ?? "" }}
            />
          </CollapsibleSection>

          <CollapsibleSection
            title="5. Education"
            forceOpen={forceOpen}
            complete={sectionProgress.education}
            defaultOpen={interviewJustCompleted && education.length > 0 ? false : undefined}
          >
            <EducationEditor education={education} onChange={setEducation} />
          </CollapsibleSection>

          <CollapsibleSection title="6. Certifications & training" forceOpen={forceOpen} defaultOpen={false}>
            <p className="hero-note" style={{ marginBottom: 16 }}>
              Optional: you can always add these later from the Edit Resume page.
            </p>
            <CertificationsEditor certifications={certifications} onChange={setCertifications} />
          </CollapsibleSection>

          <CollapsibleSection title="7. Answer a few questions" forceOpen={forceOpen} defaultOpen={false}>
            <p className="hero-note" style={{ marginBottom: 16 }}>
              Optional: a few profession specific prompts to help sharpen your summary.
            </p>
            {additionalQuestions.length > 0 && (
              <DynamicQuestionForm
                questions={additionalQuestions}
                answers={answers}
                onChange={(key, value) => setAnswers((prev) => ({ ...prev, [key]: value }))}
              />
            )}
          </CollapsibleSection>

          <CollapsibleSection title="8. Awards" forceOpen={forceOpen} defaultOpen={false}>
            <p className="hero-note" style={{ marginBottom: 16 }}>
              Optional: you can always add these later from the Edit Resume page.
            </p>
            <AwardsEditor awards={awards} onChange={setAwards} />
          </CollapsibleSection>

          <button
            className="btn btn-primary btn-block"
            type="submit"
            // Sep 2026 QA pass: a blank full name was silently accepted and
            // replaced with the account's own name server-side (see
            // ResumeService.create's fallback) rather than being called out
            // to the user — required here (plus the input's own `required`
            // attribute above) so submission is blocked with a clear
            // validation message instead.
            disabled={submitting || !professionKey || !fullName.trim()}
            style={{ marginTop: 20 }}
          >
            {submitting ? "Generating your resume…" : "Create my resume"}
          </button>
          </form>
          )}
        </div>

        <div className="preview-col preview-col-scrollable">
          <div className="preview-col-head">
            <span>Live preview</span>
            <button type="button" className="preview-expand-btn" onClick={() => setPreviewExpanded(true)}>
              <span aria-hidden="true">⤢</span> Expand
            </button>
          </div>
          <div className="preview-col-scroll">{previewElement}</div>
        </div>
      </div>
      {previewExpanded && (
        <Modal title="Live preview" wide onClose={() => setPreviewExpanded(false)}>
          {previewElement}
        </Modal>
      )}
      {lockedTemplateModal && (
        <TemplateUpgradeModal
          templateName={lockedTemplateModal.name}
          tier={lockedTemplateModal.tier}
          plans={plans}
          onClose={() => setLockedTemplateModal(null)}
        />
      )}
    </AppShell>
  );
}
