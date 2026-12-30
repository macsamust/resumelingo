import { FormEvent, MouseEvent, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { AppShell } from "../components/layout/AppShell";
import { CollapsibleSection, ForceOpenSignal } from "../components/builder/CollapsibleSection";
import { DynamicQuestionForm } from "../components/builder/DynamicQuestionForm";
import { ExperienceEditor } from "../components/builder/ExperienceEditor";
import { EducationEditor } from "../components/builder/EducationEditor";
import { CopyFromResume } from "../components/builder/CopyFromResume";
import { AwardsEditor } from "../components/builder/AwardsEditor";
import { AchievementEditor } from "../components/builder/AchievementEditor";
import { AchievementGeneratorPanel } from "../components/builder/AchievementGeneratorPanel";
import { SkillsAndToolsEditor } from "../components/builder/SkillsAndToolsEditor";
import { LanguagesEditor } from "../components/builder/LanguagesEditor";
import { CertificationsEditor } from "../components/builder/CertificationsEditor";
import { ReferencesEditor } from "../components/builder/ReferencesEditor";
import { PhotoUploader } from "../components/builder/PhotoUploader";
import { isRealContactValue, ResumePreview } from "../components/builder/ResumePreview";
import { ResumeQrCode } from "../components/builder/ResumeQrCode";
import { ResumeEditSkeleton } from "../components/common/ResumeEditSkeleton";
import { Modal } from "../components/common/Modal";
import { TextPromptDialog } from "../components/common/TextPromptDialog";
import { useToast } from "../components/common/Toast";
import { TemplateUpgradeModal } from "../components/builder/TemplateUpgradeModal";
import { FirstResumeEmailPreferencesModal } from "../components/builder/FirstResumeEmailPreferencesModal";
import { CareerLoopIntroModal } from "../components/builder/CareerLoopIntroModal";
import { VersionHistoryPanel } from "../components/common/VersionHistoryPanel";
import { PolyAnimated } from "../components/brand/PolyAnimated";
import { ApiError, authApi, careerLoopApi, catalogApi, resumeApi } from "../api";
import { useAuth } from "../context/AuthContext";
import { canUseTemplate, CATEGORY_MIN_TIER, TIER_LABEL, templateHasSkillsAndTools } from "../utils/templateAccess";
import { slugify, titleCase, formatPhoneNumber } from "../utils/textFormat";
import { canUseVisibility, VISIBILITY_LABEL, VISIBILITY_MIN_TIER } from "../utils/visibilityAccess";
import { getTemplateStyle } from "../config/templateStyles";
import { buildResumeTextBlob, isAtsSafeFamily, matchKeywords, runHealthChecks } from "../utils/atsCheck";
import { CLEARANCE_OPTIONS, REMOTE_PREFERENCE_OPTIONS, WORK_AUTHORIZATION_OPTIONS } from "../config/recruiterOptions";
import { withClearanceQuestion } from "../config/clearanceQuestion";
import { generateId } from "../utils/id";
import {
  AchievementEntry,
  AwardEntry,
  EducationEntry,
  CertificationEntry,
  LanguageEntry,
  LinkVisibility,
  ProfessionDefinition,
  ProfessionSummary,
  ReferenceEntry,
  Resume,
  SkillOrTool,
  SubscriptionPlan,
  SubscriptionTier,
  TemplateDefinition,
  WorkExperienceEntry,
} from "../types";

/** Display order for the Link visibility <select> — cheapest/most-available tier first. */
const VISIBILITY_OPTIONS: LinkVisibility[] = ["public", "private", "password"];

/** "2024-06-01T14:30:00.000Z" -> "2024-06-01T14:30" (local time) for a `<input type="datetime-local">`'s value. Empty string for a missing/invalid input. */
function isoToDatetimeLocal(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function ResumeEditPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const { user, refresh } = useAuth();
  const { showToast } = useToast();
  const [resume, setResume] = useState<Resume | null>(null);
  // Set only on the navigate() call right after creating a Professional/
  // Premium account's very first resume — see ResumeBuilderPage.onSubmit.
  // Read once on mount rather than derived from resume count, since that
  // would keep being true (or false) on every future visit to this same
  // resume; router state only exists for this one navigation.
  const [showFirstResumePrompt, setShowFirstResumePrompt] = useState(
    () => (location.state as { justCreatedFirstResume?: boolean } | null)?.justCreatedFirstResume === true
  );
  // Housekeeping nudge after landing here via the "Get your branded link"
  // clone (see handleBrandedClone below) — the original resume this was
  // cloned from is deliberately untouched, so it's easy to end up with two
  // near-duplicate resumes without realizing the old one is now redundant.
  // Router state only, same intent as justCreatedFirstResume above, but read
  // via an effect keyed on `id` rather than a lazy useState initializer:
  // that navigate() goes from this same page (resume A) to this same page
  // (resume B) — React Router keeps ResumeEditPage mounted across that,
  // param change only, so a lazy initializer (which only ever runs on true
  // mount) would've already run and missed it. justCreatedFirstResume gets
  // away with the lazy-initializer pattern only because it's always reached
  // from a genuinely different page (ResumeBuilderPage), which does mount
  // this component fresh.
  const [clonedFromTitle, setClonedFromTitle] = useState<string | undefined>(undefined);
  useEffect(() => {
    const fromState = (location.state as { clonedFromTitle?: string } | null)?.clonedFromTitle;
    if (fromState) setClonedFromTitle(fromState);
  }, [id, location.state]);
  // "Full Circle" — the post-publish modal (see
  // docs/full-circle-coach-build-brief.md's revision history: this went
  // through a dashboard checklist card, then a plain toast, before landing
  // here — a modal, same as the very first version, but built from the
  // same narrative "journey" ledger classes as ResumeLoopBadge.tsx's
  // popover instead of a locked checklist, so the introduction and the
  // ongoing per-resume badge speak the same visual language). Rendered
  // once, right after ResumeBuilderPage creates a new resume. Also sets a
  // short-lived sessionStorage flag so that resume's badge pulses once the
  // first time it's actually seen on the dashboard afterward.
  const [showLoopIntro, setShowLoopIntro] = useState(false);
  useEffect(() => {
    const justPublishedResumeId = (location.state as { justPublishedResumeId?: string } | null)
      ?.justPublishedResumeId;
    if (!justPublishedResumeId || justPublishedResumeId !== id) return;
    careerLoopApi
      .getProgress(id)
      .then(() => {
        setShowLoopIntro(true);
        sessionStorage.setItem(`resumelingo:loop-pulse:${id}`, "1");
      })
      .catch(() => {
        // CAREER_LOOP_ENABLED is off — say nothing, same as every other
        // Full Circle surface staying invisible while the flag is off.
      })
      .finally(() => {
        // Clears router state so a page refresh doesn't re-show this — same
        // reasoning as showFirstResumePrompt's onClose elsewhere in this
        // file. Safe even when justCreatedFirstResume was also set: that
        // flag was already captured into React state above by this point.
        navigate(location.pathname, { replace: true, state: {} });
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [professions, setProfessions] = useState<ProfessionSummary[]>([]);
  const [professionKey, setProfessionKey] = useState("");
  const [professionDetail, setProfessionDetail] = useState<ProfessionDefinition | null>(null);
  // label (lowercased) -> category, from this profession's own curated
  // Skills & Tools suggestions (the same admin-maintained list
  // SkillsAndToolsEditor's own picker uses to split "Skills" from "Tools").
  // Used below by addKeywordToSkills so a missing ATS keyword that happens
  // to already be a known tool (e.g. "Salesforce", "Figma") lands in the
  // right bucket instead of always being guessed as a skill.
  const [skillSuggestionCategoryByLabel, setSkillSuggestionCategoryByLabel] = useState<Map<string, "skill" | "tool">>(
    new Map()
  );
  useEffect(() => {
    if (!professionKey) return;
    let cancelled = false;
    catalogApi
      .listSkillSuggestions(professionKey)
      .then((res) => {
        if (cancelled) return;
        setSkillSuggestionCategoryByLabel(
          new Map(res.skillSuggestions.map((s) => [s.label.toLowerCase(), s.category] as const))
        );
      })
      .catch(() => {
        if (!cancelled) setSkillSuggestionCategoryByLabel(new Map());
      });
    return () => {
      cancelled = true;
    };
  }, [professionKey]);
  const [templates, setTemplates] = useState<TemplateDefinition[]>([]);
  // One templateKey per profession — the most-used non-Classic template for
  // that profession, once it clears a minimum sample size. Feeds the dot
  // rendered in the template picker below (see popularTemplates on the worker).
  const [popularTemplates, setPopularTemplates] = useState<Record<string, string>>({});
  // Feeds TemplateUpgradeModal's price line — fetched once alongside the
  // other catalog data below, not per-click, since clicking several locked
  // templates in a row shouldn't refetch pricing every time.
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  // Which locked template pill was just clicked, if any — see
  // TemplateUpgradeModal.tsx. Previously that click was a true no-op.
  const [lockedTemplateModal, setLockedTemplateModal] = useState<{ name: string; tier: SubscriptionTier } | null>(null);
  const [fullName, setFullName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [contactLinkedIn, setContactLinkedIn] = useState("");
  const [photoUrl, setPhotoUrl] = useState("");
  const [title, setTitle] = useState("");
  // Optional public-facing headline override (Sep 2026, UX-07) — see
  // types/index.ts Resume.headline. Blank means "fall back to title", same
  // convention as the server's displayHeadline getter.
  const [headline, setHeadline] = useState("");
  const [templateKey, setTemplateKey] = useState("");
  const [visibility, setVisibility] = useState<LinkVisibility>("public");
  // Blank means "leave the existing password alone" (Sep 2026 fix — this
  // used to always send whatever was in this field, including blank, which
  // silently overwrote a working password to an unusable empty one on any
  // unrelated autosave; see buildSavePayload below and ResumeUpdateInput's
  // accessPassword handling on the server). Same "never redisplay a saved
  // secret, blank input means unchanged" convention as recruiterAccessCode.
  const [accessPassword, setAccessPassword] = useState("");
  // Local-time "datetime-local" input value, converted to/from ISO on load/save.
  const [accessPasswordExpiresAt, setAccessPasswordExpiresAt] = useState("");
  // Sep 2026 QA pass (ticket S9): resend action for the Public/Password
  // visibility options being locked behind email verification below —
  // mirrors AppShell's VerifyEmailBanner rather than building a second
  // resend flow.
  const [verifyResending, setVerifyResending] = useState(false);
  const [verifySent, setVerifySent] = useState(false);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [experience, setExperience] = useState<WorkExperienceEntry[]>([]);
  const [education, setEducation] = useState<EducationEntry[]>([]);
  const [awards, setAwards] = useState<AwardEntry[]>([]);
  const [achievements, setAchievements] = useState<AchievementEntry[]>([]);
  const [skillsAndTools, setSkillsAndTools] = useState<SkillOrTool[]>([]);
  const [languages, setLanguages] = useState<LanguageEntry[]>([]);
  const [certifications, setCertifications] = useState<CertificationEntry[]>([]);
  const [coverLetterEnabled, setCoverLetterEnabled] = useState(false);
  const [jobDescription, setJobDescription] = useState("");
  const [recruiterModeEnabled, setRecruiterModeEnabled] = useState(false);
  // Blank means "leave the existing code alone" — unlike accessPassword
  // above (which the save payload blanks out to `null` on an empty visible
  // field, a pre-existing quirk left as-is elsewhere on this page), this
  // field is only ever included in the save payload when non-blank (see
  // buildSavePayload below), so it can never accidentally erase a code the
  // owner already set. hasRecruiterAccessCode (loaded from the server) drives
  // the "a code is already set" messaging beneath the input.
  const [recruiterAccessCode, setRecruiterAccessCode] = useState("");
  const [hasRecruiterAccessCode, setHasRecruiterAccessCode] = useState(false);
  // Focus target for scrollToRecruiterAccessCode below — lets a blocked
  // save land the person directly on the field that needs fixing instead
  // of just the top-of-page error banner.
  const recruiterAccessCodeRef = useRef<HTMLInputElement>(null);
  const [recruiterLocation, setRecruiterLocation] = useState("");
  const [recruiterAvailability, setRecruiterAvailability] = useState("");
  const [recruiterClearance, setRecruiterClearance] = useState("");
  const [recruiterWorkAuthorization, setRecruiterWorkAuthorization] = useState("");
  const [recruiterExpectedSalary, setRecruiterExpectedSalary] = useState("");
  const [recruiterRemotePreference, setRecruiterRemotePreference] = useState("");
  const [referencesEnabled, setReferencesEnabled] = useState(false);
  const [references, setReferences] = useState<ReferenceEntry[]>([]);
  const [referencesRecruiterModeOnly, setReferencesRecruiterModeOnly] = useState(false);
  const [combineExperienceFormat, setCombineExperienceFormat] = useState(false);
  // Generated Summary & Bullets editing — deliberately kept outside the big
  // form's isDirty/autosave/localStorage-draft machinery above (see
  // buildSavePayload/handleFormBlur) since it saves itself immediately via
  // its own explicit "Save" / "Reset to auto-generated" actions rather than
  // on blur. See ResumeService.update's summaryManuallyEdited gate — saving
  // here marks the flag so an unrelated Work Experience/achievements/
  // profession/name/title edit elsewhere on this page won't silently
  // regenerate over it afterward.
  const [summaryDraft, setSummaryDraft] = useState("");
  const [bulletsDraftText, setBulletsDraftText] = useState("");
  const [summaryManuallyEdited, setSummaryManuallyEdited] = useState(false);
  const [summarySaving, setSummarySaving] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // Brief celebratory Poly toast after an explicit "Save changes" click —
  // deliberately NOT tied to the on-blur autosave (autoSaveState below),
  // which fires silently and often, so popping Poly up on every single
  // field blur would turn a cute moment into visual noise. Auto-dismisses;
  // see the cleanup effect further down.
  const [showSavedCelebration, setShowSavedCelebration] = useState(false);
  const savedCelebrationTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [loading, setLoading] = useState(true);
  const [forceOpen, setForceOpen] = useState<ForceOpenSignal | undefined>(undefined);
  /** Whether the "Expand" modal (a larger copy of the sidebar's live preview) is open. */
  const [previewExpanded, setPreviewExpanded] = useState(false);
  /** Whether the Sharing section's QR code (ResumeQrCode.tsx) is shown — collapsed by default since most people just want the copyable link, not everyone wants a QR code taking up space. */
  const [showQrCode, setShowQrCode] = useState(false);
  const [showBackToTop, setShowBackToTop] = useState(false);
  // The user's other resumes (this one excluded) — powers "Copy from
  // another resume" in Work Experience/Education and the Company/Title/
  // School autocomplete suggestions below. Fetched once on load; a stale
  // list (from creating another resume in a different tab mid-edit) is an
  // acceptable tradeoff for not re-fetching on every keystroke.
  const [otherResumes, setOtherResumes] = useState<Resume[]>([]);
  // Whether the form currently differs from what's actually saved on the
  // server — drives both the beforeunload warning below and the gate on the
  // on-blur/unmount server autosave, so neither fires when there's nothing
  // to save.
  const [isDirty, setIsDirty] = useState(false);
  // Drives the small status line next to "Save changes" — reflects the
  // on-blur autosave below, separate from `saving` (which is specifically
  // the explicit button's own in-flight state).
  const [autoSaveState, setAutoSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  // True once the form has "settled" after a load — the dirty-tracking
  // effect below fires on that settling too (same dependency list), and
  // that first firing must not count as a real edit or the warning would
  // fire on a page that was never touched.
  const hasSettledRef = useRef(false);

  // Shows the floating "back to top" button once the page's own header has
  // scrolled out of view, so it's not just sitting on top of it uselessly.
  useEffect(() => {
    const onScroll = () => setShowBackToTop(window.scrollY > 400);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // ATS Check is a Premium perk, matching the marketing/pricing copy — see
  // client/src/utils/atsCheck.ts for why this stays entirely client-side
  // (no save, no network call, nothing to protect server-side). Considered
  // extending this to Professional too (Sep 2026 QA pass, since the check
  // itself is cheap to run at any tier) but kept Premium-exclusive per
  // product decision — see TODO.md's "Professional ATS/analytics" entry for
  // the copy-side fix that was made instead.
  const isPremium = user?.subscriptionTier === "premium";

  // Gate for "Generate from keywords" inside Highlights & Key Achievements —
  // same Professional/Premium tier as Resume Import (see worker's
  // AchievementGenerateController).
  const canUseAiAssist = user?.subscriptionTier === "professional" || user?.subscriptionTier === "premium";

  // Version History is now a Premium-only perk (moved off Professional —
  // see TODO.md). Enforced again server-side
  // (see ResumeService.assertVersionHistoryAllowed); this just keeps the
  // section from appearing for an account that can't use it.
  const canUseVersionHistory = isPremium;

  // References moved onto Professional too (previously Premium-only) —
  // same tier as Job Applications/Version History used to be. Enforced
  // again server-side (see ResumeService.update's referencesEnabled gate);
  // this just keeps the section from appearing for an account that can't
  // use it.
  const canUseReferences = user?.subscriptionTier === "professional" || isPremium;

  // QR code (Sharing section) — Professional/Premium only per CJ (Sep 2026);
  // previously ungated for every tier (see ResumeQrCode.tsx's own doc
  // comment, "Prototype... not tier-gated yet"). Same tier line as
  // canUseReferences above.
  const canUseQrCode = user?.subscriptionTier === "professional" || isPremium;

  // UX-08 follow-up (Sep 2026): a Premium account only gets the branded
  // {name}-{title} public link on resumes created after upgrading (see
  // ResumeRepository.generateBrandedSlug) — a resume built before that keeps
  // its old random-looking slug forever unless cloned. That was previously
  // explained only in a buried Help FAQ entry; this surfaces the same fix
  // right next to the actual URL in Sharing instead. The check is a plain
  // "does this slug already start with my slugified name" test rather than a
  // stored flag, since there's no dedicated isBranded column — false
  // negatives (hiding the tip when it'd still help) are fine; a false
  // positive would require the resume's own title to coincidentally start
  // with the subscriber's name, which reads as harmless even if it happened.
  const hasBrandedSlug = !!user?.name && !!resume && resume.slug.startsWith(`${slugify(user.name)}-`);
  const showBrandedLinkTip = isPremium && !!user?.name && !hasBrandedSlug;
  const [showBrandedCloneDialog, setShowBrandedCloneDialog] = useState(false);

  // Left uncaught here, same as DashboardPage's own handleClone — a failure
  // (e.g. the resume-limit cap) needs to reach TextPromptDialog's own error
  // display, right next to the button just clicked, rather than being
  // swallowed here and only shown as an easy-to-miss toast.
  const handleBrandedClone = async (cloneTitle: string) => {
    if (!id) return;
    const { resume: cloned } = await resumeApi.clone(id, { title: cloneTitle });
    setShowBrandedCloneDialog(false);
    showToast("success", `Cloned as "${cloneTitle}" with your branded link.`);
    navigate(`/resumes/${cloned.id}/edit`, { state: { clonedFromTitle: resume?.title } });
  };

  // The photo upload only applies to templates that actually render a photo
  // (Portrait, Designer, Monochrome, Showcase) — hidden for every other template.
  const PHOTO_FAMILIES = ["photo-banner-sidebar", "corner-photo-sidebar", "photo-sidebar-underline", "pill-grid-cards", "photo-header-list", "dark-card-grid", "bordered-ledger"];
  const usesPhoto = PHOTO_FAMILIES.includes(getTemplateStyle(templateKey || "modern").family);

  // "Generate AI cover letter" is only offered for Premium-tier templates —
  // enforced again server-side (see ResumeService), this just keeps the
  // checkbox from appearing for a template that can't use it.
  const selectedTemplateIsPremium = templates.find((t) => t.key === templateKey)?.category === "premium";

  // "Skills & Tools" availability is per-template, independent of tier
  // category (see templateHasSkillsAndTools) — Federal and Military
  // Transition keep it despite being Professional-tier, and
  // Government/Consulting have it despite never having been Premium.
  // Selections are kept even if the template is switched to one without
  // this section and back, same as every other builder field.
  const usesSkillsAndTools = templateHasSkillsAndTools(templateKey);

  useEffect(() => {
    if (!id) return;
    // Independent of the resume-load Promise.all below — pricing doesn't
    // block anything else from rendering, and a failure here should just
    // leave TemplateUpgradeModal without a price line (still useful) rather
    // than blocking the whole page load.
    catalogApi.listPlans().then((res) => setPlans(res.plans)).catch(() => {});
    Promise.all([
      resumeApi.getById(id),
      catalogApi.listTemplates(),
      catalogApi.listProfessions(),
      resumeApi.list(),
      catalogApi.popularTemplatesByProfession(),
    ])
      .then(([resumeRes, templatesRes, professionsRes, allResumesRes, popularTemplatesRes]) => {
        const r = resumeRes.resume;
        setResume(r);
        setFullName(r.fullName);
        // Filters out placeholder-looking values (e.g. a resume whose
        // contactLinkedIn literally held "[LinkedIn URL — optional]",
        // copied verbatim from a source document's own unfilled form field
        // during AI import — see ResumeImportService's import-time guard
        // and ResumePreview's matching render-time one). Without this, the
        // edit form would keep re-populating that bad text from D1 on every
        // load even after the person deletes it, since deleting only clears
        // local state until a save actually persists the empty value back —
        // sanitizing here means the field starts genuinely empty, so the
        // very next autosave corrects the stored value for good.
        setContactEmail(isRealContactValue(r.contactEmail) ? r.contactEmail : "");
        setContactPhone(isRealContactValue(r.contactPhone) ? r.contactPhone : "");
        setContactLinkedIn(isRealContactValue(r.contactLinkedIn) ? r.contactLinkedIn : "");
        setPhotoUrl(r.photoUrl);
        setTitle(r.title);
        setHeadline(r.headline ?? "");
        setTemplateKey(r.templateKey);
        setVisibility(r.visibility);
        setAccessPasswordExpiresAt(r.accessPasswordExpiresAt ? isoToDatetimeLocal(r.accessPasswordExpiresAt) : "");
        setCoverLetterEnabled(r.coverLetterEnabled);
        setRecruiterModeEnabled(r.recruiterModeEnabled);
        setHasRecruiterAccessCode(r.hasRecruiterAccessCode);
        setRecruiterAccessCode("");
        setRecruiterLocation(r.recruiterLocation);
        setRecruiterAvailability(r.recruiterAvailability);
        setRecruiterClearance(r.recruiterClearance);
        setRecruiterWorkAuthorization(r.recruiterWorkAuthorization);
        setRecruiterExpectedSalary(r.recruiterExpectedSalary);
        setRecruiterRemotePreference(r.recruiterRemotePreference);
        setReferencesEnabled(r.referencesEnabled);
        setReferences(r.references);
        setReferencesRecruiterModeOnly(r.referencesRecruiterModeOnly);
        setCombineExperienceFormat(r.combineExperienceFormat);
        // "Tools Used" is no longer an Additional Details question (tools are
        // added in Skills & Tools now). For a resume that still has an old
        // answer and a template that has Skills & Tools, move those names
        // over as Tools pills (de-duplicated) so nothing is lost. Other
        // templates keep the answer untouched. Applied when the resume is
        // next saved.
        let loadedAnswers = r.answers;
        let loadedSkillsAndTools = r.skillsAndTools;
        const legacyTools = (r.answers.toolsUsed ?? "").trim();
        if (legacyTools && templateHasSkillsAndTools(r.templateKey)) {
          const have = new Set(loadedSkillsAndTools.filter((s) => s.category === "tool").map((s) => s.label.toLowerCase()));
          const moved: SkillOrTool[] = [];
          for (const raw of legacyTools.split(",")) {
            const label = raw.trim().slice(0, 60);
            if (!label || have.has(label.toLowerCase())) continue;
            have.add(label.toLowerCase());
            moved.push({ label, category: "tool" });
          }
          loadedSkillsAndTools = [...loadedSkillsAndTools, ...moved];
          const { toolsUsed: _legacy, ...rest } = r.answers;
          loadedAnswers = rest;
        }
        setAnswers(loadedAnswers);
        // Backfill a stable id onto any job saved before WorkExperienceEntry.id
        // existed, so achievements can link to it via experienceId.
        setExperience(r.experience.map((job) => (job.id ? job : { ...job, id: generateId() })));
        setEducation(r.education);
        setAwards(r.awards);
        setAchievements(r.achievements);
        setSkillsAndTools(loadedSkillsAndTools);
        setLanguages(r.languages);
        setCertifications(r.certifications ?? []);
        setSummaryDraft(r.generatedSummary);
        setBulletsDraftText(r.generatedBullets.join("\n"));
        setSummaryManuallyEdited(r.summaryManuallyEdited);
        setTemplates(templatesRes.templates);
        setProfessions(professionsRes.professions);
        setPopularTemplates(popularTemplatesRes.popularTemplates);
        setProfessionKey(r.profession);
        setOtherResumes(allResumesRes.resumes.filter((other) => other.id !== r.id));

        return catalogApi.getProfessionQuestions(r.profession);
      })
      .then((res) => setProfessionDetail(res.profession))
      .catch(() => setError("Couldn't load this resume."))
      .finally(() => setLoading(false));
  }, [id]);

  // Switching to a non-Premium template hides the checkbox — also uncheck
  // it, so it doesn't stay silently "on" in state for a template that can't
  // use it. Skipped until templates/resume have both loaded, so this
  // doesn't fire (and clobber the loaded value) before selectedTemplateIsPremium
  // is meaningful.
  useEffect(() => {
    if (loading || templates.length === 0) return;
    if (!selectedTemplateIsPremium) setCoverLetterEnabled(false);
  }, [selectedTemplateIsPremium, loading, templates.length]);

  // Switching profession swaps the question set below, so previously answered
  // questions that no longer apply are cleared rather than silently kept.
  const onProfessionChange = (key: string) => {
    setProfessionKey(key);
    setAnswers({});
    catalogApi.getProfessionQuestions(key).then((res) => setProfessionDetail(res.profession));
  };

  // Tracks whether the form has actually changed since it last matched the
  // server. While loading, any firing is just the form settling into place
  // rather than a real edit, so hasSettledRef is reset and the very next
  // firing after that is skipped once rather than marked dirty.
  useEffect(() => {
    if (loading) {
      hasSettledRef.current = false;
      return;
    }
    if (!hasSettledRef.current) {
      hasSettledRef.current = true;
      return;
    }
    setIsDirty(true);
    // A fresh edit makes a stale "Saved"/error message from before
    // misleading — clear it so the status line reflects the current,
    // not-yet-autosaved state until the next save actually completes.
    setAutoSaveState("idle");
  }, [
    loading,
    fullName,
    contactEmail,
    contactPhone,
    contactLinkedIn,
    photoUrl,
    title,
    headline,
    professionKey,
    templateKey,
    visibility,
    accessPassword,
    accessPasswordExpiresAt,
    answers,
    experience,
    education,
    awards,
    achievements,
    skillsAndTools,
    languages,
    certifications,
    coverLetterEnabled,
    recruiterModeEnabled,
    recruiterAccessCode,
    recruiterLocation,
    recruiterAvailability,
    recruiterClearance,
    recruiterWorkAuthorization,
    recruiterExpectedSalary,
    recruiterRemotePreference,
    referencesEnabled,
    references,
    referencesRecruiterModeOnly,
    combineExperienceFormat,
  ]);

  // Warns before closing the tab, refreshing, or navigating to a different
  // site while there are unsaved changes — the autosave above protects the
  // *data*, but without this someone can still close the tab thinking a
  // change was actually saved when it was only saved locally. Browsers
  // ignore any custom message text and show their own wording, but still
  // require `returnValue` to be set for the native prompt to appear.
  useEffect(() => {
    if (!isDirty) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isDirty]);

  // Sep 2026 QA pass (test plan row 25): beforeunload above only fires on an
  // actual page unload (tab close, refresh, typing a new URL, an external
  // link) — it never fires for React Router's client-side navigation, so
  // clicking a sidebar link to Dashboard silently discarded unsaved changes
  // with no warning at all. A `useBlocker`-based fix would be the cleaner
  // long-term answer, but that requires a data router (createBrowserRouter),
  // and this app is on a plain <BrowserRouter> — migrating the whole routing
  // setup is a bigger, riskier change than this bug warrants. Instead, this
  // intercepts clicks on internal links in the capture phase (before
  // react-router-dom's own bubble-phase Link handler ever sees the event),
  // confirms, and only lets the click through if the person actually wants
  // to leave. Known gap: this can't catch the browser's own Back/Forward
  // buttons, since no click is involved there — flagged separately, not
  // fixed here.
  useEffect(() => {
    if (!isDirty) return;
    // globalThis.MouseEvent (the native DOM type), not the React MouseEvent
    // imported above for JSX onClick handlers — this listener is attached
    // directly to `document`, outside React's synthetic event system.
    const handleClick = (e: globalThis.MouseEvent) => {
      // Only a plain left-click should be intercepted — modifier-clicks
      // (open in new tab, etc.) and non-primary buttons never navigate this
      // tab away in the first place.
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const anchor = (e.target as HTMLElement).closest("a");
      if (!anchor || anchor.target === "_blank") return;
      const href = anchor.getAttribute("href");
      if (!href) return;
      let url: URL;
      try {
        url = new URL(href, window.location.href);
      } catch {
        return;
      }
      // External links and same-page anchors (e.g. "#faq") are left alone —
      // beforeunload already covers leaving the site entirely, and a
      // same-page jump isn't a navigation away from this form at all.
      if (url.origin !== window.location.origin || url.pathname === window.location.pathname) return;
      if (!window.confirm("You have unsaved changes. Leave this page without saving?")) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    // Capture phase, not bubble — must run before react-router-dom's own
    // click handler on the <Link>, which calls preventDefault() itself to
    // do its client-side navigation.
    document.addEventListener("click", handleClick, true);
    return () => document.removeEventListener("click", handleClick, true);
  }, [isDirty]);

  // The profession's own Additional Details questions, plus the Govt
  // Contractor template's Clearance Level question when that template is
  // selected — see config/clearanceQuestion.ts.
  const additionalQuestions = useMemo(
    () => withClearanceQuestion(professionDetail?.questions ?? [], templateKey),
    [professionDetail, templateKey]
  );

  // Whether there are actually any Additional Details questions to show —
  // some profession/template combinations have none, in which case that
  // section's progress dot is omitted entirely rather than showing as
  // permanently "incomplete".
  const professionHasQuestions = additionalQuestions.length > 0;

  // Drives both the per-section progress glyphs (CollapsibleSection's
  // `complete` prop) and the "X of Y sections complete" summary near the
  // top of the form. `requiredComplete`/`requiredTotal` only count the
  // sections that meaningfully affect the generated resume — Awards,
  // Languages, Recruiter Mode, References, and Cover Letter are genuinely
  // optional extras, so — matching New Resume's treatment of its own
  // optional sections — they don't get a glyph at all, keeping every glyph
  // shown mapped 1:1 to the fraction instead of one appearing on a section
  // that isn't actually counted.
  const sectionProgress = useMemo(() => {
    const info = fullName.trim() !== "" && contactEmail.trim() !== "" && title.trim() !== "";
    const skills = skillsAndTools.length > 0;
    const workExperience = experience.some((e) => e.company.trim() !== "" && e.title.trim() !== "");
    const educationDone = education.some((e) => e.school.trim() !== "" || e.degree.trim() !== "" || e.fieldOfStudy.trim() !== "");
    const achievementsDone = achievements.some(
      (a) => a.challenge.trim() !== "" || a.action.trim() !== "" || a.result.trim() !== ""
    );
    const additionalDetails = professionHasQuestions
      ? additionalQuestions.some((q) => (answers[q.key] ?? "").trim() !== "")
      : false;

    const required = [info, workExperience, educationDone, achievementsDone];
    if (usesSkillsAndTools) required.push(skills);
    if (professionHasQuestions) required.push(additionalDetails);

    return {
      info,
      skills,
      workExperience,
      education: educationDone,
      achievements: achievementsDone,
      additionalDetails,
      requiredComplete: required.filter(Boolean).length,
      requiredTotal: required.length,
    };
  }, [
    fullName,
    contactEmail,
    title,
    skillsAndTools,
    experience,
    education,
    achievements,
    professionHasQuestions,
    additionalQuestions,
    answers,
    usesSkillsAndTools,
  ]);

  // Autocomplete suggestions for Company/Title (Work Experience) and School
  // (Education) — pulled from this resume's own other rows plus every other
  // resume the user has, via the native <input list="..."> + <datalist>
  // pattern (no client-side fuzzy-matching library needed, the browser
  // handles that). Kept simple as exact distinct strings, sorted for a
  // stable/predictable dropdown order.
  const companySuggestions = useMemo(() => {
    const set = new Set<string>();
    for (const e of experience) if (e.company.trim()) set.add(e.company.trim());
    for (const r of otherResumes) for (const e of r.experience) if (e.company.trim()) set.add(e.company.trim());
    return Array.from(set).sort();
  }, [experience, otherResumes]);

  const titleSuggestions = useMemo(() => {
    const set = new Set<string>();
    for (const e of experience) if (e.title.trim()) set.add(e.title.trim());
    for (const r of otherResumes) for (const e of r.experience) if (e.title.trim()) set.add(e.title.trim());
    return Array.from(set).sort();
  }, [experience, otherResumes]);

  const schoolSuggestions = useMemo(() => {
    const set = new Set<string>();
    for (const e of education) if (e.school.trim()) set.add(e.school.trim());
    for (const r of otherResumes) for (const e of r.education) if (e.school.trim()) set.add(e.school.trim());
    return Array.from(set).sort();
  }, [education, otherResumes]);

  // Recomputed live from whatever's currently in the form — no save needed
  // to see an updated score, and nothing here ever leaves the browser.
  const healthCheck = useMemo(
    () =>
      runHealthChecks({
        contactEmail,
        contactPhone,
        templateFamily: getTemplateStyle(templateKey || "modern").family,
        experience,
        education,
        achievements,
        answers,
        summary: resume?.generatedSummary ?? "",
      }),
    [contactEmail, contactPhone, templateKey, experience, education, achievements, answers, resume?.generatedSummary]
  );

  const keywordMatch = useMemo(() => {
    if (!jobDescription.trim()) return null;
    const resumeText = buildResumeTextBlob({
      title,
      professionLabel: professionDetail?.label ?? resume?.professionLabel ?? "",
      summary: resume?.generatedSummary ?? "",
      bullets: resume?.generatedBullets ?? [],
      experience,
      education,
      awards,
      achievements,
      answers,
      // Was missing entirely — a skill already added here still showed up as
      // "missing" from a pasted job description, which undermined the whole
      // point of the check. Only relevant for templates that have this
      // section at all (see usesSkillsAndTools below).
      skillsAndTools: usesSkillsAndTools ? skillsAndTools : undefined,
      languages,
      certifications,
    });
    return matchKeywords(jobDescription, resumeText);
  }, [
    jobDescription,
    title,
    professionDetail,
    resume,
    experience,
    education,
    awards,
    achievements,
    answers,
    usesSkillsAndTools,
    skillsAndTools,
    languages,
    certifications,
  ]);

  /**
   * Turns a "missing from your resume" keyword into an actual tweak instead
   * of just a fact — adds it straight to Skills & Tools, same click-to-add
   * interaction SkillsAndToolsEditor already uses for its own suggestions.
   * Only offered when the current template has a Skills & Tools section at
   * all (usesSkillsAndTools) — otherwise there's nowhere for this to go.
   *
   * Category is looked up against this profession's own curated Skills &
   * Tools suggestions (skillSuggestionCategoryByLabel, above) rather than
   * always assumed to be "skill" — a missing ATS keyword is just as likely
   * to be a known tool (e.g. "Salesforce," "Figma," "Excel") as a skill, and
   * hardcoding "skill" was silently miscategorizing every tool that came
   * through this path. Falls back to "skill" only when the word isn't in
   * that curated list at all, since there's no reliable way to guess
   * otherwise from a plain word-frequency match.
   */
  const addKeywordToSkills = (word: string) => {
    const label = word.charAt(0).toUpperCase() + word.slice(1);
    const category = skillSuggestionCategoryByLabel.get(word.toLowerCase()) ?? "skill";
    setSkillsAndTools((prev) =>
      prev.some((s) => s.label.toLowerCase() === word.toLowerCase()) ? prev : [...prev, { label, category }]
    );
  };

  // Logs the missing-keyword list (words only — the pasted job description
  // itself never leaves the browser) so the Premium dashboard's Resume
  // Analytics can surface which keywords a user keeps missing across job
  // postings. Debounced so it fires once typing/pasting settles, not on
  // every keystroke; fire-and-forget — a failed log shouldn't interrupt
  // editing, so errors are swallowed rather than surfaced.
  useEffect(() => {
    if (!id || !isPremium || !keywordMatch || keywordMatch.missing.length === 0) return;
    const handle = setTimeout(() => {
      resumeApi.recordKeywordCheck(id, keywordMatch.missing.map((k) => k.word)).catch(() => {});
    }, 1500);
    return () => clearTimeout(handle);
  }, [id, isPremium, keywordMatch]);

  // Shared by the explicit "Save changes" button and the on-blur autosave
  // below, so the two paths can never drift out of sync with each other.
  const buildSavePayload = () => ({
    fullName,
    contactEmail,
    contactPhone,
    contactLinkedIn,
    photoUrl,
    title,
    // Blank means "fall back to title" — send null rather than "" so the
    // server's Resume.displayHeadline `?.trim() || title` fallback is what
    // decides, not an empty-string headline that would technically be "set".
    headline: headline.trim() === "" ? null : headline,
    profession: professionKey,
    templateKey,
    visibility,
    // Omitted entirely (not sent as "") when blank — same "blank means no
    // change" convention as recruiterAccessCode below now, fixed from the
    // old behavior where this always sent whatever was in the field,
    // including blank, silently clearing a working password on any
    // unrelated autosave (see the state declaration's doc comment above).
    ...(visibility === "password" && accessPassword ? { accessPassword } : {}),
    accessPasswordExpiresAt:
      visibility === "password" && accessPasswordExpiresAt ? new Date(accessPasswordExpiresAt).toISOString() : null,
    coverLetterEnabled,
    recruiterModeEnabled,
    // Omitted entirely (not sent as "") when blank — blank means "leave the
    // existing code alone," never "clear it." Same convention as
    // accessPassword just above.
    ...(recruiterAccessCode ? { recruiterAccessCode } : {}),
    recruiterLocation,
    recruiterAvailability,
    recruiterClearance,
    recruiterWorkAuthorization,
    recruiterExpectedSalary,
    recruiterRemotePreference,
    combineExperienceFormat,
    answers,
    experience,
    education,
    awards,
    achievements,
    skillsAndTools,
    languages,
    certifications,
    referencesEnabled,
    references,
    referencesRecruiterModeOnly,
  });

  const persist = async () => {
    if (!id) return;
    const { resume: updated } = await resumeApi.update(id, buildSavePayload());
    setResume(updated);
    setIsDirty(false);
    // Blank the input back out and trust the server's hasRecruiterAccessCode
    // flag instead of leaving the typed code sitting in the field — same
    // "never redisplay the secret" treatment as the initial load above, and
    // avoids resending the same code on every subsequent autosave.
    setRecruiterAccessCode("");
    setHasRecruiterAccessCode(updated.hasRecruiterAccessCode);
    // Same treatment as the recruiter code above — never leave a just-typed
    // secret sitting in state after it's been saved, and rely on
    // resume.hasPassword (the render's own indicator) rather than the raw
    // value for "is one set" messaging.
    setAccessPassword("");
  };

  /** Saves the hand-edited Summary/Bullets text and marks it manually edited, so it survives an unrelated content edit elsewhere on this page (see ResumeService.update). */
  const saveSummary = async () => {
    if (!id) return;
    setSummaryError(null);
    setSummarySaving(true);
    try {
      const { resume: updated } = await resumeApi.update(id, {
        generatedSummary: summaryDraft,
        generatedBullets: bulletsDraftText.split("\n").map((l) => l.trim()).filter(Boolean),
        summaryManuallyEdited: true,
      });
      setResume(updated);
      setSummaryDraft(updated.generatedSummary);
      setBulletsDraftText(updated.generatedBullets.join("\n"));
      setSummaryManuallyEdited(updated.summaryManuallyEdited);
    } catch (err) {
      setSummaryError(err instanceof ApiError ? err.message : "Something went wrong saving your summary.");
    } finally {
      setSummarySaving(false);
    }
  };

  /**
   * Regenerates from profession + answers + achievements — discarding any
   * manual edit in the process, if there was one. Same request either way
   * (`{ summaryManuallyEdited: false }`); ResumeService.update's
   * resetToAutoGenerated branch always re-runs the AI generator on this
   * call regardless of whether anything else changed, so since Content
   * Generator moved to real Workers AI this now genuinely produces a
   * different summary/bullets each time, not just the same text restated.
   * Two labels for the one action (see the button below) since "regenerate"
   * and "reset to auto-generated" mean the same thing here, but only one of
   * those readings makes sense depending on whether there's a manual edit
   * to actually discard.
   */
  const regenerateSummary = async () => {
    if (!id) return;
    setSummaryError(null);
    setSummarySaving(true);
    try {
      const { resume: updated } = await resumeApi.update(id, { summaryManuallyEdited: false });
      setResume(updated);
      setSummaryDraft(updated.generatedSummary);
      setBulletsDraftText(updated.generatedBullets.join("\n"));
      setSummaryManuallyEdited(updated.summaryManuallyEdited);
    } catch (err) {
      setSummaryError(err instanceof ApiError ? err.message : "Something went wrong regenerating your summary.");
    } finally {
      setSummarySaving(false);
    }
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!id) return;
    setError(null);

    // Client-side pre-check for the one save-blocking condition we already
    // know the answer to without asking the server (see
    // RecruiterAccessCodeRequiredError server-side): Recruiter Mode is on,
    // but no access code exists yet (blank input) or ever will (no code on
    // file either). Catching it here means a wrong guess never round-trips
    // to the server only to land an error banner at the very top of the
    // page — easy to miss when the person saved from the bottom "Save
    // changes" button on a long form. Goes straight to the field instead.
    if (recruiterModeEnabled && !recruiterAccessCode.trim() && !hasRecruiterAccessCode) {
      setError(
        "Set a recruiter access code before turning on Recruiter Mode — this protects the card's salary, clearance, and work authorization fields from anyone who just has the resume's link."
      );
      scrollToRecruiterAccessCode();
      return;
    }

    setSaving(true);
    try {
      await persist();
      setAutoSaveState("idle");
      setShowSavedCelebration(true);
      if (savedCelebrationTimeoutRef.current) clearTimeout(savedCelebrationTimeoutRef.current);
      savedCelebrationTimeoutRef.current = setTimeout(() => setShowSavedCelebration(false), 2200);
    } catch (err) {
      const message = err instanceof ApiError ? err.message : "Something went wrong saving your resume.";
      setError(message);
      // Same condition can still come back from the server (e.g. a second
      // tab cleared the on-file code between load and save) even past the
      // pre-check above — land on the field either way rather than only
      // the top banner.
      if (err instanceof ApiError && err.status === 400 && message.toLowerCase().includes("recruiter access code")) {
        scrollToRecruiterAccessCode();
      } else {
        document.getElementById("edit-resume-title")?.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    return () => {
      if (savedCelebrationTimeoutRef.current) clearTimeout(savedCelebrationTimeoutRef.current);
    };
  }, []);

  // Autosaves to the server (not just localStorage) as soon as a field
  // loses focus, so "Save changes" becomes a manual fallback rather than
  // the only way changes actually persist. Debounced slightly so tabbing
  // quickly through several fields collapses into one request instead of
  // firing on every single blur. Skipped while an explicit save or another
  // autosave is already in flight (savingInFlightRef), while nothing has
  // actually changed (isDirty), and while a restore/discard decision on a
  // local draft is still pending — same guards the localStorage autosave
  // effect above uses, for the same reasons.
  const autosaveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const savingInFlightRef = useRef(false);

  const handleFormBlur = () => {
    if (autosaveTimeoutRef.current) clearTimeout(autosaveTimeoutRef.current);
    // Debounced (unlike flushPendingAutosave's immediate save below, used
    // when a click is about to take the person somewhere their typed change
    // needs to already be visible) — a plain blur while staying on this page
    // doesn't need to win a race against anything, so waiting briefly here
    // avoids firing a save on every single field-to-field tab press.
    autosaveTimeoutRef.current = setTimeout(flushPendingAutosave, 400);
  };

  // Always holds this render's latest save-relevant values, read from the
  // unmount cleanup below — that cleanup only runs once (empty dep array),
  // so without this it would forever see the very first render's stale
  // isDirty/id/buildSavePayload rather than whatever was true right before
  // the person navigated away.
  const latestSaveStateRef = useRef({ isDirty, id, buildSavePayload });
  latestSaveStateRef.current = { isDirty, id, buildSavePayload };

  useEffect(() => () => {
    if (autosaveTimeoutRef.current) clearTimeout(autosaveTimeoutRef.current);
    // Clicking "View resume" is covered by flushPendingAutosave firing
    // directly on click (that link opens a new tab and leaves this page
    // mounted, so there's no unmount to hook into). But every OTHER way of
    // leaving this page — "Back to dashboard", the navbar, browser back —
    // is a normal in-app navigation that unmounts this component right
    // away, which used to just cancel the pending debounced autosave above
    // outright, silently dropping whatever was just typed (e.g. a language
    // name) if the person navigated away before that timer fired. Firing a
    // final save here instead, straight through the API rather than
    // persist() (whose setResume/setIsDirty calls would warn about setting
    // state on an unmounted component), means the edit survives even when
    // nobody waited around for the debounce or clicked "Save changes".
    const { isDirty, id, buildSavePayload } = latestSaveStateRef.current;
    if (isDirty && id) {
      resumeApi.update(id, buildSavePayload()).catch(() => {});
    }
  }, []);

  const onDelete = async () => {
    if (!id || !confirm("Delete this resume? This cannot be undone.")) return;
    await resumeApi.remove(id);
    navigate("/dashboard");
  };

  if (loading) {
    return (
      <AppShell>
        <ResumeEditSkeleton />
      </AppShell>
    );
  }

  if (!resume) {
    return (
      <AppShell>
        <div className="empty-state">{error || "Resume not found."}</div>
      </AppShell>
    );
  }

  /**
   * Immediately flushes any pending edit to the server (bypassing the
   * normal 400ms blur debounce), used both by that debounce itself and by
   * onViewResume below. Returns the in-flight save promise so a caller that
   * needs to know when it's actually done (onViewResume) can wait on it —
   * plain blur-triggered callers just let it run in the background.
   * No-op (returns undefined) when there's nothing to save.
   */
  const flushPendingAutosave = () => {
    if (autosaveTimeoutRef.current) clearTimeout(autosaveTimeoutRef.current);
    if (savingInFlightRef.current || saving || !isDirty || !id) return undefined;
    savingInFlightRef.current = true;
    setAutoSaveState("saving");
    return persist()
      .then(() => {
        setAutoSaveState("saved");
        setTimeout(() => setAutoSaveState((s) => (s === "saved" ? "idle" : s)), 3000);
      })
      .catch(() => setAutoSaveState("error"))
      .finally(() => {
        savingInFlightRef.current = false;
      });
  };

  /**
   * "View resume" opens the public page in a new tab while this tab stays
   * open and mounted — so it can't fall back on the beforeunload warning,
   * and a plain target="_blank" link firing flushPendingAutosave in
   * parallel with the browser's own navigation was a genuine race: the new
   * tab's fetch of the public resume could (and, in practice, sometimes
   * did) complete before our save finished landing, showing stale data —
   * e.g. a just-picked dropdown value missing until a manual "Save changes"
   * click. Fixed by not letting the browser navigate on its own at all:
   * open a blank tab synchronously, right in this click handler (so it
   * still counts as a direct response to the user's gesture and isn't
   * blocked as a popup), then only point that already-open tab at the
   * public URL once any pending save has actually finished — so the tab
   * shows a brief blank/loading state instead of stale content. `win.opener
   * = null` replicates rel="noopener" (severing the new tab's back-
   * reference to this page) despite not using window.open's own noopener
   * flag, which would otherwise make `win` itself unusable for the
   * deferred navigation below.
   */
  const onViewResume = (e: MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    const url = `/r/${resume.slug}`;
    const win = window.open("", "_blank");
    if (win) win.opener = null;
    const navigate = () => {
      if (win) win.location.href = url;
    };
    const pendingSave = flushPendingAutosave();
    if (pendingSave) pendingSave.finally(navigate);
    else navigate();
  };

  const scrollToAtsCheck = () => {
    setForceOpen({ open: true, token: Date.now() });
    // Let the section actually expand before scrolling to it, otherwise a
    // just-opened section's height isn't accounted for in the scroll target.
    // A single rAF fires right after the browser's next paint, but that
    // paint can still show the section collapsed if CollapsibleSection's own
    // state update hasn't been committed yet — landing the scroll short
    // (e.g. at Work Experience instead of ATS Check) on the first click, and
    // only reaching it on a second click once things had caught up. Nesting
    // a second rAF waits one more frame, by which point CollapsibleSection's
    // now-synchronous (useLayoutEffect-based) open state is guaranteed to
    // have painted, so the scroll target's height is the real, expanded one.
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        document.getElementById("ats-check-section")?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });
  };

  // Same expand-then-scroll shape as scrollToAtsCheck above, landing on the
  // Recruiter Mode section and focusing its access code field directly —
  // this used to only surface as a generic error banner at the very top of
  // the page, easy to miss on a long form saved from the bottom "Save
  // changes" button. See onSubmit's client-side pre-check below, which
  // calls this instead of round-tripping to the server for a condition we
  // already know the answer to client-side.
  const scrollToRecruiterAccessCode = () => {
    setForceOpen({ open: true, token: Date.now() });
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        document.getElementById("recruiter-mode-section")?.scrollIntoView({ behavior: "smooth", block: "start" });
        recruiterAccessCodeRef.current?.focus();
      });
    });
  };

  // Built once and rendered in two places (the sidebar's own scrollable
  // preview column, and — when previewExpanded — a larger copy inside
  // Modal) rather than duplicating the same prop list twice.
  const previewElement = (
    <ResumePreview
      fullName={fullName}
      contactEmail={contactEmail}
      contactPhone={contactPhone}
      contactLinkedIn={contactLinkedIn}
      photoUrl={photoUrl}
      title={title}
      headline={headline}
      professionLabel={professionDetail?.label ?? resume.professionLabel}
      templateKey={templateKey}
      templateName={templates.find((t) => t.key === templateKey)?.name}
      summary={resume.generatedSummary}
      bullets={resume.generatedBullets}
      experience={experience}
      education={education}
      awards={awards}
      achievements={achievements}
      combineExperienceFormat={combineExperienceFormat}
      skillsAndTools={skillsAndTools}
      showSkillsAndTools={usesSkillsAndTools}
      languages={languages}
      certifications={certifications}
      securityClearance={answers.clearanceLevel}
      militaryService={answers.military === "Yes"}
    />
  );

  return (
    <AppShell>
      <div className="app-page-head">
        <h1 id="edit-resume-title">Edit Resume</h1>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <a href={`/r/${resume.slug}`} target="_blank" rel="noreferrer" className="btn btn-ghost" onClick={onViewResume}>
            View resume
          </a>
          <button className="btn btn-ghost" onClick={onDelete}>
            Delete
          </button>
        </div>
      </div>
      {clonedFromTitle && (
        <div className="app-banner app-banner-notice">
          <span>
            Your original resume "{clonedFromTitle}" is unchanged — <Link to="/dashboard">delete it from your dashboard</Link> if
            you don't need it anymore.
          </span>
          <button
            type="button"
            className="app-banner-dismiss"
            aria-label="Dismiss"
            onClick={() => setClonedFromTitle(undefined)}
          >
            ×
          </button>
        </div>
      )}
      {error && <div className="form-error">{error}</div>}
      <form id="resume-edit-form" onSubmit={onSubmit} className="builder-grid" onBlur={handleFormBlur}>
        {/* builder-panel-with-fab: extra bottom padding so the fixed
            back-to-top-fab button (only rendered on this page, once
            showBackToTop flips true) never sits on top of the last lines of
            whichever section happens to be at the bottom of the accordion —
            ATS Check and Recruiter Mode are Premium's last two sections, so
            they were the ones a Sep 2026 QA pass caught it covering. Scoped
            to this page's panel only (via the extra class, see global.css)
            rather than the shared .builder-panel rule, since New Resume
            never renders this button and doesn't need the extra space. */}
        <div className="builder-panel builder-panel-with-fab">
          <button className="btn btn-primary btn-block" type="submit" disabled={saving} style={{ marginBottom: 8 }}>
            {saving ? "Saving…" : "Save changes"}
          </button>

          {autoSaveState !== "idle" && (
            <p className={`autosave-indicator ${autoSaveState === "error" ? "is-error" : ""}`} role="status" aria-live="polite">
              {autoSaveState === "saving" && "Saving…"}
              {autoSaveState === "saved" && "All changes saved"}
              {autoSaveState === "error" && "Couldn't autosave, click Save changes to retry"}
            </p>
          )}

          <div className="builder-progress" style={{ marginTop: 12 }}>
            <div className="builder-progress-label">
              <span>Resume Build Progress</span>
              {/* "key sections" — see New Resume's identical fraction for
                  why (ResumeBuilderPage.tsx, Sep 2026 UX review, UX-09):
                  this page has even more numbered/named sections than New
                  Resume, but the denominator only ever counts the handful
                  that meaningfully affect the generated resume (see
                  sectionProgress's doc comment above). Bare "sections" read
                  as broken arithmetic; "required sections" (tried first,
                  then rejected — CJ, Sep 2026) overstated it, since nothing
                  here blocks saving on this count being incomplete. "Key"
                  says these are the ones that matter without claiming
                  anything is enforced. */}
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

          <CollapsibleSection title="Info" forceOpen={forceOpen} complete={sectionProgress.info}>
            <div className="field">
              <label>Your full name</label>
              <input value={fullName} onChange={(e) => setFullName(e.target.value)} required />
            </div>
            <div className="field">
              <label>Email</label>
              <input type="email" value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} />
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
            {usesPhoto && <PhotoUploader value={photoUrl} onChange={setPhotoUrl} />}
            <div className="field">
              <label>Resume title</label>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                onBlur={(e) => setTitle(titleCase(e.target.value))}
              />
              <p className="hero-note" style={{ margin: "4px 0 0" }}>
                Shows on your My Resumes dashboard — not shown to recruiters unless you leave Public headline blank
                below.
              </p>
            </div>
            <div className="field">
              <label>Public headline (optional)</label>
              <input
                value={headline}
                onChange={(e) => setHeadline(e.target.value)}
                placeholder={title || "Defaults to your resume title"}
              />
              <p className="hero-note" style={{ margin: "4px 0 0" }}>
                What shows under your name on the public link and PDF. Leave blank to use the resume title above.
              </p>
            </div>
            <div className="field">
              <label>Profession</label>
              <select value={professionKey} onChange={(e) => onProfessionChange(e.target.value)}>
                {professions.map((p) => (
                  <option key={p.key} value={p.key}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
          </CollapsibleSection>

          <CollapsibleSection title="Template" forceOpen={forceOpen}>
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
          </CollapsibleSection>

          {/* Directly after Template, above Skills & Tools — CJ: the link
              settings should read as part of "set up this resume" (Info,
              Template, Sharing), not buried below a template-specific
              extra that only some templates even show. Skills & Tools
              moved below this for the same reason it's fine to be lower:
              it's conditional (usesSkillsAndTools) and specific to
              Premium's photo-banner-sidebar family, not something every
              resume has to think about the way Sharing's link/visibility
              is. */}
          <CollapsibleSection title="Sharing" forceOpen={forceOpen}>
            <div className="field">
              <label>Link visibility</label>
              <select value={visibility} onChange={(e) => setVisibility(e.target.value as LinkVisibility)}>
                {VISIBILITY_OPTIONS.map((v) => {
                  const tierLocked = !!user && !canUseVisibility(user.subscriptionTier, v);
                  // Sep 2026 QA pass (ticket S9): Public and Password links
                  // expose the resume outside the account itself, so they
                  // require a verified email — Private never leaves the
                  // account and is unaffected. Server-enforced too (see
                  // ResumeService.assertEmailVerifiedForVisibility); this is
                  // just keeping the UI from offering an option that would
                  // fail on save.
                  const emailLocked = !!user && !user.emailVerified && (v === "public" || v === "password");
                  const locked = tierLocked || emailLocked;
                  return (
                    <option key={v} value={v} disabled={locked}>
                      {VISIBILITY_LABEL[v]}
                      {tierLocked ? ` (requires ${TIER_LABEL[VISIBILITY_MIN_TIER[v]]})` : ""}
                      {!tierLocked && emailLocked ? " (requires verified email)" : ""}
                    </option>
                  );
                })}
              </select>
              <p className="hero-note" style={{ marginTop: 6, marginBottom: 0 }}>
                Starter plans get public links only. Professional adds private links, and Premium adds
                password protected links.
              </p>
              {user && !user.emailVerified && (
                <p className="hero-note" style={{ marginTop: 6, marginBottom: 0 }}>
                  {verifySent
                    ? "Verification email sent. Check your inbox."
                    : "Public and password-protected links require a verified email."}{" "}
                  {!verifySent && (
                    <button
                      type="button"
                      className="app-banner-link"
                      disabled={verifyResending}
                      onClick={async () => {
                        setVerifyResending(true);
                        try {
                          await authApi.resendVerification();
                          setVerifySent(true);
                          refresh();
                        } catch {
                          /* Same fire-and-forget tolerance as AppShell's VerifyEmailBanner — a failed resend isn't worth blocking this form over. */
                        } finally {
                          setVerifyResending(false);
                        }
                      }}
                    >
                      {verifyResending ? "sending…" : "Resend verification email"}
                    </button>
                  )}
                </p>
              )}
            </div>
            {visibility === "password" && (
              <>
                <div className="field">
                  <label>Access password</label>
                  <input
                    value={accessPassword}
                    onChange={(e) => setAccessPassword(e.target.value)}
                    placeholder={resume.hasPassword ? "Leave blank to keep the current password" : "Set a password"}
                    autoComplete="off"
                  />
                  <p className="hero-note" style={{ marginTop: 4 }}>
                    {resume.hasPassword
                      ? "A password is currently set — it won't be shown here again, but leaving this blank keeps it unchanged."
                      : "Required before this link can actually be password protected."}
                  </p>
                </div>
                <div className="field">
                  <label>Link expires (optional)</label>
                  <input
                    type="datetime-local"
                    value={accessPasswordExpiresAt}
                    onChange={(e) => setAccessPasswordExpiresAt(e.target.value)}
                  />
                  <p className="hero-note" style={{ marginTop: 6, marginBottom: 0 }}>
                    {accessPasswordExpiresAt
                      ? "After this time, the link stops working, even with the correct password."
                      : "Leave blank for a link that never expires."}
                  </p>
                  {resume.accessPasswordExpiresAt && new Date(resume.accessPasswordExpiresAt).getTime() < Date.now() && (
                    <p className="form-error" style={{ marginTop: 8, marginBottom: 0 }}>
                      This link's expiration has already passed. It's currently deactivated.
                    </p>
                  )}
                </div>
              </>
            )}
            <p className="hero-note" style={{ marginBottom: 0 }}>
              {window.location.origin}/r/{resume.slug}
            </p>
            {showBrandedLinkTip && (
              <p className="hero-note" style={{ marginTop: 6, marginBottom: 0 }}>
                <button type="button" className="app-banner-link" onClick={() => setShowBrandedCloneDialog(true)}>
                  Get your branded link
                </button>
                {" · "}
                <details style={{ display: "inline" }}>
                  <summary style={{ display: "inline", cursor: "pointer" }}>Want to learn more?</summary>
                  <span style={{ display: "block", marginTop: 4 }}>
                    Premium resumes get a branded link (your name plus the resume title) automatically — but only
                    ones created after you upgraded. This one kept its original link. Cloning it makes a new,
                    separate resume with its own branded link — this resume itself doesn't change, and you can do
                    this again later for any other resume that still has an old-style link.
                  </span>
                </details>
              </p>
            )}
            {canUseQrCode && (
              <>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ marginTop: 8 }}
                  onClick={() => setShowQrCode((v) => !v)}
                  aria-expanded={showQrCode}
                >
                  {showQrCode ? "Hide QR code" : "Show QR code"}
                </button>
                {/* Prototype: a scannable QR code for handing someone a printed
                    resume or business card in person — see ResumeQrCode.tsx's
                    doc comment. Collapsed by default. Professional/Premium
                    only (see canUseQrCode above) — same "just omit it, no
                    upgrade nudge" treatment as the References section below. */}
                {showQrCode && <ResumeQrCode url={`${window.location.origin}/r/${resume.slug}`} />}
              </>
            )}
          </CollapsibleSection>

          {usesSkillsAndTools && (
            <CollapsibleSection title="Skills & Tools" forceOpen={forceOpen} complete={sectionProgress.skills}>
              <p className="hero-note" style={{ marginBottom: 16 }}>
                Click a suggested keyword to add it. Skills and tools are grouped separately in both the picker and
                the resume itself.
              </p>
              <SkillsAndToolsEditor
                professionKey={professionKey}
                professionLabel={professionDetail?.label ?? resume.professionLabel}
                value={skillsAndTools}
                onChange={setSkillsAndTools}
                resumeTitle={title}
                answers={answers}
                canUseAi={canUseAiAssist}
              />
            </CollapsibleSection>
          )}

          <CollapsibleSection title="Work Experience" forceOpen={forceOpen} complete={sectionProgress.workExperience}>
            <CopyFromResume
              otherResumes={otherResumes}
              getItems={(r) => r.experience}
              transform={(entry) => ({ ...entry, id: generateId() })}
              onCopy={(items) => setExperience((prev) => [...prev, ...items])}
              label="Copy work experience from…"
            />
            <ExperienceEditor
              experience={experience}
              onChange={setExperience}
              companySuggestions={companySuggestions}
              titleSuggestions={titleSuggestions}
            />
          </CollapsibleSection>

          <CollapsibleSection title="Highlights & Key Achievements" forceOpen={forceOpen} complete={sectionProgress.achievements}>
            <p className="hero-note" style={{ marginBottom: 16 }}>
              Add a quick one line bullet, or describe a challenge, what you did, and the result for a more detailed,
              structured accomplishment; both turn into resume bullets. Mainly populated by "Import an existing
              resume," but editable here too.
            </p>
            <label className="checkbox-field" style={{ marginBottom: 16 }}>
              <input
                type="checkbox"
                checked={combineExperienceFormat}
                onChange={(e) => setCombineExperienceFormat(e.target.checked)}
              />
              Combine Work Experience with Achievements (nest each bullet under the job it belongs to)
            </label>
            <AchievementGeneratorPanel
              canGenerate={canUseAiAssist}
              professionLabel={professionDetail?.label ?? resume.professionLabel}
              jobTitle={experience[0]?.title || undefined}
              onGenerated={(generated) =>
                setAchievements((prev) => [
                  ...prev,
                  // When "Combine Work Experience with Achievements" is on, land generated
                  // bullets nested under the most recent job (same one used for jobTitle
                  // above) instead of the flat "unlinked" bucket — otherwise every generated
                  // achievement silently skips the nesting the person just turned on, and
                  // has to be re-linked by hand via AchievementEditor's job dropdown.
                  ...(combineExperienceFormat && experience[0]?.id
                    ? generated.map((a) => ({ ...a, experienceId: experience[0].id }))
                    : generated),
                ])
              }
            />
            <AchievementEditor
              achievements={achievements}
              onChange={setAchievements}
              experience={experience}
              showJobLink={combineExperienceFormat}
              aiAssist={{ enabled: canUseAiAssist, professionLabel: professionDetail?.label ?? resume.professionLabel }}
            />
          </CollapsibleSection>

          <CollapsibleSection title="Generated Summary & Bullets" forceOpen={forceOpen}>
            <p className="hero-note" style={{ marginBottom: 16 }}>
              Your Objective/Summary/Profile text and top bullets are written by Poly from your profession, answers,
              and achievements. Don't love the wording? Click Regenerate for a new take, or edit the text
              directly below. Once saved, an edit stays exactly as you write it and won't get regenerated when you
              update Work Experience, Achievements, or any other section, until you reset it back to autogenerated.
            </p>
            {summaryManuallyEdited && (
              <p className="hero-note" style={{ marginBottom: 16, color: "var(--color-accent, #6b5bd6)" }}>
                Manually edited, no longer updates automatically.
              </p>
            )}
            {summaryError && <div className="form-error">{summaryError}</div>}
            <div className="field">
              <label>Summary</label>
              <textarea rows={4} value={summaryDraft} onChange={(e) => setSummaryDraft(e.target.value)} />
            </div>
            <div className="field">
              <label>Bullets (one per line)</label>
              {combineExperienceFormat && (
                <p className="hero-note" style={{ marginBottom: 8 }}>
                  "Combine Work Experience with Achievements" is on above, so your resume shows bullets nested under
                  each job (from Achievements) instead of this flat list. These bullets will still save, but won't
                  appear anywhere until that checkbox is turned off.
                </p>
              )}
              <textarea rows={6} value={bulletsDraftText} onChange={(e) => setBulletsDraftText(e.target.value)} />
            </div>
            <div style={{ display: "flex", gap: 10 }}>
              <button type="button" className="btn btn-primary" onClick={saveSummary} disabled={summarySaving}>
                {summarySaving ? "Saving…" : "Save summary"}
              </button>
              {/* Same action either way (regenerateSummary always sends
                  summaryManuallyEdited: false) — only the label changes,
                  since "regenerate" reads naturally when there's no manual
                  edit to discard, and "reset to auto-generated" reads
                  naturally when there is. Always visible now, not just
                  after a manual edit — previously this button only existed
                  to undo a hand-edit, so there was no way to just ask for a
                  fresh AI attempt on an untouched resume. */}
              <button type="button" className="btn btn-ghost" onClick={regenerateSummary} disabled={summarySaving}>
                {summarySaving ? "Regenerating…" : summaryManuallyEdited ? "Reset to autogenerated" : "Regenerate"}
              </button>
            </div>
          </CollapsibleSection>

          <CollapsibleSection title="Education" forceOpen={forceOpen} complete={sectionProgress.education}>
            <CopyFromResume
              otherResumes={otherResumes}
              getItems={(r) => r.education}
              onCopy={(items) => setEducation((prev) => [...prev, ...items])}
              label="Copy education from…"
            />
            <EducationEditor education={education} onChange={setEducation} schoolSuggestions={schoolSuggestions} />
          </CollapsibleSection>

          <CollapsibleSection title="Certifications & Training" forceOpen={forceOpen}>
            <p className="hero-note" style={{ marginBottom: 16 }}>
              Optional: certifications, licenses, and training courses, one per line.
            </p>
            <CertificationsEditor certifications={certifications} onChange={setCertifications} />
          </CollapsibleSection>

          <CollapsibleSection title="Languages" forceOpen={forceOpen}>
            <p className="hero-note" style={{ marginBottom: 16 }}>
              Optional: list any languages you speak and how fluently.
            </p>
            <LanguagesEditor languages={languages} onChange={setLanguages} />
          </CollapsibleSection>

          <CollapsibleSection
            title="Additional Details"
            forceOpen={forceOpen}
            complete={professionHasQuestions ? sectionProgress.additionalDetails : undefined}
          >
            {additionalQuestions.length > 0 && (
              <DynamicQuestionForm
                questions={additionalQuestions}
                answers={answers}
                onChange={(key, value) => setAnswers((prev) => ({ ...prev, [key]: value }))}
              />
            )}
          </CollapsibleSection>

          {canUseReferences && (
            <CollapsibleSection title="References" forceOpen={forceOpen}>
              <p className="hero-note" style={{ marginBottom: 16 }}>
                Adds a References section to your public resume link. Off by default: nothing appears until you
                turn this on and add at least one reference.
              </p>
              <label className="checkbox-field">
                <input
                  type="checkbox"
                  checked={referencesEnabled}
                  onChange={(e) => setReferencesEnabled(e.target.checked)}
                />
                Add a References section to this resume
              </label>
              {referencesEnabled && (
                <>
                  {/* Recruiter Mode itself is Premium-only (recruiterModeEnabled
                      can only ever be true for a Premium account — see
                      ResumeService.update's tier check), but References moved
                      onto Professional too (see canUseReferences above). A
                      Professional subscriber was seeing this "only show
                      references in Recruiter Mode" option even though they
                      have no way to ever turn Recruiter Mode on — a Premium
                      concept dangling in front of a Pro account with no path
                      to use it. Gate the option itself on isPremium, not just
                      its warning text underneath. */}
                  {isPremium && (
                    <label className="checkbox-field">
                      <input
                        type="checkbox"
                        checked={referencesRecruiterModeOnly}
                        onChange={(e) => setReferencesRecruiterModeOnly(e.target.checked)}
                      />
                      Only add references to Recruiter Mode printout section when selecting "View resume"
                    </label>
                  )}
                  {isPremium && referencesRecruiterModeOnly && !recruiterModeEnabled && (
                    <p className="hero-note" style={{ marginTop: -8, marginBottom: 16, color: "var(--muted)" }}>
                      References won't appear anywhere until Recruiter Mode is also turned on above.
                    </p>
                  )}
                  <ReferencesEditor references={references} onChange={setReferences} />
                </>
              )}
            </CollapsibleSection>
          )}

          <CollapsibleSection title="Awards" forceOpen={forceOpen}>
            <AwardsEditor awards={awards} onChange={setAwards} />
          </CollapsibleSection>

          {isPremium && (
            <div className="builder-divider">
              <span className="builder-divider-label">Premium Tools</span>
            </div>
          )}

          {isPremium && (
            <div id="ats-check-section">
              <CollapsibleSection title="ATS Check" forceOpen={forceOpen}>
                <p className="hero-note" style={{ marginBottom: 16 }}>
                  An ATS (Applicant Tracking System) is the software many employers use to scan and rank resumes
                  before a person ever sees them. This check scores your resume's structure and compares it against a
                  job description's keywords, so you can see how it's likely to hold up.
                </p>
                <div className="ats-score-row">
                  <div className="ats-score-value">{healthCheck.score}%</div>
                  <p className="hero-note" style={{ margin: 0 }}>
                    Health Score: how well this resume's structure holds up to an ATS parser — a different measure
                    from the dashboard's Strength Score, which tracks how much of your profile you've filled in.
                  </p>
                </div>
                <ul className="ats-checklist">
                  {healthCheck.items.map((item) => (
                    <li key={item.id} className={item.passed ? "ats-pass" : "ats-fail"}>
                      <span aria-hidden="true">{item.passed ? "✓" : "✗"}</span> {item.label}
                      {!item.passed && <p className="hero-note" style={{ margin: "4px 0 0" }}>{item.hint}</p>}
                    </li>
                  ))}
                </ul>

                <div className="field" style={{ marginTop: 20 }}>
                  <label>Paste a job description for keyword matching</label>
                  <textarea
                    rows={6}
                    value={jobDescription}
                    onChange={(e) => setJobDescription(e.target.value)}
                    placeholder="Paste the job posting text here…"
                  />
                </div>

                {keywordMatch && (
                  <div className="ats-keyword-results">
                    <div className="ats-score-row" style={{ marginTop: 0, marginBottom: 12 }}>
                      <div className="ats-score-value">
                        {Math.round(
                          (keywordMatch.matched.length / Math.max(1, keywordMatch.matched.length + keywordMatch.missing.length)) *
                            100
                        )}
                        %
                      </div>
                      <p className="hero-note" style={{ margin: 0 }}>
                        Job Match: matched {keywordMatch.matched.length} of{" "}
                        {keywordMatch.matched.length + keywordMatch.missing.length} top keywords from this job
                        description.
                      </p>
                    </div>
                    {keywordMatch.matched.length > 0 && (
                      <div className="ats-keyword-group">
                        <div className="ats-keyword-group-label">Found in your resume</div>
                        <div className="ats-keyword-chips">
                          {keywordMatch.matched.map((k) => (
                            <span key={k.word} className="ats-chip ats-chip-matched">
                              {k.word}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                    {keywordMatch.missing.length > 0 && (
                      <div className="ats-keyword-group">
                        <div className="ats-keyword-group-label">
                          Missing from your resume
                          {usesSkillsAndTools && <span className="hero-note">, click one to add it to Skills & Tools</span>}
                        </div>
                        <div className="ats-keyword-chips">
                          {keywordMatch.missing.map((k) =>
                            usesSkillsAndTools ? (
                              <button
                                type="button"
                                key={k.word}
                                className="ats-chip ats-chip-missing ats-chip-actionable"
                                onClick={() => addKeywordToSkills(k.word)}
                              >
                                {k.word} <span aria-hidden="true">+</span>
                              </button>
                            ) : (
                              <span key={k.word} className="ats-chip ats-chip-missing">
                                {k.word}
                              </span>
                            )
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </CollapsibleSection>
            </div>
          )}

          {isPremium && (
            <div id="recruiter-mode-section">
            <CollapsibleSection title="Recruiter Mode" forceOpen={forceOpen}>
              <p className="hero-note" style={{ marginBottom: 16 }}>
                Adds a candidate summary card to the top of your public resume link: skills (pulled automatically
                from your resume), availability, clearance, location, work authorization, expected salary, and
                remote preference. Every field below is optional and stays off until you turn this on.
              </p>
              <label className="checkbox-field">
                <input
                  type="checkbox"
                  checked={recruiterModeEnabled}
                  onChange={(e) => setRecruiterModeEnabled(e.target.checked)}
                />
                Enable Recruiter Mode for this resume
              </label>
              {recruiterModeEnabled && (
                <>
                  <div className="field">
                    <label>Recruiter access code</label>
                    <input
                      ref={recruiterAccessCodeRef}
                      type="text"
                      value={recruiterAccessCode}
                      onChange={(e) => setRecruiterAccessCode(e.target.value)}
                      placeholder={hasRecruiterAccessCode ? "Leave blank to keep the current code" : "Set a code to share with recruiters"}
                      autoComplete="off"
                    />
                    <p className="hero-note" style={{ marginTop: 4 }}>
                      This card is hidden from anyone viewing your resume link until they enter this code — separate
                      from your resume's own visibility/password setting above, so the link itself can stay public
                      while this card stays just for the recruiters you share the code with.{" "}
                      {hasRecruiterAccessCode
                        ? "A code is currently set."
                        : "Required before Recruiter Mode can be turned on."}
                    </p>
                  </div>
                  <div className="field">
                    <label>Location</label>
                    <input
                      value={recruiterLocation}
                      onChange={(e) => setRecruiterLocation(e.target.value)}
                      placeholder="e.g. Austin, TX (open to relocation)"
                    />
                  </div>
                  <div className="field">
                    <label>Availability</label>
                    <input
                      value={recruiterAvailability}
                      onChange={(e) => setRecruiterAvailability(e.target.value)}
                      placeholder="e.g. Immediately, or 2 weeks notice"
                    />
                  </div>
                  <div className="field">
                    <label>Expected salary</label>
                    <input
                      value={recruiterExpectedSalary}
                      onChange={(e) => setRecruiterExpectedSalary(e.target.value)}
                      placeholder="e.g. $120k–140k"
                    />
                  </div>
                  <div className="field">
                    <label>Security clearance</label>
                    <select value={recruiterClearance} onChange={(e) => setRecruiterClearance(e.target.value)}>
                      {CLEARANCE_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label>Work authorization</label>
                    <select
                      value={recruiterWorkAuthorization}
                      onChange={(e) => setRecruiterWorkAuthorization(e.target.value)}
                    >
                      {WORK_AUTHORIZATION_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label>Remote preference</label>
                    <select
                      value={recruiterRemotePreference}
                      onChange={(e) => setRecruiterRemotePreference(e.target.value)}
                    >
                      {REMOTE_PREFERENCE_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </>
              )}
            </CollapsibleSection>
            </div>
          )}

          {isPremium && selectedTemplateIsPremium && (
            <CollapsibleSection title="Cover Letter" forceOpen={forceOpen}>
              <p className="hero-note" style={{ marginBottom: 16 }}>
                Has Poly write a tailored cover letter alongside this resume. Off by default, turn this on to have one
                written and kept in sync automatically.
              </p>
              <label className="checkbox-field">
                <input
                  type="checkbox"
                  checked={coverLetterEnabled}
                  onChange={(e) => setCoverLetterEnabled(e.target.checked)}
                />
                Have Poly write a cover letter for this resume
              </label>
              {coverLetterEnabled && (
                <>
                  {resume.coverLetterEnabled && resume.generatedCoverLetter ? (
                    <p className="hero-note" style={{ marginTop: 16, whiteSpace: "pre-line", color: "var(--navy-light)" }}>
                      {resume.generatedCoverLetter}
                    </p>
                  ) : (
                    <p className="hero-note" style={{ marginTop: 16 }}>
                      Your cover letter, written by Poly, will appear here after you save.
                    </p>
                  )}
                  <p className="hero-note" style={{ marginTop: 12, marginBottom: 0 }}>
                    Regenerates automatically whenever your name, title, profession, work experience, or answers
                    change.
                  </p>
                </>
              )}
            </CollapsibleSection>
          )}

          {canUseVersionHistory && (
            <CollapsibleSection title="Version History" forceOpen={forceOpen}>
              <p className="hero-note" style={{ marginBottom: 16 }}>
                A version is saved automatically every time you edit and save this resume. Restore any of the last
                10 to undo changes.
              </p>
              {id && <VersionHistoryPanel resumeId={id} />}
            </CollapsibleSection>
          )}

          <button className="btn btn-primary btn-block" type="submit" disabled={saving} style={{ marginTop: 28 }}>
            {saving ? "Saving…" : "Save changes"}
          </button>
        </div>

        <div className="preview-col preview-col-scrollable">
          <div className="preview-col-head">
            <span>Live preview</span>
            <button type="button" className="preview-expand-btn" onClick={() => setPreviewExpanded(true)}>
              <span aria-hidden="true">⤢</span> Expand
            </button>
          </div>
          <div className="preview-col-scroll">
            {isPremium && (
              <div className="ats-mini-card">
                <div className="ats-mini-head">
                  <span>
                    ATS check
                    <span className="info-tooltip" tabIndex={0}>
                      <span className="info-tooltip-icon" aria-hidden="true">?</span>
                      <span className="info-tooltip-bubble" role="tooltip">
                        This check scores your resume's structure and compares it against a job description's
                        keywords, so you can see how it's likely to hold up.
                      </span>
                    </span>
                  </span>
                  <span className="ats-mini-score">{healthCheck.score}%</span>
                </div>
                <ul className="ats-mini-list">
                  {healthCheck.items.slice(0, 3).map((item) => (
                    <li key={item.id} className={item.passed ? "ats-pass" : "ats-fail"}>
                      <span aria-hidden="true">{item.passed ? "✓" : "✗"}</span> {item.label}
                    </li>
                  ))}
                </ul>
                <a
                  href="#ats-check-section"
                  className="ats-mini-link"
                  onClick={(e) => {
                    e.preventDefault();
                    scrollToAtsCheck();
                  }}
                >
                  See full ATS Check ↓
                </a>
              </div>
            )}
            {previewElement}
          </div>
        </div>
      </form>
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
      {showBrandedCloneDialog && (
        <TextPromptDialog
          title="Clone resume"
          message="This creates a new, separate resume with your branded link — this resume itself won't change. Give the clone a title below (it also becomes part of the link)."
          label="Title"
          defaultValue={`${title} (Branded Link)`}
          confirmLabel="Clone"
          onSubmit={handleBrandedClone}
          onCancel={() => setShowBrandedCloneDialog(false)}
          previewLabel="Public link"
          preview={(value) => `${window.location.host}/r/${slugify(user?.name ?? "")}-${slugify(value)}`}
        />
      )}
      {showFirstResumePrompt && (
        <FirstResumeEmailPreferencesModal
          onClose={() => {
            setShowFirstResumePrompt(false);
            // Clears the router state so a page refresh doesn't re-show
            // this — window.history.state otherwise survives a hard reload,
            // unlike React state. Left with justPublishedResumeId cleared
            // too since showLoopSheet was already captured into React
            // state above by this point.
            navigate(location.pathname, { replace: true, state: {} });
          }}
        />
      )}
      <p className="form-footnote">
        <Link to="/dashboard">← Back to dashboard</Link>
      </p>
      {showSavedCelebration && (
        <div className="poly-save-toast" role="status" aria-live="polite">
          <PolyAnimated expression="happy" size={48} decorative />
          <span>Saved! Poly's got your back.</span>
        </div>
      )}
      {!showFirstResumePrompt && showLoopIntro && resume && user && (
        <CareerLoopIntroModal
          resumeId={resume.id}
          resumeSlug={resume.slug}
          subscriptionTier={user.subscriptionTier}
          onClose={() => setShowLoopIntro(false)}
        />
      )}
      {showBackToTop && (
        <button
          type="button"
          className="back-to-top-fab"
          onClick={() => document.getElementById("edit-resume-title")?.scrollIntoView({ behavior: "smooth", block: "start" })}
          title="Back to Edit Resume"
          aria-label="Back to Edit Resume"
        >
          ↑
        </button>
      )}
    </AppShell>
  );
}
