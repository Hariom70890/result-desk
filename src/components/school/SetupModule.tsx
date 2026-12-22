import { useEffect, useState } from 'react';
import { Check, Lock, Plus, Printer, RotateCcw, Save, Trash2 } from 'lucide-react';
import {
  SCHOOL_CLASSES,
  SENIOR_STREAMS,
  type CoScholasticItem,
  type MarksSetting,
  type SchoolProfile,
  type SchoolWorkspace,
  type SubjectItem,
} from '../../types/school';
import {
  getClassConfigKey,
  getClassPreset,
  getEffectiveClassWorkspace,
  isSeniorSecondaryClass,
  normalizeStreamLabel,
} from '../../utils/classPresets';
import { triggerPrint } from '../../utils/printHelper';
import { GRADE_SCHEDULE, getPassThreshold } from '../../utils/resultEngine';
import { SchoolLogoUploader } from './SchoolLogoUploader';

interface SetupModuleProps {
  workspace: SchoolWorkspace;
  activeClass: string;
  activeStream: string;
  canEditProfile?: boolean;
  lockedProfileFields?: string[];
  onSaveSection: (
    patch: Partial<
      Pick<
        SchoolWorkspace,
        | 'profile'
        | 'mainSubjects'
        | 'additionalSubjects'
        | 'coScholasticSubjects'
        | 'marksSetting'
        | 'classConfigs'
      >
    >,
  ) => Promise<void>;
  onSwitchClassStream?: (className: string, stream: string) => void;
}

type SetupTab = 'profile' | 'subjects' | 'marks' | 'grades';

export function SetupModule({
  workspace,
  activeClass,
  activeStream,
  canEditProfile = true,
  lockedProfileFields = ['schoolName', 'session'],
  onSaveSection,
  onSwitchClassStream,
}: SetupModuleProps) {
  const lockedSet = new Set(lockedProfileFields);
  const isFieldLocked = (key: keyof SchoolProfile) => !canEditProfile || lockedSet.has(key);
  const hasAnyLockedField = !canEditProfile || lockedSet.size > 0;
  const [tab, setTab] = useState<SetupTab>('profile');
  const [setupClass, setSetupClass] = useState<string>(activeClass || workspace.profile.className || '6th');
  const [setupStream, setSetupStream] = useState<string>(
    normalizeStreamLabel(activeClass || workspace.profile.className || '6th', activeStream || workspace.profile.stream),
  );

  const [profile, setProfile] = useState<SchoolProfile>({
    ...workspace.profile,
    stream: normalizeStreamLabel(workspace.profile.className, workspace.profile.stream),
  });

  const initialEffective = getEffectiveClassWorkspace(workspace, setupClass, setupStream);
  const [mainSubjects, setMainSubjects] = useState<SubjectItem[]>(initialEffective.mainSubjects);
  const [additionalSubjects, setAdditionalSubjects] = useState<SubjectItem[]>(
    initialEffective.additionalSubjects,
  );
  const [coScholastic, setCoScholastic] = useState<CoScholasticItem[]>(workspace.coScholasticSubjects);
  const [marksSetting, setMarksSetting] = useState<MarksSetting>(initialEffective.marksSetting);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    setProfile({
      ...workspace.profile,
      stream: normalizeStreamLabel(workspace.profile.className, workspace.profile.stream),
    });
    setCoScholastic(workspace.coScholasticSubjects);
  }, [workspace.ownerId, workspace.profile, workspace.coScholasticSubjects]);

  useEffect(() => {
    const eff = getEffectiveClassWorkspace(workspace, setupClass, setupStream);
    setMainSubjects(eff.mainSubjects);
    setAdditionalSubjects(eff.additionalSubjects);
    setMarksSetting(eff.marksSetting);
  }, [workspace, setupClass, setupStream]);

  const handleSelectSetupClass = (nextCls: string, nextStRaw?: string) => {
    const nextSt = normalizeStreamLabel(nextCls, nextStRaw ?? setupStream);
    setSetupClass(nextCls);
    setSetupStream(nextSt);
    onSwitchClassStream?.(nextCls, nextSt);
  };

  const triggerSave = async (
    label: string,
    patch: Partial<
      Pick<
        SchoolWorkspace,
        | 'profile'
        | 'mainSubjects'
        | 'additionalSubjects'
        | 'coScholasticSubjects'
        | 'marksSetting'
        | 'classConfigs'
      >
    >,
  ) => {
    setSaving(true);
    setSavedNotice(null);
    try {
      await onSaveSection(patch);
      setSavedNotice(`${label} saved`);
      window.setTimeout(() => setSavedNotice(null), 2500);
    } finally {
      setSaving(false);
    }
  };

  const buildClassConfigPatch = (
    nextMain: SubjectItem[],
    nextAdd: SubjectItem[],
    nextMarks: MarksSetting,
  ) => {
    const eff = getEffectiveClassWorkspace(workspace, setupClass, setupStream);
    const key = getClassConfigKey(setupClass, setupStream);
    const nextConfigs = {
      ...(workspace.classConfigs ?? {}),
      [key]: {
        className: setupClass,
        stream: setupStream,
        mainSubjects: nextMain,
        additionalSubjects: nextAdd,
        marksSetting: nextMarks,
        dateSheet: eff.dateSheet,
      },
    };
    const isRootDefault =
      setupClass === (workspace.profile.className || '6th') &&
      (setupStream || '') === (workspace.profile.stream || '');

    return {
      classConfigs: nextConfigs,
      ...(isRootDefault
        ? { mainSubjects: nextMain, additionalSubjects: nextAdd, marksSetting: nextMarks }
        : {}),
    };
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="no-print flex flex-col gap-3 border-b border-slate-200 pb-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900">School &amp; Academic Setup</h1>
          <p className="mt-0.5 text-xs text-slate-600">
            {hasAnyLockedField
              ? 'Update your school details (School Name & Academic Session are locked by admin), subjects, and max marks for Playgroup – 12th.'
              : 'Update school profile (full admin access) and customize subjects & max marks for every class (Playgroup – 12th).'}
          </p>
        </div>

        <div className="flex w-full max-w-full flex-wrap items-center gap-2 lg:w-auto lg:self-auto">
          <div className="flex max-w-full flex-nowrap overflow-x-auto sm:flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
            {(
              [
                { id: 'profile', label: 'School Profile' },
                { id: 'subjects', label: 'Subjects & Co-Scholastic' },
                { id: 'marks', label: 'Marks Setting' },
                { id: 'grades', label: 'Grade Schedule' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  tab === item.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => triggerPrint(`${workspace.profile.schoolName}_Setup_${tab}`)}
            className="inline-flex h-9 items-center gap-2 rounded-md border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <Printer className="h-3.5 w-3.5" />
            Print / Save PDF
          </button>
        </div>
      </div>

      {savedNotice && (
        <div className="no-print inline-flex items-center gap-2 self-start rounded-md border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-800">
          <Check className="h-3.5 w-3.5" />
          {savedNotice}
        </div>
      )}

      {tab === 'profile' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!canEditProfile) return;
            void triggerSave('School profile', { profile }).then(() => {
              onSwitchClassStream?.(profile.className, profile.stream || '');
            });
          }}
          data-print-orientation="portrait"
          className="print-sheet rounded-lg border border-slate-200 bg-white p-5"
        >
          <div className="mb-4 flex flex-wrap items-start justify-between gap-2 border-b border-slate-200 pb-2.5">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                {profile.schoolName} — School Profile
              </h2>
              <p className="text-xs text-slate-500">
                DISE: {profile.diseCode} · Session: {profile.session} · Medium: {profile.medium}
              </p>
            </div>
            {hasAnyLockedField && (
              <span className="no-print inline-flex items-center gap-1.5 rounded border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600">
                <Lock className="h-3 w-3" />
                School Name &amp; Session Locked
              </span>
            )}
          </div>

          {hasAnyLockedField && (
            <div className="no-print mb-4 flex items-start gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-700">
              <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" />
              <span>
                You can update your school details below (DISE code, medium, block, district, address, contact, officers, and default class).{' '}
                <strong className="font-semibold text-slate-900">School Name</strong> and{' '}
                <strong className="font-semibold text-slate-900">Academic Session</strong> can only be changed by your software administrator.
              </span>
            </div>
          )}

          <div className="mb-4 space-y-1.5">
            <SchoolLogoUploader
              value={profile.logoUrl}
              schoolName={profile.schoolName}
              disabled={isFieldLocked('logoUrl')}
              onChange={(nextLogoUrl) =>
                setProfile((prev) => ({ ...prev, logoUrl: nextLogoUrl }))
              }
            />
            {(profile.logoUrl || '') !== (workspace.profile.logoUrl || '') && (
              <p className="no-print text-[11px] font-medium text-amber-800">
                Logo updated — click <strong>Save School Profile</strong> below to save it for this school.
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <label className="flex flex-col gap-1.5 text-xs">
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
                School Name *
                {isFieldLocked('schoolName') && (
                  <span className="no-print inline-flex items-center gap-0.5 text-[10px] font-medium text-slate-500">
                    <Lock className="h-2.5 w-2.5" />
                    Admin only
                  </span>
                )}
              </span>
              <input
                type="text"
                required
                disabled={isFieldLocked('schoolName')}
                value={profile.schoolName}
                onChange={(e) => setProfile((prev) => ({ ...prev, schoolName: e.target.value }))}
                className="h-10 rounded-md border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 focus:border-emerald-700 focus:bg-white focus:outline-none disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-600"
              />
            </label>

            <label className="flex flex-col gap-1.5 text-xs">
              <span className="font-medium text-slate-700">DISE Code *</span>
              <input
                type="text"
                required
                disabled={isFieldLocked('diseCode')}
                value={profile.diseCode}
                onChange={(e) => setProfile((prev) => ({ ...prev, diseCode: e.target.value }))}
                className="h-10 rounded-md border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 focus:border-emerald-700 focus:bg-white focus:outline-none disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-600"
              />
            </label>

            <label className="flex flex-col gap-1.5 text-xs">
              <span className="font-medium text-slate-700">Default Class (Playgroup – 12th) *</span>
              <select
                disabled={isFieldLocked('className')}
                value={profile.className}
                onChange={(e) => {
                  const nextClass = e.target.value;
                  const nextStream = normalizeStreamLabel(nextClass, profile.stream);
                  setProfile((prev) => ({ ...prev, className: nextClass, stream: nextStream }));
                }}
                className="h-10 rounded-md border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 focus:border-emerald-700 focus:bg-white focus:outline-none disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-600"
              >
                {SCHOOL_CLASSES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>

            {isSeniorSecondaryClass(profile.className) && (
              <label className="flex flex-col gap-1.5 text-xs">
                <span className="font-medium text-slate-700">Default Stream (11th / 12th) *</span>
                <select
                  disabled={isFieldLocked('stream')}
                  value={profile.stream || 'Science (PCM)'}
                  onChange={(e) =>
                    setProfile((prev) => ({ ...prev, stream: e.target.value }))
                  }
                  className="h-10 rounded-md border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 focus:border-emerald-700 focus:bg-white focus:outline-none disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-600"
                >
                  {SENIOR_STREAMS.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </label>
            )}

            {(
              [
                { key: 'session', label: 'Academic Session *', required: true },
                { key: 'medium', label: 'Medium *', required: true },
                { key: 'schoolCategory', label: 'School Category' },
                { key: 'block', label: 'Block' },
                { key: 'district', label: 'District' },
                { key: 'sankul', label: 'Sankul' },
                { key: 'assemblyConstituency', label: 'Assembly Constituency' },
                { key: 'contact', label: 'Contact Number' },
                { key: 'email', label: 'Email Address' },
                { key: 'headOfSchool', label: 'Head of School / Principal' },
                { key: 'examInCharge', label: 'Exam In-Charge' },
                { key: 'address', label: 'School Address' },
              ] as const
            ).map((field) => {
              const locked = isFieldLocked(field.key);
              return (
                <label key={field.key} className="flex flex-col gap-1.5 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
                    {field.label}
                    {locked && (
                      <span className="no-print inline-flex items-center gap-0.5 text-[10px] font-medium text-slate-500">
                        <Lock className="h-2.5 w-2.5" />
                        Admin only
                      </span>
                    )}
                  </span>
                  <input
                    type="text"
                    disabled={locked}
                    required={'required' in field ? field.required : false}
                    value={profile[field.key] ?? ''}
                    onChange={(e) =>
                      setProfile((prev) => ({ ...prev, [field.key]: e.target.value }))
                    }
                    className="h-10 rounded-md border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 focus:border-emerald-700 focus:bg-white focus:outline-none disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-600"
                  />
                </label>
              );
            })}
          </div>

          {canEditProfile && (
            <div className="no-print mt-6 flex justify-end border-t border-slate-100 pt-4">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex h-10 items-center gap-2 rounded-md bg-emerald-800 px-5 text-xs font-medium text-white hover:bg-emerald-900 disabled:opacity-60 whitespace-nowrap"
              >
                <Save className="h-3.5 w-3.5" />
                {saving ? 'Saving...' : 'Save School Profile'}
              </button>
            </div>
          )}
        </form>
      )}

      {tab === 'subjects' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void triggerSave(`Class ${setupClass} subjects`, {
              ...buildClassConfigPatch(mainSubjects, additionalSubjects, marksSetting),
              coScholasticSubjects: coScholastic,
            });
          }}
          data-print-orientation="portrait"
          className="print-sheet flex flex-col gap-6"
        >
          <div className="print-only border-b border-slate-200 pb-2">
            <h2 className="text-sm font-semibold text-slate-900">
              {workspace.profile.schoolName} — Subjects & Co-Scholastic Configuration (Class {setupClass}
              {isSeniorSecondaryClass(setupClass) && setupStream ? ` · ${setupStream}` : ''})
            </h2>
            <p className="text-xs text-slate-500">
              DISE: {workspace.profile.diseCode} · Session: {workspace.profile.session}
            </p>
          </div>
          <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <label className="flex items-center gap-2">
                <span className="font-medium text-slate-600">Configuring Class</span>
                <select
                  value={setupClass}
                  onChange={(e) => handleSelectSetupClass(e.target.value)}
                  className="h-9 rounded-md border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-slate-900"
                >
                  {SCHOOL_CLASSES.map((c) => (
                    <option key={c} value={c}>
                      Class {c}
                    </option>
                  ))}
                </select>
              </label>
              {isSeniorSecondaryClass(setupClass) && (
                <label className="flex items-center gap-2">
                  <span className="font-medium text-slate-600">Stream</span>
                  <select
                    value={setupStream}
                    onChange={(e) => handleSelectSetupClass(setupClass, e.target.value)}
                    className="h-9 rounded-md border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-emerald-900"
                  >
                    {SENIOR_STREAMS.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                const preset = getClassPreset(setupClass, setupStream);
                setMainSubjects(preset.mainSubjects);
                setAdditionalSubjects(preset.additionalSubjects);
                setMarksSetting(preset.marksSetting);
              }}
              className="inline-flex h-8 items-center gap-1.5 rounded border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset {setupClass}
              {setupStream ? ` (${setupStream})` : ''} Preset
            </button>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Compulsory Subjects */}
            <div className="rounded-lg border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Compulsory Subjects ({mainSubjects.length} Main Subjects)
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Used for Grand Total, Merit List, Pass/Fail, and Marksheets.
                  </p>
                </div>
                {mainSubjects.length < 10 && (
                  <button
                    type="button"
                    onClick={() =>
                      setMainSubjects((prev) => [
                        ...prev,
                        { id: `sub_${Date.now().toString(36)}`, name: '', teacherName: '' },
                      ])
                    }
                    className="inline-flex h-8 items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add
                  </button>
                )}
              </div>

              <div className="mt-4 space-y-3">
                {mainSubjects.map((sub, idx) => (
                  <div key={sub.id} className="flex items-center gap-2">
                    <div className="grid flex-1 grid-cols-1 gap-2 sm:grid-cols-2">
                      <input
                        type="text"
                        required
                        value={sub.name}
                        placeholder={`Subject ${idx + 1}`}
                        onChange={(e) => {
                          const val = e.target.value;
                          setMainSubjects((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, name: val } : item)),
                          );
                        }}
                        className="h-9 rounded-md border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-900 focus:border-emerald-700 focus:bg-white focus:outline-none"
                      />
                      <input
                        type="text"
                        value={sub.teacherName}
                        placeholder="Teacher name (optional)"
                        onChange={(e) => {
                          const val = e.target.value;
                          setMainSubjects((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, teacherName: val } : item)),
                          );
                        }}
                        className="h-9 rounded-md border border-slate-200 bg-slate-50 px-3 text-xs text-slate-700 focus:border-emerald-700 focus:bg-white focus:outline-none"
                      />
                    </div>
                    {mainSubjects.length > 1 && (
                      <button
                        type="button"
                        aria-label={`Remove subject ${idx + 1}`}
                        onClick={() =>
                          setMainSubjects((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Additional Subjects */}
            <div className="rounded-lg border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Additional Subjects (Optional)
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Shown on Marksheet-1, Marksheet-3, Monthly & Exam Result Sheets (excluded from main Grand Total).
                  </p>
                </div>
                {additionalSubjects.length < 6 && (
                  <button
                    type="button"
                    onClick={() =>
                      setAdditionalSubjects((prev) => [
                        ...prev,
                        { id: `add_${Date.now().toString(36)}`, name: '', teacherName: '' },
                      ])
                    }
                    className="inline-flex h-8 items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add
                  </button>
                )}
              </div>

              <div className="mt-4 space-y-3">
                {additionalSubjects.map((sub, idx) => (
                  <div key={sub.id} className="flex items-center gap-2">
                    <div className="grid flex-1 grid-cols-1 gap-2 sm:grid-cols-2">
                      <input
                        type="text"
                        value={sub.name}
                        placeholder={`Additional Subject ${idx + 1}`}
                        onChange={(e) => {
                          const val = e.target.value;
                          setAdditionalSubjects((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, name: val } : item)),
                          );
                        }}
                        className="h-9 rounded-md border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-900 focus:border-emerald-700 focus:bg-white focus:outline-none"
                      />
                      <input
                        type="text"
                        value={sub.teacherName}
                        placeholder="Teacher name (optional)"
                        onChange={(e) => {
                          const val = e.target.value;
                          setAdditionalSubjects((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, teacherName: val } : item)),
                          );
                        }}
                        className="h-9 rounded-md border border-slate-200 bg-slate-50 px-3 text-xs text-slate-700 focus:border-emerald-700 focus:bg-white focus:outline-none"
                      />
                    </div>
                    {additionalSubjects.length > 1 && (
                      <button
                        type="button"
                        aria-label={`Remove additional subject ${idx + 1}`}
                        onClick={() =>
                          setAdditionalSubjects((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Co-Scholastic Areas */}
          <div className="rounded-lg border border-slate-200 bg-white p-5">
            <h2 className="text-sm font-semibold text-slate-900">
              Co-Scholastic & Social-Personal Values (12 Areas)
            </h2>
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {coScholastic.map((cs, idx) => (
                <label key={cs.id} className="flex flex-col gap-1 text-xs">
                  <span className="text-slate-500">{cs.category}</span>
                  <input
                    type="text"
                    value={cs.name}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCoScholastic((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, name: val } : item)),
                      );
                    }}
                    className="h-9 rounded-md border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-900 focus:border-emerald-700 focus:bg-white focus:outline-none"
                  />
                </label>
              ))}
            </div>

            <div className="no-print mt-6 flex justify-end border-t border-slate-100 pt-4">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex h-10 items-center gap-2 rounded-md bg-emerald-800 px-5 text-xs font-medium text-white hover:bg-emerald-900 disabled:opacity-60 whitespace-nowrap"
              >
                <Save className="h-3.5 w-3.5" />
                {saving ? 'Saving...' : 'Save Subjects & Co-Scholastic'}
              </button>
            </div>
          </div>
        </form>
      )}

      {tab === 'marks' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void triggerSave(
              `Class ${setupClass} marks setting`,
              buildClassConfigPatch(mainSubjects, additionalSubjects, marksSetting),
            );
          }}
          data-print-orientation="portrait"
          className="print-sheet rounded-lg border border-slate-200 bg-white p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                {workspace.profile.schoolName} — Marks Setting · Class {setupClass}
                {isSeniorSecondaryClass(setupClass) && setupStream ? ` (${setupStream})` : ''}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                DISE: {workspace.profile.diseCode} · Session: {workspace.profile.session} · Min pass calculated at 33%.
              </p>
            </div>
            <div className="no-print flex flex-wrap items-center gap-2 text-xs">
              <select
                value={setupClass}
                onChange={(e) => handleSelectSetupClass(e.target.value)}
                aria-label="Select Class for Marks Setting"
                className="h-9 rounded-md border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-slate-900"
              >
                {SCHOOL_CLASSES.map((c) => (
                  <option key={c} value={c}>
                    Class {c}
                  </option>
                ))}
              </select>
              {isSeniorSecondaryClass(setupClass) && (
                <select
                  value={setupStream}
                  onChange={(e) => handleSelectSetupClass(setupClass, e.target.value)}
                  aria-label="Select Stream for Marks Setting"
                  className="h-9 rounded-md border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-emerald-900"
                >
                  {SENIOR_STREAMS.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          <div className="mt-5 overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Exam / Evaluation</th>
                  <th className="px-4 py-2.5 font-medium">Written Max</th>
                  <th className="px-4 py-2.5 font-medium">Oral / Project Max</th>
                  <th className="px-4 py-2.5 text-right font-medium">Total Max</th>
                  <th className="px-4 py-2.5 text-right font-medium">Min Pass (33%)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 tabular-nums">
                <tr>
                  <td className="px-4 py-3 font-medium text-slate-900">Monthly Tests (Apr–Mar)</td>
                  <td className="px-4 py-3">
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={marksSetting.monthlyMax}
                      onChange={(e) =>
                        setMarksSetting((p) => ({ ...p, monthlyMax: Number(e.target.value) || 0 }))
                      }
                      className="h-9 w-24 rounded border border-slate-200 bg-slate-50 px-2.5 font-mono text-xs text-slate-900"
                    />
                  </td>
                  <td className="px-4 py-3 text-slate-400">—</td>
                  <td className="px-4 py-3 text-right font-mono font-medium">{marksSetting.monthlyMax}</td>
                  <td className="px-4 py-3 text-right font-mono text-emerald-800">
                    {getPassThreshold(marksSetting.monthlyMax)}
                  </td>
                </tr>
                <tr>
                  <td className="px-4 py-3 font-medium text-slate-900">Quarterly Exam</td>
                  <td className="px-4 py-3">
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={marksSetting.quarterlyWrittenMax}
                      onChange={(e) =>
                        setMarksSetting((p) => ({
                          ...p,
                          quarterlyWrittenMax: Number(e.target.value) || 0,
                        }))
                      }
                      className="h-9 w-24 rounded border border-slate-200 bg-slate-50 px-2.5 font-mono text-xs text-slate-900"
                    />
                  </td>
                  <td className="px-4 py-3">
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={marksSetting.quarterlyOralMax}
                      onChange={(e) =>
                        setMarksSetting((p) => ({
                          ...p,
                          quarterlyOralMax: Number(e.target.value) || 0,
                        }))
                      }
                      className="h-9 w-24 rounded border border-slate-200 bg-slate-50 px-2.5 font-mono text-xs text-slate-900"
                    />
                  </td>
                  <td className="px-4 py-3 text-right font-mono font-medium">
                    {marksSetting.quarterlyWrittenMax + marksSetting.quarterlyOralMax}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-emerald-800">
                    {getPassThreshold(marksSetting.quarterlyWrittenMax + marksSetting.quarterlyOralMax)}
                  </td>
                </tr>
                <tr>
                  <td className="px-4 py-3 font-medium text-slate-900">Half Yearly Exam</td>
                  <td className="px-4 py-3">
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={marksSetting.halfYearlyWrittenMax}
                      onChange={(e) =>
                        setMarksSetting((p) => ({
                          ...p,
                          halfYearlyWrittenMax: Number(e.target.value) || 0,
                        }))
                      }
                      className="h-9 w-24 rounded border border-slate-200 bg-slate-50 px-2.5 font-mono text-xs text-slate-900"
                    />
                  </td>
                  <td className="px-4 py-3">
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={marksSetting.halfYearlyOralMax}
                      onChange={(e) =>
                        setMarksSetting((p) => ({
                          ...p,
                          halfYearlyOralMax: Number(e.target.value) || 0,
                        }))
                      }
                      className="h-9 w-24 rounded border border-slate-200 bg-slate-50 px-2.5 font-mono text-xs text-slate-900"
                    />
                  </td>
                  <td className="px-4 py-3 text-right font-mono font-medium">
                    {marksSetting.halfYearlyWrittenMax + marksSetting.halfYearlyOralMax}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-emerald-800">
                    {getPassThreshold(marksSetting.halfYearlyWrittenMax + marksSetting.halfYearlyOralMax)}
                  </td>
                </tr>
                <tr>
                  <td className="px-4 py-3 font-medium text-slate-900">Pre-Board Exam</td>
                  <td className="px-4 py-3">
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={marksSetting.preBoardWrittenMax}
                      onChange={(e) =>
                        setMarksSetting((p) => ({
                          ...p,
                          preBoardWrittenMax: Number(e.target.value) || 0,
                        }))
                      }
                      className="h-9 w-24 rounded border border-slate-200 bg-slate-50 px-2.5 font-mono text-xs text-slate-900"
                    />
                  </td>
                  <td className="px-4 py-3">
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={marksSetting.preBoardOralMax}
                      onChange={(e) =>
                        setMarksSetting((p) => ({
                          ...p,
                          preBoardOralMax: Number(e.target.value) || 0,
                        }))
                      }
                      className="h-9 w-24 rounded border border-slate-200 bg-slate-50 px-2.5 font-mono text-xs text-slate-900"
                    />
                  </td>
                  <td className="px-4 py-3 text-right font-mono font-medium">
                    {marksSetting.preBoardWrittenMax + marksSetting.preBoardOralMax}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-emerald-800">
                    {getPassThreshold(marksSetting.preBoardWrittenMax + marksSetting.preBoardOralMax)}
                  </td>
                </tr>
                <tr>
                  <td className="px-4 py-3 font-medium text-slate-900">Annual Exam (Written + Project)</td>
                  <td className="px-4 py-3">
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={marksSetting.annualWrittenMax}
                      onChange={(e) =>
                        setMarksSetting((p) => ({
                          ...p,
                          annualWrittenMax: Number(e.target.value) || 0,
                        }))
                      }
                      className="h-9 w-24 rounded border border-slate-200 bg-slate-50 px-2.5 font-mono text-xs text-slate-900"
                    />
                  </td>
                  <td className="px-4 py-3">
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={marksSetting.annualProjectMax}
                      onChange={(e) =>
                        setMarksSetting((p) => ({
                          ...p,
                          annualProjectMax: Number(e.target.value) || 0,
                        }))
                      }
                      className="h-9 w-24 rounded border border-slate-200 bg-slate-50 px-2.5 font-mono text-xs text-slate-900"
                    />
                  </td>
                  <td className="px-4 py-3 text-right font-mono font-medium">
                    {marksSetting.annualWrittenMax + marksSetting.annualProjectMax}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-emerald-800">
                    {getPassThreshold(marksSetting.annualWrittenMax + marksSetting.annualProjectMax)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="no-print mt-6 flex justify-end border-t border-slate-100 pt-4">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex h-10 items-center gap-2 rounded-md bg-emerald-800 px-5 text-xs font-medium text-white hover:bg-emerald-900 disabled:opacity-60 whitespace-nowrap"
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? 'Saving...' : 'Save Marks Settings'}
            </button>
          </div>
        </form>
      )}

      {tab === 'grades' && (
        <div
          className="print-sheet rounded-lg border border-slate-200 bg-white overflow-hidden"
          data-print-orientation="portrait"
        >
          <div className="border-b border-slate-200 px-5 py-3">
            <h2 className="text-sm font-semibold text-slate-900">
              {workspace.profile.schoolName} — Grade Schedule (MP / RSK Standard)
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              DISE: {workspace.profile.diseCode} · Session: {workspace.profile.session}
            </p>
          </div>
          <table className="w-full border-collapse text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <tr>
                <th className="px-5 py-3 font-medium">Grade</th>
                <th className="px-5 py-3 font-medium">Percentage Range</th>
                <th className="px-5 py-3 font-medium">Remark</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {GRADE_SCHEDULE.map((row) => (
                <tr key={row.grade}>
                  <td className="px-5 py-3 font-mono font-semibold text-slate-900">{row.grade}</td>
                  <td className="px-5 py-3 font-mono text-slate-700 tabular-nums">{row.rangeLabel}</td>
                  <td className="px-5 py-3 font-medium text-slate-700">{row.remark}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
