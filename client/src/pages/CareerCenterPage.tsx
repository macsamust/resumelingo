import { Link } from "react-router-dom";
import { useHashScroll } from "../hooks/useHashScroll";
import { useAuth } from "../context/AuthContext";

export interface CareerTopic {
  id: string;
  tag: string;
  title: string;
  /** "Month YYYY" this topic's tips/sources were last checked against current sources — bump whenever the content below actually changes (see the monthly refresh task). */
  updated: string;
  intro: string;
  tips: string[];
  sources: { label: string; url: string }[];
}

/**
 * Content reflects 2026 hiring research (see each topic's "Read more" links
 * for the original reporting) rather than being copied verbatim from any
 * one source — tips are synthesized across multiple reputable outlets so
 * this holds up even as any single article goes stale.
 */
/** Exported so the Premium dashboard's "Resume Tips" and "Career Articles" sections can pull teasers from this same content rather than duplicating it. */
export const TOPICS: CareerTopic[] = [
  {
    id: "resume-tips",
    tag: "01",
    title: "Resume Tips",
    updated: "September 2026",
    intro:
      "Hiring in 2026 has shifted from \"where have you worked\" to \"what can you do, and how fast can you learn.\" The strongest resumes are clean, skills forward, and built around measurable impact rather than a list of duties, and they're now written for an AI reader as much as a human one.",
    tips: [
      "Lead every bullet with a result, not a task: quantify what changed (revenue, time saved, error rate, customer satisfaction) rather than just describing what you were responsible for. Aim to put a real number in most of your bullets, not just one or two standout lines.",
      "Mirror the language in the job posting for your skills and tools, and back it up with a dedicated Skills section. Most ATS platforms now weight that section more heavily than skills mentioned only inside job bullets.",
      "Use a single column layout with standard section headings (Experience, Education, Skills). Heavily designed templates with columns, tables, or graphics often parse incorrectly in ATS software.",
      "Don't force everything onto one page if you have 5+ years of relevant experience. ATS systems score every page equally, and a cramped one pager reads worse than a clean two pager.",
      "Assume an AI layer reads your resume before a person does: more than half of hiring managers now use AI specifically to screen resumes and applications, well up from a year ago, on top of traditional ATS parsing. Keep phrasing literal and specific, and don't submit an unedited AI generated draft. Recruiters increasingly flag generic, overly polished phrasing that isn't backed by specifics.",
      "Never hide keywords in white or zero-opacity text to game the ATS. Modern parsers detect the trick, and getting caught can auto-flag your application as fraudulent instead of boosting your score.",
    ],
    sources: [
      { label: "2026 resumes: what employers look for, Indeed Flex", url: "https://indeedflex.com/blog/for-flexers/2026-resumes-what-employers-look-for/" },
      { label: "ATS Resume Best Practices 2026, Resume Optimizer Pro", url: "https://resumeoptimizerpro.com/blog/ats-friendly-resume-tips" },
      { label: "16 Top Resume Tips to Help You Land a Job in 2026, Coursera", url: "https://www.coursera.org/articles/resume-tips" },
    ],
  },
  {
    id: "interview-tips",
    tag: "02",
    title: "Interview Tips",
    updated: "September 2026",
    intro:
      "Interviews are leaning harder on real time problem solving and behavioral evidence over rehearsed answers, but the fundamentals of structuring a clear, specific answer still decide most outcomes.",
    tips: [
      "Use the STAR method (Situation, Task, Action, Result) for behavioral questions. It keeps your answer concrete instead of drifting into generalities.",
      "Prepare a 60–90 second answer to \"tell me about yourself\" using a Present → Past → Future structure. It's asked in the vast majority of interviews and sets the tone for everything after it.",
      "Have one honest, noncritical weakness ready, paired with what you're actively doing about it. A rehearsed \"I work too hard\" answer reads as evasive.",
      "First impressions form fast. Many interviewers form an initial read in the first couple of minutes, so treat your opening small talk and framing as part of the interview, not a warmup.",
      "Live, real time conversation is carrying more weight than take-home tests or written exercises this year, since it's the one format where an interviewer can watch how you actually reason rather than whether you can paste a prompt into an AI tool. Practice thinking out loud, not just landing on a correct answer.",
      "Expect scenario based and AI adjacent questions (how you'd use AI tools, how you'd handle an ambiguous problem) in addition to classic behavioral prompts. Prepare one story about adapting to a new tool or process.",
    ],
    sources: [
      { label: "25 Common Interview Questions & Answers, Resume-Now", url: "https://www.resume-now.com/job-resources/interviews/interview-questions-and-answers" },
      { label: "Engineering Interview Trends for 2026: What AI Is Changing, Karat", url: "https://karat.com/engineering-interview-trends-2026/" },
      { label: "Job Interview Tips and Tricks 2026, Qwyse", url: "https://www.qwyse.com/hub/learn/job-interview-tips-and-tricks-in-2026-how-to-prepare-and-answer-to-get-hired/" },
    ],
  },
  {
    id: "salary-negotiation",
    tag: "03",
    title: "Salary Negotiation",
    updated: "December 2026",
    intro:
      "Negotiating is expected, not confrontational. Over 70% of hiring managers budget for it. Pay transparency has also gone mainstream in 2026, with many postings now showing a salary range up front, giving you a stronger starting baseline. The leverage you have is highest the moment an offer is made, before you've accepted anything.",
    tips: [
      "Research your number using Glassdoor, Payscale, and LinkedIn Salary, and check the posted pay range on the job listing itself. Most roles now publish one, and it's a more direct anchor than any survey site.",
      "Wait for the offer stage to negotiate. Once an offer is on the table, the employer has already decided you're the right person for the role, which is your strongest leverage point.",
      "Make the case, don't just state the number. Briefly connect your ask to specific strengths and what the employer gains from your track record; candidates who counter with a clear, data backed rationale tend to see meaningfully larger increases than those who counter with a number alone.",
      "If base salary is fixed, negotiate the rest: signing bonus, extra PTO, remote/hybrid flexibility, equity, professional development budget, relocation support, or an earlier performance review all carry real value.",
      "Treat the offer as your biggest raise of the next year. Advertised wages are growing only about 2.5% a year against roughly 3.7% inflation, and most employers are budgeting modest raises for 2027, so a gap you accept now is hard to close later through annual increases.",
      "Know your floor going in, and be willing to walk away if an offer can't meet it. If your number sits well above the posted range, raise it early (at the recruiter screen) rather than waiting for the offer, and don't count on an exception above the top of the band, since it can cap your future increases.",
    ],
    sources: [
      { label: "How To Negotiate Salary After a Job Offer, Indeed", url: "https://www.indeed.com/career-advice/pay-salary/how-to-negotiate-salary" },
      { label: "How to Negotiate Salary: 3 Winning Strategies, Harvard Law PON", url: "https://www.pon.harvard.edu/daily/salary-negotiations/negotiate-salary-3-winning-strategies/" },
      { label: "Knowing When to Walk Away From Salary Negotiations, Payscale", url: "https://www.payscale.com/compensation-trends/knowing-when-to-walk-away-from-salary-negotiations" },
    ],
  },
  {
    id: "career-advice",
    tag: "04",
    title: "Career Advice",
    updated: "September 2026",
    intro:
      "Careers are less linear than they used to be, and titles matter less than the skills and visibility you build along the way. The advice that holds up: get good, get seen, and get sponsored.",
    tips: [
      "Build the skill set of the role one level above yours. It signals readiness before a title change is even on the table.",
      "Create visibility for your work through documentation, updates, and clear communication. Good work that nobody hears about doesn't move careers.",
      "Find a sponsor, not just a mentor. A mentor gives advice, but a sponsor advocates for you in rooms you're not in, which is what actually moves careers from good to exceptional.",
      "Prioritize AI fluency alongside your core craft. Workers with strong AI skills are now commanding roughly a 62% wage premium over peers in the same role without them, according to a global analysis of job postings, up from about 57% a year earlier, and the gap widens the further along you are in your career.",
      "Define what success means to you specifically, on your own terms, rather than defaulting to the next obvious title. It keeps you moving toward something you actually want.",
    ],
    sources: [
      { label: "101 Best Career Tips From Industry Experts, Novorésumé", url: "https://novoresume.com/career-blog/career-tips" },
      { label: "The AI Salary Premium: Market Outlook and Strategic Implications, Robert Walters", url: "https://www.robertwalters.us/insights/hiring-advice/blog/ai-salary-premium.html" },
      { label: "50 Best Pieces of Career Advice, CareerAddict", url: "https://www.careeraddict.com/career-success-tips" },
    ],
  },
  {
    id: "promotion-advice",
    tag: "05",
    title: "Promotion Advice",
    updated: "August 2026",
    intro:
      "Promotions go to people who are already doing pieces of the next job, and who've made sure their manager knows it. Waiting quietly for recognition rarely works.",
    tips: [
      "Master your current role first. Consistently excellent, on time work in your existing job is the baseline, not a bonus, for being considered for the next one.",
      "Tie your work explicitly to business outcomes: revenue, efficiency, customer satisfaction, or cost savings are the language decision makers respond to.",
      "Tell your manager what you want, directly and privately. Ambiguity about your goals means they can't advocate for you even if they'd like to.",
      "Volunteer for stretch assignments that build visible new skills, especially ones that show you can lead or motivate others.",
      "Ask your manager for a regular, explicit check-in on what's standing between you and the next level. Vague annual reviews aren't enough to course correct in time.",
    ],
    sources: [
      { label: "How To Get Promoted at Work: 9 Effective Strategies, Indeed", url: "https://www.indeed.com/career-advice/career-development/how-to-get-promoted-at-work" },
      { label: "How to Get Promoted at Work: 11 Tips, Built In", url: "https://builtin.com/articles/how-to-get-promoted" },
      { label: "How To Get Promoted at Work: The Ultimate Guide, 300 Hours", url: "https://300hours.com/how-to-get-promoted-at-work/" },
    ],
  },
  {
    id: "career-planning",
    tag: "06",
    title: "Career Planning",
    updated: "August 2026",
    intro:
      "Rigid 5 and 10 year plans age poorly when roles and skills shift this fast. The more durable approach is a short horizon plan you revisit often.",
    tips: [
      "Run an honest skills audit, both technical skills and transferable ones like communication, stakeholder management, and learning agility.",
      "Define a direction for the next one to three years without needing every step mapped out. Clarity of direction matters more than a rigid route.",
      "Turn that direction into a structured plan with specific goals and timelines you can actually check yourself against.",
      "Plan month to month, not just annually. A monthly cadence lets you adapt to a fast moving job market instead of working off a plan that's stale by June.",
      "Build in time for rest and boundaries on purpose. A plan that assumes no downtime is a plan you'll abandon under the first sign of burnout.",
      "Expect skills based hiring to keep gaining ground. Most employers now hire off demonstrated skills rather than degrees alone, so your plan should track projects and outcomes you can point to, not just job titles.",
    ],
    sources: [
      { label: "Preparing for a Career Change: Step by Step Guide, Coursera", url: "https://www.coursera.org/articles/career-change" },
      { label: "Workplace trends for 2026: AI, human skills and job market predictions, GMAC", url: "https://www.gmac.com/resources/learners/business-careers/career-planning/workplace-trends-job-market-predictions" },
      { label: "Career Planning Guide 2026, Dinjob", url: "https://dinjob.com/blog/article/career-planning-guide-how-to-choose-change-and-grow-your-career/" },
    ],
  },
  {
    id: "networking",
    tag: "07",
    title: "Networking",
    updated: "August 2026",
    intro:
      "The most effective networkers treat it as an ongoing habit, not an occasional event. A little consistent effort beats an occasional big push every time.",
    tips: [
      "Combine digital and in person: connect online first and deepen it in person, or meet in person and maintain it digitally afterward. Neither alone works as well.",
      "Optimize for quality over quantity. One connection who genuinely knows your work is worth far more than a hundred surface level LinkedIn adds.",
      "Set specific goals for networking activity, like meeting three new contacts in your field this month, rather than treating it as a vague ongoing obligation.",
      "Practice active listening and ask genuinely curious questions. The strongest relationships form around attention, not self-promotion.",
      "Aim for short, regular engagement. Roughly 30 minutes a day of intentional outreach and conversation tends to outperform an occasional multihour push.",
      "Take the numbers seriously. A large share of jobs are still filled through personal connections rather than public postings, and most high earning professionals credit their network as core to their career success.",
    ],
    sources: [
      { label: "6 Simple Networking Tips to Support Your Career Growth, Harvard Business School Online", url: "https://online.hbs.edu/blog/post/professional-networking-tips" },
      { label: "9 Networking Tips to Expand Your Network, Coursera", url: "https://www.coursera.org/articles/networking-tips" },
      { label: "How To Build A Strong Professional Network And Advance Your Career, Forbes", url: "https://www.forbes.com/sites/tracybrower/2026/03/24/a-successful-career-needs-a-strong-network-heres-how-to-build-one/" },
    ],
  },
  {
    id: "recruiters",
    tag: "08",
    title: "Recruiters",
    updated: "August 2026",
    intro:
      "Recruiters are triaging a lot of noise. Being easy to find, easy to understand at a glance, and specific in outreach is what actually gets a response.",
    tips: [
      "Keep your LinkedIn headline specific. Lead with your expertise and tools rather than just a job title, so a recruiter understands your value in one glance.",
      "List at least five to ten relevant skills on your profile and get a few endorsed. Profiles with a complete skills section surface far more often in recruiter searches than sparse ones.",
      "Turn on \"Open to Work\" visible only to recruiters, not your full network, if you're job searching while employed. It keeps your search active without alerting your current employer's network.",
      "Skip generic outreach. Mention something specific (recent company news, a hiring manager's recent post, a concrete team challenge) to show real research and interest.",
      "Ask for referrals wherever you can. Recruiters and hiring managers trust a referral far more than a cold application, and it's consistently the fastest path to a first conversation.",
      "Respond quickly and professionally, even to roles that aren't a fit. Recruiters remember candidates who were easy to work with for the next opportunity.",
    ],
    sources: [
      { label: "15 Expert Tips for Working with a Recruiter, TopResume", url: "https://topresume.com/career-advice/5-tips-for-effectively-working-with-a-recruiter" },
      { label: "Insider Tips to Find and Connect With Recruiters, Boston University Questrom", url: "https://questromfeld.bu.edu/blog/2026/03/12/insider-tips-to-find-and-connect-with-recruiters/" },
      { label: "How to Get Recruiters to Notice You, Scope Recruiting", url: "https://www.scoperecruiting.com/blog/how-to-actually-get-recruiters-to-notice-you" },
    ],
  },
  {
    id: "industry-news",
    tag: "09",
    title: "Industry News",
    updated: "December 2026",
    intro:
      "The market is still in a \"low hire, low fire\" pattern, with layoffs low and workers staying put, but the first signs of a turn are showing heading into 2027: job postings grew year over year in September for the first time since 2022, and economists at Indeed and Glassdoor expect pent up job switching to break loose one way or another next year. Treat any single stat as a snapshot rather than the full picture.",
    tips: [
      "New grad hiring looks set to rebound. NACE's Job Outlook 2027 projects a median 14% increase in hiring for the class of 2027, with starting salaries expected to rise about 4.2%, and just 1% of employers say they're considering replacing entry level workers with AI, down from 11% a year earlier. Read forecasts as directional, not fixed, but the direction has improved.",
      "AI is now standard in recruiting. Most companies use it somewhere in their hiring process, from resume screening to video interview analysis, and skills based hiring (weighing what you can do over where you went to school) is now used by roughly 70% of employers, up from 65% a year earlier.",
      "Conditions vary sharply by sector, so weight industry specific advice over headline national numbers. Healthcare keeps outperforming, accounting for a large share of net job growth even though it's a small slice of total employment, while tech, media, and other white collar sectors remain well below pre pandemic posting levels with longer time to hire.",
      "Hiring is still tilting toward seniority: senior level postings are up about 19% since January 2025 while entry level postings have fallen, alongside the usual mix of inactive \"ghost jobs\" inflating posting counts. If you're early career, lean harder on referrals, internships, and portfolio work to stand out.",
      "AI literacy is becoming a baseline expectation across industries, not just in technical roles, and judgment matters as much as tool skill: employers rank knowing when AI should (and shouldn't) be used as the AI capability they value most in new hires.",
      "More employers are sourcing candidates through social platforms, not just traditional job boards. An active, well kept professional profile is doing more sourcing work than it used to.",
    ],
    sources: [
      { label: "10 Trends Driving The Job Market, Forbes", url: "https://www.forbes.com/sites/bryanrobinson/2026/05/07/10-trends-driving-the-job-market-2026-graduates-need-to-know/" },
      { label: "Employers Expect Hiring, Salaries to Climb for the Class of 2027, NACE", url: "https://www.naceweb.org/job-market/trends-and-predictions/employers-expect-hiring-salaries-to-climb-for-the-class-of-2027" },
      { label: "2027 U.S. Hiring and Worklife Trends Report, Indeed & Glassdoor", url: "https://hiringlab.indeed.com/2026/11/18/indeed-glassdoor-2027-us-hiring-and-worklife-trends-report/" },
    ],
  },
];

/** Career Center is a Professional/Premium perk — Starter ("Basic") accounts and signed-out visitors see one real preview article plus an upgrade prompt instead of the rest. */
const ALLOWED_TIERS = new Set(["professional", "premium"]);

/**
 * The one topic a signed-out visitor or Starter subscriber gets in full —
 * "Resume Tips" specifically because it's first in TOPICS, it's what most
 * footer/nav traffic clicking in from "Resume tips" is actually chasing, and
 * it's the most directly relevant to someone who hasn't built a resume here
 * yet (unlike, say, Salary Negotiation or Recruiters).
 *
 * Before this, CareerCenterPage was a flat wall for anyone not on
 * Professional/Premium — the footer/navbar linked to it as if it were public
 * content ("Resume tips," "Interview tips," styled identically to "How it
 * works" / "Features"), but clicking through revealed zero content of any
 * kind (Sep 2026 UX review, UX-11). This gives that traffic something real
 * to read rather than a bare paywall, which also makes it an actual
 * acquisition tool instead of a dead end.
 */
const PREVIEW_TOPIC_ID = "resume-tips";

function CareerCenterPreview({ signedIn }: { signedIn: boolean }) {
  const previewTopic = TOPICS.find((t) => t.id === PREVIEW_TOPIC_ID)!;
  const remainingTopics = TOPICS.filter((t) => t.id !== PREVIEW_TOPIC_ID);

  return (
    <main className="career-page">
      <section className="career-hero">
        <div className="wrap">
          <div className="section-head">
            <span className="section-tag">Career Center</span>
            <h1>Everything you need between resumes and offers</h1>
            <p>
              Current, practical guidance across the whole job search and career growth journey, pulled together
              from the field's most cited career sites and refreshed as hiring trends shift.
            </p>
          </div>
        </div>
      </section>

      <section>
        <div className="wrap career-sections">
          <article className="career-section" id={previewTopic.id}>
            <span className="career-section-tag">{previewTopic.tag}</span>
            <h2>
              {previewTopic.title} <span className="career-updated">(updated {previewTopic.updated})</span>
            </h2>
            <p className="career-intro">{previewTopic.intro}</p>
            <ul className="career-tips">
              {previewTopic.tips.map((tip, i) => (
                <li key={i}>{tip}</li>
              ))}
            </ul>
            <div className="career-sources">
              <span className="career-sources-label">Read more:</span>
              {previewTopic.sources.map((s) => (
                <a key={s.url} href={s.url} target="_blank" rel="noreferrer">
                  {s.label}
                </a>
              ))}
            </div>
          </article>
        </div>
      </section>

      <section className="features-bg">
        <div className="wrap career-cta">
          <h2>{remainingTopics.length} more guides for Professional and Premium subscribers</h2>
          <p>{remainingTopics.map((t) => t.title).join(", ")} — all kept current as hiring trends shift.</p>
          <div className="career-locked-actions">
            {signedIn ? (
              <Link to="/dashboard" className="btn btn-primary">
                Upgrade my plan
              </Link>
            ) : (
              <>
                <Link to="/signup" className="btn btn-primary">
                  Sign up
                </Link>
                <Link to="/login" className="btn btn-ghost">
                  Log in
                </Link>
              </>
            )}
            <Link to="/#pricing" className="btn btn-ghost">
              See plans & pricing
            </Link>
          </div>
        </div>
      </section>
    </main>
  );
}

export function CareerCenterPage() {
  // So links like /career-center#salary-negotiation (from the footer, the
  // landing page teaser, or elsewhere) land on the right section.
  useHashScroll();
  const { user, loading } = useAuth();

  if (loading) return <div className="spinner-page"><div className="spinner-ring" role="status" aria-label="Loading" /></div>;
  if (!user || !ALLOWED_TIERS.has(user.subscriptionTier)) {
    return <CareerCenterPreview signedIn={!!user} />;
  }

  return (
    <main className="career-page">
      <section className="career-hero">
        <div className="wrap">
          <div className="section-head">
            <span className="section-tag">Career Center</span>
            <h1>Everything you need between resumes and offers</h1>
            <p>
              Current, practical guidance across the whole job search and career growth journey, pulled together
              from the field's most cited career sites and refreshed as hiring trends shift.
            </p>
          </div>
          <nav className="career-toc" aria-label="Career Center topics">
            {TOPICS.map((t) => (
              <a key={t.id} href={`#${t.id}`}>
                {t.title}
              </a>
            ))}
          </nav>
        </div>
      </section>

      <section>
        <div className="wrap career-sections">
          {TOPICS.map((topic) => (
            <article className="career-section" id={topic.id} key={topic.id}>
              <span className="career-section-tag">{topic.tag}</span>
              <h2>
                {topic.title} <span className="career-updated">(updated {topic.updated})</span>
              </h2>
              <p className="career-intro">{topic.intro}</p>
              <ul className="career-tips">
                {topic.tips.map((tip, i) => (
                  <li key={i}>{tip}</li>
                ))}
              </ul>
              <div className="career-sources">
                <span className="career-sources-label">Read more:</span>
                {topic.sources.map((s) => (
                  <a key={s.url} href={s.url} target="_blank" rel="noreferrer">
                    {s.label}
                  </a>
                ))}
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="features-bg">
        <div className="wrap career-cta">
          <h2>Ready to put this into practice?</h2>
          <p>Build a resume that reflects everything above, in minutes.</p>
          <Link to="/signup" className="btn btn-primary">
            Create your resume
          </Link>
        </div>
      </section>
    </main>
  );
}
