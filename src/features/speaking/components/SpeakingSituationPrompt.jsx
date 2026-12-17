import { useId, useMemo, useState } from 'react';
import { ChevronDown, Users } from 'lucide-react';
import { Badge, Collapsible, Tabs, cx } from '@/components/ui';
import { useLocale } from '@/locales/locale.js';
import {
  defaultSpeakingRole,
  parseSpeakingDialogue,
  roleScriptText,
} from '@/features/speaking/utils/speakingDialogueRoles.js';

/**
 * Shows a speaking situation with optional A/B role selection.
 * When dialogue roles are detected, only the chosen role's lines are emphasized.
 */
export default function SpeakingSituationPrompt({
  title,
  text,
  meaning,
  level = null,
  selectedRole: controlledRole = null,
  onRoleChange,
  className,
  showTitle = false,
}) {
  const { tr, trf } = useLocale();
  const [scriptOpen, setScriptOpen] = useState(false);
  const scriptPanelId = useId();

  const dialogue = useMemo(() => parseSpeakingDialogue(text), [text]);
  const hasRoles = Boolean(dialogue);
  const derivedRole = defaultSpeakingRole(dialogue) || 'A';

  const [promptKey, setPromptKey] = useState(text);
  const [internalRole, setInternalRole] = useState(derivedRole);
  if (promptKey !== text) {
    setPromptKey(text);
    setInternalRole(derivedRole);
  }

  const selectedRole = controlledRole || internalRole;

  const setRole = (role) => {
    if (controlledRole == null) setInternalRole(role);
    onRoleChange?.(role);
  };

  const roleLines = hasRoles ? roleScriptText(dialogue, selectedRole) : String(text || '').trim();
  const partnerRole = hasRoles
    ? dialogue.roles.find((role) => role !== selectedRole) || null
    : null;

  if (!roleLines && !meaning) return null;

  return (
    <div className={cx('space-y-3', className)}>
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-[11px] font-bold uppercase tracking-wider text-rp-brand-strong">
          {tr('Tình huống luyện nói')}
        </p>
        {level && <Badge tone="neutral" size="sm">{level}</Badge>}
        {hasRoles && (
          <Badge tone="brand" size="sm" icon={Users}>
            {tr('Chọn vai để nói')}
          </Badge>
        )}
      </div>

      {showTitle && title && (
        <p className="text-sm font-semibold text-rp-text">{tr(title)}</p>
      )}

      {hasRoles ? (
        <>
          <Tabs
            variant="pill"
            size="sm"
            tone="segmented"
            label={tr('Chọn vai nói')}
            value={selectedRole}
            onChange={setRole}
            tabs={dialogue.roles.map((role) => ({
              value: role,
              label: trf('Vai {0}', { 0: role }),
            }))}
          />

          <div className="rounded-rp-card border border-rp-brand-border/70 bg-rp-brand-tint/50 p-4">
            <p className="text-[11px] font-bold uppercase tracking-wider text-rp-brand-strong">
              {trf('Bạn nói — Vai {0}', { 0: selectedRole })}
            </p>
            <p lang="ja" className="rp-jp mt-2 whitespace-pre-wrap text-[15px] font-semibold leading-7 text-rp-text">
              {roleLines}
            </p>
            {partnerRole && (
              <p className="mt-2 text-xs leading-5 text-rp-text-2">
                {trf('Đối thoại: Vai {0} là phần của người kia — bạn không cần đọc.', { 0: partnerRole })}
              </p>
            )}
          </div>

          <div className="overflow-hidden rounded-rp-card border border-rp-line">
            <button
              type="button"
              className="rp-focus flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left"
              aria-expanded={scriptOpen}
              aria-controls={scriptPanelId}
              onClick={() => setScriptOpen((open) => !open)}
            >
              <span className="text-sm font-semibold text-rp-text">
                {tr('Xem cả hội thoại A–B')}
              </span>
              <ChevronDown
                aria-hidden="true"
                className={cx(
                  'h-4 w-4 shrink-0 text-rp-text-muted transition-transform duration-[var(--rp-dur-standard)]',
                  scriptOpen && 'rotate-180',
                )}
              />
            </button>
            <Collapsible open={scriptOpen} id={scriptPanelId} innerClassName="border-t border-rp-line px-3.5 pb-3.5 pt-2.5">
              <p lang="ja" className="rp-jp whitespace-pre-wrap text-sm leading-6 text-rp-text-2">
                {dialogue.fullText}
              </p>
            </Collapsible>
          </div>
        </>
      ) : (
        <div className="rounded-rp-card border border-rp-line bg-rp-bg-2/80 p-4">
          <p lang="ja" className="rp-jp whitespace-pre-wrap text-[15px] font-semibold leading-7 text-rp-text">
            {roleLines}
          </p>
        </div>
      )}

      {meaning && (
        <p className="whitespace-pre-wrap text-sm leading-6 text-rp-text-2">
          {tr(meaning)}
        </p>
      )}
    </div>
  );
}
