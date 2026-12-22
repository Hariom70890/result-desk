import { useMemo, useState } from 'react';
import {
  Award,
  BarChart3,
  BookOpen,
  CalendarCheck,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  HelpCircle,
  Lock,
  MessageCircle,
  PenLine,
  Phone,
  Printer,
  Search,
  Settings,
  ShieldCheck,
  Smartphone,
  Users,
} from 'lucide-react';
import { triggerPrint } from '../../utils/printHelper';
import { APP_LOGO_SRC } from './PWAInstallUI';

export const SUPPORT_CONTACT = {
  name: 'Hariom Verma',
  phone: '7089008571',
  phoneFormatted: '+91 70890 08571',
  telHref: 'tel:+917089008571',
  whatsappHref: 'https://wa.me/917089008571',
};

interface GuideSection {
  id: string;
  title: string;
  badge: string;
  icon: typeof BookOpen;
  summary: string;
  steps: string[];
  tip?: string;
}

const QUICK_START_STEPS = [
  {
    step: '1',
    title: 'Sign In & Save App',
    desc: 'Enter the Login ID and Password given for your school. Your sign-in stays active automatically across reloads. Add the app to your phone or desktop home screen for one-tap access.',
  },
  {
    step: '2',
    title: 'Verify Profile & Subjects',
    desc: 'Open School Setup to update DISE code, contact, district, block, officers, class subjects, and maximum marks. School Name & Session are locked to admin.',
  },
  {
    step: '3',
    title: 'Add or Import Students',
    desc: 'Go to Students to add records one by one or upload your entire Excel Data Sheet using the built-in template.',
  },
  {
    step: '4',
    title: 'Enter Marks & Attendance',
    desc: 'Pick the class and stream in Marks Entry to enter monthly, term, additional, and co-scholastic marks. Click Save Changes after editing.',
  },
  {
    step: '5',
    title: 'Print A3 Results (BRC)',
    desc: 'Open Result Sheets → Annual Result Sheet for auto-calculated 10/20/60/10% results, rankings, summaries, and official A3 Landscape print/PDF.',
  },
  {
    step: '6',
    title: 'Marksheets, TC & Backup',
    desc: 'Print single or bulk A4 Progress Cards, Marksheets 1–3, Transfer & Character Certificates, and export Excel (.xlsx) backups regularly.',
  },
];

const GUIDE_SECTIONS: GuideSection[] = [
  {
    id: 'login-pwa',
    title: 'Sign In, Security & Adding the App (PWA)',
    badge: 'Access',
    icon: Smartphone,
    summary: 'How to sign in safely, stay logged in across page reloads, and install the app on your device.',
    steps: [
      'Open the app link and enter your school Login ID and Password provided by Hariom Verma.',
      'Your session remains securely signed in even if you refresh or close the tab, until you click Sign Out.',
      'To install on Android / Chrome / Edge: tap the "Add to Device" popup at startup or click "Install App" in the top bar or sidebar.',
      'To install on iPhone / iPad (Safari): tap the Share icon in the browser toolbar, then choose "Add to Home Screen".',
      'Always use the Sign Out button when working on a shared computer or cyber cafe device.',
    ],
    tip: 'If your screen shows "Offline", reconnect to the internet before saving marks or student edits so all updates store safely.',
  },
  {
    id: 'setup',
    title: 'School Setup (Profile, Subjects & Marks Rules)',
    badge: 'Setup',
    icon: Settings,
    summary: 'Configure school header info, Playgroup–12th subjects, streams, max marks, and grade scale.',
    steps: [
      'School Profile tab: update DISE code, medium, block, district, sankul, assembly constituency, phone, email, address, Head of School, Exam In-Charge, and default class.',
      'School Name and Academic Session are protected and can only be updated by the software administrator — contact Hariom Verma if a change is needed.',
      'Subjects & Co-Scholastic tab: select any class (Playgroup to 12th) and stream (for 11th/12th: Science PCM/PCB, Commerce, Arts, Agriculture). Add, rename, or remove main and additional subjects independently for each class.',
      'Marks Setting tab: customize maximum marks for Monthly Tests, Quarterly, Half Yearly (Written + Oral), Pre-Board, Annual Written, Annual Project, and Additional subjects.',
      'Grade Schedule tab: review the official 8-tier grading scale (A+ to E) and 33% passing threshold rules used automatically in all sheets.',
    ],
    tip: 'Always click the Save button inside each setup tab before switching tabs or classes.',
  },
  {
    id: 'students',
    title: 'Students Directory & Excel Import',
    badge: 'Directory',
    icon: Users,
    summary: 'Maintain all students across Playgroup to 12th in one unified register with fast import/export.',
    steps: [
      'All classes for your school are saved together. Use the Class, Stream, Category, Gender, or Search bar at the top to filter.',
      'Click "Add Student" to record Roll Number, Scholar No., Samagra ID, Aadhaar No., PEN, Apaar ID, Name, Parents\' Names, DOB, Gender, Category, Medium, Class, Section, and Stream.',
      'For bulk upload: click "Template" to download a ready-made Excel sheet, fill in student rows, then click "Import Excel" to upload all records at once.',
      'Use "Export .xlsx" anytime to save an Excel copy of your student directory.',
      'Use the edit pencil or trash icon on any row to update details or remove a student (removing a student also removes their marks).',
    ],
    tip: 'Keep Roll Numbers unique per class and format Dates of Birth as DD-MM-YYYY or YYYY-MM-DD for neat marksheet printing.',
  },
  {
    id: 'marks',
    title: 'Marks & Co-Scholastic Entry',
    badge: 'Scoring',
    icon: PenLine,
    summary: 'Record marks for every exam, monthly test, additional subject, and co-scholastic grade cleanly.',
    steps: [
      'Select your Class (and Stream for 11th/12th) from the dropdown in the toolbar.',
      'Switch between five modes: Main · Term Exams, Main · Monthly, Additional · Term, Additional · Monthly, and Co-Scholastic.',
      'For Term Exams, choose Quarterly, Half Yearly, Pre-Board, or Annual. Enter Written and Oral/Project marks directly in the grid.',
      'For Monthly tests, select the month (Apr–Mar) and enter obtained marks out of the configured monthly max.',
      'Watch the green "Save Changes (N)" button at top-right — click it whenever you finish editing rows so every score is saved.',
      'You can also click "Export Marks" to download a sheet, fill it in Excel, and upload it back with "Import Marks".',
    ],
    tip: 'Empty cells do not break calculations; enter 0 only if a student actually appeared and scored zero.',
  },
  {
    id: 'attendance',
    title: 'Attendance & Exam Operations',
    badge: 'Operations',
    icon: CalendarCheck,
    summary: 'Daily/monthly working days, exam P/A attendance, admit cards, date sheets, PTM & distribution sheets.',
    steps: [
      'Monthly Attendance tab: set total Working Days for each month and enter every student\'s present days. Totals and attendance percentages update automatically.',
      'Exam Attendance tab: mark Present (P) or Absent (A) per student and subject for any exam.',
      'Date Sheet tab: enter exam dates, days, and shift timings for every subject and click Save.',
      'Admit Card tab: preview and print individual or class-wide student admit cards including your Date Sheet.',
      'Signature Sheet, Marks Slip, PTM Format, and Marksheet Distribution tabs: ready-to-print A4 sheets with zero app menus or buttons included.',
    ],
  },
  {
    id: 'results',
    title: 'Result Sheets & Official A3 Sheet for BRC',
    badge: 'A3 / BRC',
    icon: BarChart3,
    summary: 'Auto-calculated 10%+20%+60%+10% weightage registers, rankings, summaries, and BRC-ready A3 Landscape exports.',
    steps: [
      'Annual Result Sheet tab displays the complete official BRC format with Student Personal Info, Monthly (10%), Half Yearly (20%), Annual Written, Annual Project (10%), Final Result (100%), Grade, Working Days/Attendance, Students Summary, and Grade-Wise Summary.',
      'For BRC submission, click "A3 PDF (BRC)" or "Print A3 (BRC)" — it formats automatically as A3 Landscape with crisp borders and blank rows hidden.',
      'Exams Result Sheet & Monthly Result Sheet tabs show subject-wise breakdowns for any individual term exam or month.',
      'Merit List ranks top-performing passing students automatically.',
      'Supplementary List shows every student needing a supplementary exam along with the exact subject(s).',
      'Result Summary gives the SC/ST/OBC/GEN Boy-Girl demographic abstract for official reports.',
      'Click "Export .xlsx" to download a complete multi-sheet Excel backup for your school.',
    ],
    tip: 'If printing directly from your browser instead of downloading the A3 PDF, set Paper Size to A3, Layout to Landscape, and uncheck "Headers and footers".',
  },
  {
    id: 'certificates',
    title: 'Marksheets, Progress Cards & TC / CC',
    badge: 'A4 Print',
    icon: Award,
    summary: 'Official full-page A4 Students Progress Cards, term/monthly report cards, and Transfer & Character Certificates.',
    steps: [
      'RSK Marksheet & Marksheet-1 show the complete A4 Students Progress Card including Additional Subjects Performance and Co-Scholastic Areas.',
      'Marksheet-2 uses the same official A4 layout without the Additional Subjects section.',
      'Marksheet-3 provides a compact Quarterly + Half Yearly + Annual simple marksheet.',
      'Report Card (Exams) and Monthly Report Card print single-exam or single-month A4 progress cards.',
      'All marksheets automatically fit on 1 full A4 Portrait page with balanced spacing (adjusting smoothly when classes have fewer or more subjects) and display Class Teacher, Printed Date, Exam In-Charge, and Head Of School at the bottom.',
      'Use "Print Single Marksheet" for the selected student or "Print All Marksheets" for the entire class at once.',
      'TC Generate & Register tab: fill in leaving details to generate a numbered TC saved permanently in your register, then switch to Transfer Certificate or Character Certificate to print on A4.',
    ],
    tip: 'For razor-sharp A4 PDF output, click "Download PDF" inside the Print Preview window.',
  },
  {
    id: 'admin',
    title: 'Master Admin Overview (Owner Only)',
    badge: 'Admin',
    icon: ShieldCheck,
    summary: 'How the software owner manages multiple school accounts, profiles, and logins securely.',
    steps: [
      'Each school sees only its own students, marks, results, and certificates — classes and features work identically for every school.',
      'From the Master Admin Panel, create new schools with Login ID, Password, School Name, Session, and profile details.',
      'Reveal or copy school passwords anytime using the eye and copy buttons (or "Show All Passwords"), or reset a password inside Edit.',
      'Click "Open" on any school row to view and assist inside that school\'s workspace, then click "Back to Admin Panel" when finished.',
      'Use the power toggle to temporarily disable a school login — active sessions for disabled schools are signed out automatically.',
    ],
  },
];

const PRINT_TIPS = [
  'Annual Result Sheet (BRC): Use A3 paper, Landscape orientation, and Margins: Minimal/None (or click "A3 PDF (BRC)" directly).',
  'Marksheets 1–3, Report Cards, TC & CC: Use A4 paper, Portrait orientation (or click "Download PDF" from the Print Preview modal).',
  'In browser print dialog, turn OFF "Headers and footers" and turn ON "Background graphics" for clean borders and shading.',
  'Only the selected result sheet, marksheet, or register is printed — navigation menus and app buttons are automatically excluded.',
  'If an embedded preview window blocks direct printing, use "Download PDF" or "Save Print File (.html)" and print from a normal browser tab.',
];

const FAQ_ITEMS = [
  {
    q: 'Why can\'t I edit School Name or Academic Session in School Setup?',
    a: 'School Name and Academic Session are locked to protect official records and multi-school licensing. Contact Hariom Verma (7089008571) to request an update. You can freely edit DISE code, medium, block, district, address, contact, email, Head of School, Exam In-Charge, and subjects.',
  },
  {
    q: 'I refreshed the page — do I have to sign in again?',
    a: 'No. Your sign-in now stays active automatically for up to 7 days across refreshes and tab restarts until you click Sign Out.',
  },
  {
    q: 'Why is the Annual Result Sheet showing blank or 0 marks?',
    a: 'Confirm you selected the same Class (and Stream for 11th/12th) in both Marks Entry and Result Sheets, and make sure you clicked the green "Save Changes" button after entering marks.',
  },
  {
    q: 'Can I keep data for Playgroup to Class 12th in one school account?',
    a: 'Yes! Every class from Playgroup to 12th (including all 11th/12th streams) is supported inside a single school login, and each class keeps its own subjects and max-marks setup.',
  },
  {
    q: 'How do I take a backup of all my school data?',
    a: 'Click "Export Excel" in the top header (or inside Students, Marks Entry, or Result Sheets) to download a structured .xlsx backup file to your computer or phone.',
  },
  {
    q: 'What if I forget my school Login ID or Password?',
    a: 'Call or WhatsApp Hariom Verma at 7089008571 for quick credential lookup or password reset.',
  },
];

interface UserGuideModuleProps {
  schoolName?: string;
  compactHeader?: boolean;
}

export function UserGuideModule({ schoolName, compactHeader = false }: UserGuideModuleProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedBadge, setSelectedBadge] = useState<string>('ALL');
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
  const [copiedPhone, setCopiedPhone] = useState(false);

  const badges = useMemo(
    () => ['ALL', ...Array.from(new Set(GUIDE_SECTIONS.map((s) => s.badge)))],
    [],
  );

  const filteredSections = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return GUIDE_SECTIONS.filter((sec) => {
      if (selectedBadge !== 'ALL' && sec.badge !== selectedBadge) return false;
      if (!q) return true;
      return (
        sec.title.toLowerCase().includes(q) ||
        sec.summary.toLowerCase().includes(q) ||
        sec.steps.some((step) => step.toLowerCase().includes(q)) ||
        (sec.tip || '').toLowerCase().includes(q)
      );
    });
  }, [searchQuery, selectedBadge]);

  const handleCopyPhone = async () => {
    try {
      await navigator.clipboard.writeText(SUPPORT_CONTACT.phone);
      setCopiedPhone(true);
      window.setTimeout(() => setCopiedPhone(false), 2000);
    } catch {
      // Fallback silently if clipboard permission is blocked
    }
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Header Toolbar */}
      {!compactHeader && (
        <div className="no-print flex flex-col gap-3 border-b border-slate-200 pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-xl font-bold text-slate-900">User Guide &amp; Support</h1>
            <p className="mt-0.5 text-xs text-slate-600">
              Complete step-by-step instructions on how to use every module, print A3/A4 sheets, and contact support.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              triggerPrint(`${schoolName || 'Result_Sheet_2026_27'}_User_Guide`, undefined, 'A4')
            }
            className="inline-flex h-9 sm:h-10 items-center gap-2 rounded-md bg-emerald-800 px-3.5 text-xs font-medium text-white hover:bg-emerald-900 whitespace-nowrap self-start sm:self-auto"
          >
            <Printer className="h-3.5 w-3.5 shrink-0" />
            Print / Save Guide PDF
          </button>
        </div>
      )}

      {/* Prominent Support & Contact Card */}
      <section className="rounded-xl border border-emerald-800/25 bg-gradient-to-br from-emerald-900 via-emerald-800 to-emerald-950 p-4 sm:p-6 text-white shadow-sm">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="flex items-start gap-3.5 min-w-0">
            <img
              src={APP_LOGO_SRC}
              alt="Result Sheet 2026-27 logo"
              referrerPolicy="no-referrer"
              className="h-14 w-14 sm:h-16 sm:w-16 shrink-0 rounded-xl border border-white/25 object-cover shadow-md"
            />
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-200">
                Help Desk &amp; Developer Contact
              </p>
              <h2 className="mt-0.5 text-lg sm:text-xl font-bold tracking-tight text-white">
                {SUPPORT_CONTACT.name}
              </h2>
              <p className="mt-1 font-mono text-base sm:text-lg font-bold tracking-wide text-amber-300">
                {SUPPORT_CONTACT.phoneFormatted}
              </p>
              <p className="mt-1 text-xs text-emerald-100/90 max-w-xl">
                Contact for new school registration, Login ID &amp; password assistance, School Name or Session updates, Excel import help, or technical support.
              </p>
            </div>
          </div>

          <div className="no-print flex flex-wrap items-center gap-2 shrink-0">
            <a
              href={SUPPORT_CONTACT.telHref}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-white px-4 text-xs font-bold text-emerald-950 shadow-xs hover:bg-emerald-50 whitespace-nowrap"
            >
              <Phone className="h-4 w-4 text-emerald-800" />
              Call Now
            </a>
            <a
              href={SUPPORT_CONTACT.whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-emerald-600 px-4 text-xs font-bold text-white shadow-xs hover:bg-emerald-500 whitespace-nowrap"
            >
              <MessageCircle className="h-4 w-4" />
              WhatsApp
            </a>
            <button
              type="button"
              onClick={() => void handleCopyPhone()}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-white/30 bg-white/10 px-3.5 text-xs font-semibold text-white hover:bg-white/20 whitespace-nowrap"
            >
              {copiedPhone ? <Check className="h-3.5 w-3.5 text-amber-300" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedPhone ? 'Copied!' : 'Copy No.'}
            </button>
          </div>
        </div>
      </section>

      <div
        className="print-sheet flex flex-col gap-5"
        data-print-size="A4"
        data-print-orientation="portrait"
      >
        {/* Print-only title header */}
        <div className="print-only border-b-2 border-slate-900 pb-3 text-center">
          <h1 className="text-xl font-extrabold uppercase text-slate-900">
            Result Sheet 2026-27 — Complete User Guide
          </h1>
          <p className="mt-1 text-xs text-slate-700">
            Support Contact: <strong>{SUPPORT_CONTACT.name}</strong> · Phone:{' '}
            <strong className="font-mono">{SUPPORT_CONTACT.phone}</strong>
          </p>
        </div>

        {/* 6-Step Quick Start Roadmap */}
        <section className="rounded-lg border border-slate-200 bg-white p-4 sm:p-5">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-emerald-800 shrink-0" />
            <h2 className="text-sm font-bold text-slate-900">Quick Start Guide (6 Easy Steps)</h2>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            Follow this simple workflow to prepare complete annual results for any class from Playgroup to 12th.
          </p>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {QUICK_START_STEPS.map((item) => (
              <div
                key={item.step}
                className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5"
              >
                <div className="flex items-center gap-2">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-800 text-xs font-bold text-white">
                    {item.step}
                  </span>
                  <h3 className="text-xs font-bold text-slate-900">{item.title}</h3>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-slate-600">{item.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Search & Category Filter for Detailed Guide */}
        <div className="no-print flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:max-w-sm">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search guide (e.g. A3 BRC, TC, Excel, marks, password)..."
              className="h-9 w-full rounded-md border border-slate-200 bg-slate-50 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:bg-white focus:outline-none"
            />
          </div>
          <div className="flex max-w-full flex-nowrap overflow-x-auto sm:flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
            {badges.map((badge) => (
              <button
                key={badge}
                type="button"
                onClick={() => setSelectedBadge(badge)}
                className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                  selectedBadge === badge
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {badge === 'ALL' ? 'All Topics' : badge}
              </button>
            ))}
          </div>
        </div>

        {/* Detailed Module-by-Module User Manual */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {filteredSections.length === 0 ? (
            <div className="lg:col-span-2 rounded-lg border border-slate-200 bg-white py-10 text-center text-xs text-slate-500">
              No guide sections match &ldquo;{searchQuery}&rdquo;. Try clearing your search filter.
            </div>
          ) : (
            filteredSections.map((section) => {
              const Icon = section.icon;
              return (
                <section
                  key={section.id}
                  className="flex flex-col rounded-lg border border-slate-200 bg-white p-4 sm:p-5"
                >
                  <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200/70">
                        <Icon className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-sm font-bold text-slate-900 leading-snug">
                          {section.title}
                        </h3>
                        <p className="mt-0.5 text-[11px] text-slate-500">{section.summary}</p>
                      </div>
                    </div>
                    <span className="shrink-0 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                      {section.badge}
                    </span>
                  </div>

                  <ol className="mt-3 flex-1 space-y-2 text-xs leading-relaxed text-slate-700 list-decimal list-inside">
                    {section.steps.map((step, idx) => (
                      <li key={`${section.id}-${idx}`}>{step}</li>
                    ))}
                  </ol>

                  {section.tip && (
                    <div className="mt-3 rounded-md border border-amber-200 bg-amber-50/70 px-3 py-2 text-[11px] text-amber-950">
                      <strong className="font-semibold">Tip:</strong> {section.tip}
                    </div>
                  )}
                </section>
              );
            })
          )}
        </div>

        {/* Printing & Export Checklist + Key Rules */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <section className="rounded-lg border border-slate-200 bg-white p-4 sm:p-5">
            <div className="flex items-center gap-2">
              <Printer className="h-4 w-4 text-emerald-800 shrink-0" />
              <h2 className="text-sm font-bold text-slate-900">Best Print &amp; PDF Settings</h2>
            </div>
            <ul className="mt-3 space-y-2 text-xs leading-relaxed text-slate-700">
              {PRINT_TIPS.map((tip) => (
                <li key={tip} className="flex items-start gap-2">
                  <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700" />
                  <span>{tip}</span>
                </li>
              ))}
            </ul>
          </section>

          <section className="rounded-lg border border-slate-200 bg-white p-4 sm:p-5">
            <div className="flex items-center gap-2">
              <Lock className="h-4 w-4 text-emerald-800 shrink-0" />
              <h2 className="text-sm font-bold text-slate-900">Data Safety &amp; Result Formula</h2>
            </div>
            <ul className="mt-3 space-y-2 text-xs leading-relaxed text-slate-700">
              <li className="flex items-start gap-2">
                <Download className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700" />
                <span>
                  <strong>Annual Weightage Formula:</strong> Monthly (10%) + Half Yearly (20%) + Annual Written (60%) + Annual Project (10%) = <strong>100% Final Result</strong>.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <Award className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700" />
                <span>
                  <strong>Passing Rule:</strong> 33% minimum per main subject. Grade scale: A+ (86%+), A (76–85%), B+ (66–75%), B (56–65%), C+ (51–55%), C (46–50%), D (33–45%), E (&lt;33%).
                </span>
              </li>
              <li className="flex items-start gap-2">
                <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700" />
                <span>
                  <strong>Private Multi-School Isolation:</strong> Every school&apos;s students, marks, results, and certificates stay completely separated and accessible only with that school&apos;s Login ID &amp; password.
                </span>
              </li>
            </ul>
          </section>
        </div>

        {/* FAQ Accordion */}
        <section className="rounded-lg border border-slate-200 bg-white p-4 sm:p-5">
          <div className="flex items-center gap-2">
            <HelpCircle className="h-4 w-4 text-emerald-800 shrink-0" />
            <h2 className="text-sm font-bold text-slate-900">Frequently Asked Questions (FAQ)</h2>
          </div>
          <div className="mt-3 divide-y divide-slate-200">
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openFaqIdx === idx;
              return (
                <div key={item.q} className="py-2.5">
                  <button
                    type="button"
                    onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                    className="flex w-full items-center justify-between gap-3 text-left text-xs font-semibold text-slate-900 hover:text-emerald-900"
                  >
                    <span>{item.q}</span>
                    <span className="no-print shrink-0 text-slate-400">
                      {isOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                    </span>
                  </button>
                  {(isOpen || typeof window === 'undefined') && (
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{item.a}</p>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Bottom Contact Footer */}
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-center text-xs text-slate-600">
          Need direct help or want to onboard a new school? Reach{' '}
          <strong className="text-slate-900">{SUPPORT_CONTACT.name}</strong> at{' '}
          <a
            href={SUPPORT_CONTACT.telHref}
            className="font-mono font-bold text-emerald-800 underline hover:no-underline"
          >
            {SUPPORT_CONTACT.phone}
          </a>
          .
        </div>
      </div>
    </div>
  );
}
