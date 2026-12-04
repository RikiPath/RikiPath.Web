import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Gauge, KeyRound, Languages, RotateCcw, Save, ShieldCheck, Sparkles, Wand2 } from 'lucide-react';
import {
  Badge,
  Banner,
  Button,
  Card,
  ContextualErrorState,
  Field,
  Input,
  SakuraLoader,
  Switch,
  Tabs,
  Textarea,
  confirmAction,
  notify,
  useUnsavedGuard,
} from '@/components/ui';
import AdminPageHeader from '@/features/admin/components/AdminPageHeader.jsx';
import { AdminWorkspace } from '@/features/admin/components/AdminPrimitives.jsx';
import { ADMIN_KEYS } from '@/features/admin/api/adminQueryKeys.js';
import {
  getAdminAiConfiguration,
  updateAdminAiConfiguration,
} from '@/features/admin/api/adminApi.js';
import { AdminShell } from '@/layouts';
import { useLocale } from '@/locales/locale.js';
import { formatVnDateTime } from '@/utils/vnDateTime.js';

const EMPTY_KEYS = { openAi: '', openRouter: '', gemini: ['', ''] };
const EMPTY_CLEAR_FLAGS = { openAi: false, openRouter: false, gemini: false };

const NUMBER_RULES = {
  'OpenAI.learningPathMaxOutputTokens': [1, 100000],
  'OpenAI.timeoutSeconds': [1, 600],
  'OpenAI.maxOutputTokens': [1, 100000],
  'openRouter.timeoutSeconds': [1, 120],
  'openRouter.maxOutputTokens': [1, 100000],
  'gemini.timeoutSeconds': [1, 120],
  'translation.maxTextLength': [1, 10000],
  'translation.dailyRequestsPerUser': [1, 10000],
  'translation.dailyTokensPerUser': [1, 10000000],
  'translation.cacheHours': [1, 168],
  'translation.providerTimeoutSeconds': [1, 120],
  'ai.rateLimit.maxRequestsPerUserPerDay': [1, 10000],
  'ai.rateLimit.maxTokensPerUserPerDay': [1, 10000000],
};

const MODEL_PATHS = [
  'OpenAI.learningPathModel',
  'OpenAI.contentModel',
  'OpenAI.reviewModel',
  'OpenAI.gradingModel',
  'OpenAI.speakingAudioModel',
  'OpenAI.ocrModel',
  'OpenAI.transcriptionModel',
  'openRouter.model',
];

function firstDefined(...values) {
  return values.find((value) => value !== undefined && value !== null);
}

function numberString(value) {
  return value === undefined || value === null ? '' : String(value);
}

function readPath(value, path) {
  return path.split('.').reduce((current, key) => current?.[key], value);
}

function writePath(value, path, nextValue) {
  const [head, ...tail] = path.split('.');
  if (tail.length === 0) return { ...value, [head]: nextValue };
  return {
    ...value,
    [head]: writePath(value?.[head] || {}, tail.join('.'), nextValue),
  };
}

function listFromText(value) {
  return String(value || '')
    .split(/[\n,;]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function formFromResponse(response) {
  const settings = response?.settings ?? response?.Settings ?? {};
  const openAi = firstDefined(settings.OpenAI, settings.openAI, settings.openAi, {});
  const openRouter = firstDefined(settings.openRouter, settings.OpenRouter, {});
  const gemini = firstDefined(settings.gemini, settings.Gemini, {});
  const translation = firstDefined(settings.translation, settings.Translation, {});
  const ai = firstDefined(settings.ai, settings.Ai, {});
  const rateLimit = firstDefined(ai.rateLimit, ai.RateLimit, {});
  const unlimitedUserEmails = firstDefined(rateLimit.unlimitedUserEmails, rateLimit.UnlimitedUserEmails, []);
  const rateLimitSettings = { ...rateLimit };
  delete rateLimitSettings.unlimitedUserEmails;
  delete rateLimitSettings.UnlimitedUserEmails;

  const normalized = {
    OpenAI: { ...openAi, apiKey: '' },
    openRouter: { ...openRouter, apiKey: '' },
    gemini: { ...gemini, apiKey: [] },
    translation: { ...translation },
    ai: {
      ...ai,
      rateLimit: {
        ...rateLimitSettings,
        unlimitedUserEmailsText: Array.isArray(unlimitedUserEmails) ? unlimitedUserEmails.join('\n') : '',
      },
    },
  };

  for (const path of Object.keys(NUMBER_RULES)) {
    normalized[path.split('.')[0]] = writePath(
      normalized[path.split('.')[0]],
      path.split('.').slice(1).join('.'),
      numberString(readPath(normalized, path)),
    );
  }

  return {
    settings: normalized,
    revision: Number(firstDefined(response?.revision, response?.Revision, 0)) || 0,
    source: firstDefined(response?.source, response?.Source, 'appsettings'),
    updatedAtUtc: firstDefined(response?.updatedAtUtc, response?.UpdatedAtUtc, null),
    openAiKeyConfigured: Boolean(firstDefined(response?.openAiKeyConfigured, response?.OpenAiKeyConfigured, false)),
    openRouterKeyConfigured: Boolean(firstDefined(response?.openRouterKeyConfigured, response?.OpenRouterKeyConfigured, false)),
    geminiKeyCount: Number(firstDefined(response?.geminiKeyCount, response?.GeminiKeyCount, 0)) || 0,
  };
}

function isOfficialEndpoint(value, host, path, prefix = false) {
  try {
    const url = new URL(value);
    const expectedPath = url.pathname.replace(/\/$/, '');
    const pathIsValid = prefix ? url.pathname.startsWith(path) : expectedPath === path.replace(/\/$/, '');
    return url.protocol === 'https:'
      && url.hostname.toLowerCase() === host
      && (!url.port || url.port === '443')
      && !url.username
      && !url.password
      && !url.search
      && !url.hash
      && pathIsValid;
  } catch {
    return false;
  }
}

function validateConfiguration(draft, keys, clearFlags, tr, trf) {
  const errors = {};
  const settings = draft?.settings;
  if (!settings) return errors;

  if (!isOfficialEndpoint(settings.OpenAI.baseUrl, 'api.openai.com', '/v1')) {
    errors['OpenAI.baseUrl'] = tr('Dùng endpoint HTTPS chính thức của OpenAI: https://api.openai.com/v1/.');
  }
  if (!isOfficialEndpoint(settings.openRouter.baseUrl, 'openrouter.ai', '/api/v1')) {
    errors['openRouter.baseUrl'] = tr('Dùng endpoint HTTPS chính thức của OpenRouter: https://openrouter.ai/api/v1.');
  }
  if (!isOfficialEndpoint(settings.gemini.baseUrl, 'generativelanguage.googleapis.com', '/v1beta/models/', true)) {
    errors['gemini.baseUrl'] = tr('Endpoint Gemini phải thuộc generativelanguage.googleapis.com/v1beta/models/.');
  }

  for (const path of MODEL_PATHS) {
    const value = String(readPath(settings, path) || '').trim();
    if (!value || value.length > 150) errors[path] = tr('Tên model bắt buộc và không vượt quá 150 ký tự.');
  }

  for (const [path, [min, max]] of Object.entries(NUMBER_RULES)) {
    const raw = readPath(settings, path);
    const number = Number(raw);
    if (raw === '' || !Number.isInteger(number) || number < min || number > max) {
      errors[path] = trf('Nhập số nguyên từ {0} đến {1}.', { 0: min, 1: max });
    }
  }

  const emails = listFromText(settings.ai.rateLimit.unlimitedUserEmailsText);
  if (emails.length > 50 || emails.some((email) => email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
    errors['ai.rateLimit.unlimitedUserEmailsText'] = tr('Nhập tối đa 50 địa chỉ email hợp lệ.');
  }

  if (!clearFlags.openAi && keys.openAi.trim().length > 4096) {
    errors['keys.openAi'] = tr('Khóa API không vượt quá 4096 ký tự.');
  }
  if (!clearFlags.openRouter && keys.openRouter.trim().length > 4096) {
    errors['keys.openRouter'] = tr('Khóa API không vượt quá 4096 ký tự.');
  }
  if (!clearFlags.gemini && keys.gemini.some((key) => key.trim().length > 4096)) {
    errors['keys.gemini'] = tr('Mỗi khóa API không vượt quá 4096 ký tự.');
  }

  return errors;
}

function payloadFromDraft(draft, keys, clearFlags) {
  const settings = structuredClone(draft.settings);
  delete settings.ai.rateLimit.unlimitedUserEmailsText;
  settings.ai.rateLimit.unlimitedUserEmails = listFromText(draft.settings.ai.rateLimit.unlimitedUserEmailsText);
  settings.OpenAI.apiKey = '';
  settings.openRouter.apiKey = '';
  settings.gemini.apiKey = [];

  for (const path of Object.keys(NUMBER_RULES)) {
    settings[path.split('.')[0]] = writePath(
      settings[path.split('.')[0]],
      path.split('.').slice(1).join('.'),
      Number(readPath(settings, path)),
    );
  }

  const geminiKeys = keys.gemini.map((key) => key.trim()).filter(Boolean);
  return {
    settings,
    expectedRevision: draft.revision,
    ...(keys.openAi.trim() && !clearFlags.openAi ? { openAiApiKey: keys.openAi.trim() } : {}),
    clearOpenAiApiKey: Boolean(clearFlags.openAi),
    ...(keys.openRouter.trim() && !clearFlags.openRouter ? { openRouterApiKey: keys.openRouter.trim() } : {}),
    clearOpenRouterApiKey: Boolean(clearFlags.openRouter),
    ...(!clearFlags.gemini && geminiKeys.length ? { geminiApiKeys: geminiKeys } : {}),
    clearGeminiApiKeys: Boolean(clearFlags.gemini),
  };
}

function SettingField({ label, hint, value, onChange, error, type = 'text', placeholder, min, max, autoComplete }) {
  return (
    <Field label={label} hint={hint} error={error}>
      {({ id, describedBy }) => (
        <Input
          id={id}
          aria-describedby={describedBy}
          type={type}
          value={value ?? ''}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          min={min}
          max={max}
          autoComplete={autoComplete}
        />
      )}
    </Field>
  );
}

function ListSettingField({ label, hint, value, onChange, error, rows = 4 }) {
  return (
    <Field label={label} hint={hint} error={error}>
      {({ id, describedBy }) => (
        <Textarea
          id={id}
          aria-describedby={describedBy}
          rows={rows}
          value={value ?? ''}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
    </Field>
  );
}

function ConfigSection({ title, description, icon: Icon, children }) {
  const { tr } = useLocale();
  return (
    <Card className="space-y-4">
      <div className="flex items-start gap-3 border-b border-rp-line pb-3">
        <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-rp-line bg-rp-bg-2 text-rp-text-2">
          <Icon className="h-4 w-4" />
        </span>
        <div className="min-w-0">
          <h2 className="text-base font-bold text-rp-text">{tr(title)}</h2>
          <p className="mt-0.5 text-sm text-rp-text-muted">{tr(description)}</p>
        </div>
      </div>
      {children}
    </Card>
  );
}

function ProviderKey({ title, configured, count, value, onChange, clear, onClearChange, error, hint }) {
  const { tr, trf } = useLocale();
  const configuredLabel = count == null
    ? (configured ? tr('Đã có khóa') : tr('Chưa cấu hình khóa'))
    : trf('Đã cấu hình {0} khóa', { 0: count });

  return (
    <div className="space-y-3 rounded-rp-input border border-rp-line bg-rp-bg-2/60 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-rp-text">{tr(title)}</h3>
        <Badge tone={(count == null ? configured : count > 0) ? 'success' : 'neutral'} size="sm" icon={false}>
          {configuredLabel}
        </Badge>
      </div>
      {count == null ? (
        <Field label={tr('Khóa API mới')} hint={hint} error={error}>
          {({ id, describedBy }) => (
            <Input
              id={id}
              aria-describedby={describedBy}
              type="password"
              autoComplete="new-password"
              value={value}
              disabled={clear}
              placeholder={tr('Để trống để giữ khóa hiện tại')}
              onChange={(event) => onChange(event.target.value)}
            />
          )}
        </Field>
      ) : (
        <>
          <p className="text-xs leading-5 text-rp-text-muted">{tr(hint)}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {value.map((key, index) => (
              <Field key={index} label={trf('Khóa thay thế {0}', { 0: index + 1 })} error={error}>
                {({ id, describedBy }) => (
                  <Input
                    id={id}
                    aria-describedby={describedBy}
                    type="password"
                    autoComplete="new-password"
                    value={key}
                    disabled={clear}
                    placeholder={tr('Để trống để giữ danh sách hiện tại')}
                    onChange={(event) => onChange(index, event.target.value)}
                  />
                )}
              </Field>
            ))}
          </div>
        </>
      )}
      <Switch
        checked={clear}
        onCheckedChange={onClearChange}
        label={tr('Xóa khóa đang lưu khi lưu cấu hình')}
        description={tr('Dịch vụ AI tương ứng sẽ không thể hoạt động cho đến khi có khóa hợp lệ.')}
      />
    </div>
  );
}

export default function AdminAiConfiguration() {
  const { tr, trf } = useLocale();
  const queryClient = useQueryClient();
  const [editor, setEditor] = useState(null);
  const [revisionConflictBaseline, setRevisionConflictBaseline] = useState(null);
  const [activeTab, setActiveTab] = useState('openai');

  const configurationQuery = useQuery({
    queryKey: ADMIN_KEYS.aiConfiguration,
    queryFn: getAdminAiConfiguration,
    refetchOnWindowFocus: false,
    retry: false,
  });

  const baseline = useMemo(
    () => (configurationQuery.data ? formFromResponse(configurationQuery.data) : null),
    [configurationQuery.data],
  );
  const editorIsCurrent = Boolean(baseline && editor?.baseline === baseline);
  const draft = editorIsCurrent ? editor.draft : baseline;
  const keys = editorIsCurrent ? editor.keys : EMPTY_KEYS;
  const clearFlags = editorIsCurrent ? editor.clearFlags : EMPTY_CLEAR_FLAGS;
  const revisionConflict = Boolean(baseline && revisionConflictBaseline === baseline);

  const isDirty = Boolean(draft && baseline && (
    JSON.stringify(draft) !== JSON.stringify(baseline)
    || Boolean(keys.openAi.trim() || keys.openRouter.trim() || keys.gemini.some((key) => key.trim()))
    || Object.values(clearFlags).some(Boolean)
  ));
  const { confirmLeave } = useUnsavedGuard(isDirty, {
    title: 'Bỏ thay đổi chưa lưu?',
    description: 'Cấu hình AI bạn đang chỉnh sửa chưa được lưu lại.',
    confirmLabel: 'Bỏ thay đổi',
    cancelLabel: 'Tiếp tục chỉnh sửa',
  });
  const validationErrors = useMemo(
    () => validateConfiguration(draft, keys, clearFlags, tr, trf),
    [draft, keys, clearFlags, tr, trf],
  );
  const errorCountFor = (prefixes) => Object.keys(validationErrors)
    .filter((path) => prefixes.some((prefix) => path.startsWith(prefix))).length;

  const saveMutation = useMutation({
    mutationFn: updateAdminAiConfiguration,
    onSuccess: (response) => {
      queryClient.setQueryData(ADMIN_KEYS.aiConfiguration, response);
      setRevisionConflictBaseline(null);
      notify.success(tr('Đã lưu cấu hình AI.'), { key: 'admin-ai-config-saved' });
    },
    onError: (error) => {
      if (error?.errorCode === 'AI_CONFIG_REVISION_CONFLICT') {
        setRevisionConflictBaseline(baseline);
        return;
      }
      notify.apiError(error, tr('Chưa lưu được cấu hình AI.'), { key: 'admin-ai-config-save-error' });
    },
  });

  function updateEditor(update) {
    setEditor((current) => {
      const active = current?.baseline === baseline
        ? current
        : { baseline, draft: baseline, keys: EMPTY_KEYS, clearFlags: EMPTY_CLEAR_FLAGS };
      return update(active);
    });
  }

  function updateSetting(path, value) {
    updateEditor((current) => ({
      ...current,
      draft: {
        ...current.draft,
        settings: writePath(current.draft.settings, path, value),
      },
    }));
  }

  function updateKey(provider, value, index) {
    updateEditor((current) => ({
      ...current,
      keys: provider === 'gemini'
        ? { ...current.keys, gemini: current.keys.gemini.map((key, itemIndex) => itemIndex === index ? value : key) }
        : { ...current.keys, [provider]: value },
    }));
  }

  function toggleClear(provider, checked) {
    updateEditor((current) => ({
      ...current,
      clearFlags: { ...current.clearFlags, [provider]: checked },
      keys: checked
        ? provider === 'gemini'
          ? { ...current.keys, gemini: ['', ''] }
          : { ...current.keys, [provider]: '' }
        : current.keys,
    }));
  }

  async function reloadConfiguration() {
    if (isDirty && !(await confirmLeave())) return;
    await configurationQuery.refetch();
  }

  async function saveConfiguration(event) {
    event.preventDefault();
    if (Object.keys(validationErrors).length > 0 || !draft) return;

    const clearingKeys = Object.values(clearFlags).some(Boolean);
    if (clearingKeys) {
      const confirmed = await confirmAction({
        tone: 'danger',
        title: tr('Xác nhận xóa khóa AI'),
        description: tr('Provider bị xóa khóa sẽ không thể gọi AI cho đến khi được cấu hình khóa mới.'),
        confirmLabel: tr('Xóa khóa và lưu'),
        cancelLabel: tr('Tiếp tục chỉnh sửa'),
      });
      if (!confirmed) return;
    }

    saveMutation.mutate(payloadFromDraft(draft, keys, clearFlags));
  }

  const sourceLabel = baseline?.source === 'database'
    ? tr('Cấu hình đang lưu trong hệ thống')
    : tr('Đang dùng cấu hình mặc định của máy chủ');
  const revisionLabel = baseline ? trf('Phiên bản {0}', { 0: baseline.revision }) : '';
  const metaBadge = baseline ? (
    <div className="flex flex-wrap items-center gap-2">
      <Badge tone={baseline.source === 'database' ? 'success' : 'info'} size="sm" icon={false}>{sourceLabel}</Badge>
      <span className="text-xs font-medium tabular-nums text-rp-text-muted">{revisionLabel}</span>
      {baseline.updatedAtUtc && (
        <span className="text-xs text-rp-text-muted">
          {trf('Cập nhật lúc {0}', { 0: formatVnDateTime(baseline.updatedAtUtc) })}
        </span>
      )}
    </div>
  ) : null;

  return (
    <AdminShell breadcrumb={tr('Cấu hình AI')}>
      <AdminWorkspace page="AdminAiConfiguration">
        <AdminPageHeader
          icon={Wand2}
          title="Cấu hình AI"
          badge={metaBadge}
          className="mb-0 shrink-0"
          actions={(
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                icon={RotateCcw}
                onClick={() => void reloadConfiguration()}
                loading={configurationQuery.isFetching}
              >
                {tr('Tải lại cấu hình')}
              </Button>
              <Button
                type="submit"
                form="admin-ai-configuration-form"
                variant="primary"
                size="sm"
                icon={Save}
                loading={saveMutation.isPending}
                disabled={!isDirty || Object.keys(validationErrors).length > 0 || revisionConflict}
              >
                {tr('Lưu cấu hình')}
              </Button>
            </>
          )}
        />

        {revisionConflict && (
          <Banner
            tone="warning"
            title={tr('Cấu hình AI vừa được quản trị viên khác cập nhật.')}
            actions={(
              <Button type="button" variant="secondary" size="sm" onClick={() => void reloadConfiguration()}>
                {tr('Tải bản mới và bỏ thay đổi này')}
              </Button>
            )}
          >
            {tr('Tải cấu hình mới nhất trước khi tiếp tục. Các thay đổi đang nhập sẽ được giữ cho đến khi bạn xác nhận tải lại.')}
          </Banner>
        )}

        {configurationQuery.isError && configurationQuery.data && (
          <ContextualErrorState
            variant="inline"
            error={configurationQuery.error}
            title={tr('Chưa làm mới được cấu hình AI')}
            onRetry={() => configurationQuery.refetch()}
            retrying={configurationQuery.isFetching}
          />
        )}

        {configurationQuery.isPending && !draft && (
          <SakuraLoader variant="section" context="admin" delay={160} />
        )}

        {configurationQuery.isError && !configurationQuery.data && (
          <Card>
            <ContextualErrorState
              error={configurationQuery.error}
              title={tr('Chưa tải được cấu hình AI')}
              onRetry={() => configurationQuery.refetch()}
              retrying={configurationQuery.isFetching}
            />
          </Card>
        )}

        {draft && (
          <form id="admin-ai-configuration-form" className="space-y-4" onSubmit={saveConfiguration}>
            <Card className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-rp-text">{tr('Trạng thái nhà cung cấp AI')}</h2>
                  <p className="mt-0.5 text-sm text-rp-text-muted">{tr('Chọn một nhóm bên dưới để chỉnh model, khóa và hạn mức.')}</p>
                </div>
                {isDirty && <Badge tone="warning" size="sm" icon={false}>{tr('Có thay đổi chưa lưu')}</Badge>}
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                {[
                  { name: 'OpenAI', configured: baseline.openAiKeyConfigured },
                  { name: 'OpenRouter', configured: baseline.openRouterKeyConfigured },
                  { name: 'Gemini', configured: baseline.geminiKeyCount > 0 },
                ].map((provider) => <div key={provider.name} className="flex flex-wrap items-center justify-between gap-2 rounded-rp-input border border-rp-line bg-rp-bg-2 p-3">
                  <span className="text-sm font-semibold text-rp-text">{tr(provider.name)}</span>
                  <Badge tone={provider.configured ? 'success' : 'neutral'} size="sm" icon={false}>
                    {provider.configured ? tr('Đã có khóa') : tr('Chưa cấu hình khóa')}
                  </Badge>
                </div>)}
              </div>
            </Card>
            <Tabs
              variant="pill"
              value={activeTab}
              onChange={setActiveTab}
              label={tr('Nhóm cấu hình AI')}
              tabs={[
                { value: 'openai', label: 'OpenAI', count: errorCountFor(['OpenAI.', 'keys.openAi']) || undefined },
                { value: 'providers', label: tr('OpenRouter & Gemini'), count: errorCountFor(['openRouter.', 'gemini.', 'keys.openRouter', 'keys.gemini']) || undefined },
                { value: 'limits', label: tr('Hạn mức sử dụng'), count: errorCountFor(['translation.', 'ai.']) || undefined },
              ]}
            />
            {activeTab === 'openai' && (
            <ConfigSection
              title="OpenAI"
              description="Model OpenAI được dùng cho lộ trình, nội dung, duyệt bài, chấm bài, OCR và chuyển giọng nói thành văn bản."
              icon={Sparkles}
            >
              <ProviderKey
                title="Khóa OpenAI"
                configured={baseline.openAiKeyConfigured}
                value={keys.openAi}
                onChange={(value) => updateKey('openAi', value)}
                clear={clearFlags.openAi}
                onClearChange={(checked) => toggleClear('openAi', checked)}
                error={validationErrors['keys.openAi']}
                hint="Nhập khóa mới nếu cần thay thế. Khóa đã lưu không thể xem lại trên trang này."
              />
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                <SettingField label="Endpoint OpenAI" hint="Chỉ chấp nhận api.openai.com/v1/ qua HTTPS." value={draft.settings.OpenAI.baseUrl} error={validationErrors['OpenAI.baseUrl']} onChange={(value) => updateSetting('OpenAI.baseUrl', value)} />
                <SettingField label="Model tạo lộ trình" value={draft.settings.OpenAI.learningPathModel} error={validationErrors['OpenAI.learningPathModel']} onChange={(value) => updateSetting('OpenAI.learningPathModel', value)} />
                <SettingField label="Mức suy luận lộ trình" hint="Giá trị do model hỗ trợ, ví dụ low, medium hoặc high." value={draft.settings.OpenAI.learningPathReasoningEffort} onChange={(value) => updateSetting('OpenAI.learningPathReasoningEffort', value)} />
                <SettingField label="Token đầu ra lộ trình" type="number" min={1} max={100000} value={draft.settings.OpenAI.learningPathMaxOutputTokens} error={validationErrors['OpenAI.learningPathMaxOutputTokens']} onChange={(value) => updateSetting('OpenAI.learningPathMaxOutputTokens', value)} />
                <SettingField label="Model nội dung" value={draft.settings.OpenAI.contentModel} error={validationErrors['OpenAI.contentModel']} onChange={(value) => updateSetting('OpenAI.contentModel', value)} />
                <SettingField label="Model duyệt bài" value={draft.settings.OpenAI.reviewModel} error={validationErrors['OpenAI.reviewModel']} onChange={(value) => updateSetting('OpenAI.reviewModel', value)} />
                <SettingField label="Model chấm bài" value={draft.settings.OpenAI.gradingModel} error={validationErrors['OpenAI.gradingModel']} onChange={(value) => updateSetting('OpenAI.gradingModel', value)} />
                <SettingField label={tr('Model nghe và góp ý bài nói')} hint={tr('Model nhận âm thanh, ví dụ gpt-audio-1.5; dùng để góp ý ngữ điệu định tính.')} value={draft.settings.OpenAI.speakingAudioModel} error={validationErrors['OpenAI.speakingAudioModel']} onChange={(value) => updateSetting('OpenAI.speakingAudioModel', value)} />
                <SettingField label="Model OCR" value={draft.settings.OpenAI.ocrModel} error={validationErrors['OpenAI.ocrModel']} onChange={(value) => updateSetting('OpenAI.ocrModel', value)} />
                <SettingField label="Model phiên âm" value={draft.settings.OpenAI.transcriptionModel} error={validationErrors['OpenAI.transcriptionModel']} onChange={(value) => updateSetting('OpenAI.transcriptionModel', value)} />
                <SettingField label="Timeout OpenAI (giây)" type="number" min={1} max={600} value={draft.settings.OpenAI.timeoutSeconds} error={validationErrors['OpenAI.timeoutSeconds']} onChange={(value) => updateSetting('OpenAI.timeoutSeconds', value)} />
                <SettingField label="Token đầu ra tối đa" type="number" min={1} max={100000} value={draft.settings.OpenAI.maxOutputTokens} error={validationErrors['OpenAI.maxOutputTokens']} onChange={(value) => updateSetting('OpenAI.maxOutputTokens', value)} />
              </div>
            </ConfigSection>
            )}

            {activeTab === 'providers' && <div className="grid items-start gap-4 xl:grid-cols-2">
            <ConfigSection
              title="OpenRouter"
              description="Cấu hình dịch vụ AI và model dự phòng được dùng bởi các chức năng hỗ trợ."
              icon={KeyRound}
            >
              <ProviderKey
                title="Khóa OpenRouter"
                configured={baseline.openRouterKeyConfigured}
                value={keys.openRouter}
                onChange={(value) => updateKey('openRouter', value)}
                clear={clearFlags.openRouter}
                onClearChange={(checked) => toggleClear('openRouter', checked)}
                error={validationErrors['keys.openRouter']}
                hint="Nhập khóa mới nếu cần thay thế. Khóa đã lưu không thể xem lại trên trang này."
              />
              <div className="grid gap-4 md:grid-cols-2">
                <SettingField label="Endpoint OpenRouter" hint="Chỉ chấp nhận openrouter.ai/api/v1 qua HTTPS." value={draft.settings.openRouter.baseUrl} error={validationErrors['openRouter.baseUrl']} onChange={(value) => updateSetting('openRouter.baseUrl', value)} />
                <SettingField label="Model OpenRouter" value={draft.settings.openRouter.model} error={validationErrors['openRouter.model']} onChange={(value) => updateSetting('openRouter.model', value)} />
                <SettingField label="Timeout OpenRouter (giây)" type="number" min={1} max={120} value={draft.settings.openRouter.timeoutSeconds} error={validationErrors['openRouter.timeoutSeconds']} onChange={(value) => updateSetting('openRouter.timeoutSeconds', value)} />
                <SettingField label="Token đầu ra OpenRouter" type="number" min={1} max={100000} value={draft.settings.openRouter.maxOutputTokens} error={validationErrors['openRouter.maxOutputTokens']} onChange={(value) => updateSetting('openRouter.maxOutputTokens', value)} />
              </div>
            </ConfigSection>

            <ConfigSection
              title="Gemini"
              description="Nhập khóa thay thế theo thứ tự ưu tiên. Có thể lưu tối đa hai khóa Gemini."
              icon={KeyRound}
            >
              <ProviderKey
                title="Khóa Gemini"
                count={baseline.geminiKeyCount}
                value={keys.gemini}
                onChange={(index, value) => updateKey('gemini', value, index)}
                clear={clearFlags.gemini}
                onClearChange={(checked) => toggleClear('gemini', checked)}
                error={validationErrors['keys.gemini']}
                hint="Để trống cả hai ô để giữ danh sách khóa hiện tại. Khi nhập khóa, danh sách sẽ được thay bằng các khóa mới đã nhập."
              />
              <SettingField label="Endpoint Gemini" hint="URL phải thuộc generativelanguage.googleapis.com/v1beta/models/." value={draft.settings.gemini.baseUrl} error={validationErrors['gemini.baseUrl']} onChange={(value) => updateSetting('gemini.baseUrl', value)} />
              <div className="max-w-sm">
                <SettingField label="Timeout Gemini (giây)" type="number" min={1} max={120} value={draft.settings.gemini.timeoutSeconds} error={validationErrors['gemini.timeoutSeconds']} onChange={(value) => updateSetting('gemini.timeoutSeconds', value)} />
              </div>
            </ConfigSection>
            </div>}

            {activeTab === 'limits' && <div className="grid items-start gap-4 xl:grid-cols-2">
            <ConfigSection
              title="Hạn mức dịch thuật"
              description="Các giới hạn áp dụng theo từng người dùng cho dịch thuật và bộ nhớ đệm bản dịch."
              icon={Languages}
            >
              <div className="grid gap-4 md:grid-cols-2">
                <SettingField label="Độ dài văn bản tối đa" type="number" min={1} max={10000} value={draft.settings.translation.maxTextLength} error={validationErrors['translation.maxTextLength']} onChange={(value) => updateSetting('translation.maxTextLength', value)} />
                <SettingField label="Lượt dịch mỗi ngày / người dùng" type="number" min={1} max={10000} value={draft.settings.translation.dailyRequestsPerUser} error={validationErrors['translation.dailyRequestsPerUser']} onChange={(value) => updateSetting('translation.dailyRequestsPerUser', value)} />
                <SettingField label="Token dịch mỗi ngày / người dùng" type="number" min={1} max={10000000} value={draft.settings.translation.dailyTokensPerUser} error={validationErrors['translation.dailyTokensPerUser']} onChange={(value) => updateSetting('translation.dailyTokensPerUser', value)} />
                <SettingField label="Thời gian lưu cache (giờ)" type="number" min={1} max={168} value={draft.settings.translation.cacheHours} error={validationErrors['translation.cacheHours']} onChange={(value) => updateSetting('translation.cacheHours', value)} />
                <SettingField label="Thời gian chờ dịch thuật (giây)" type="number" min={1} max={120} value={draft.settings.translation.providerTimeoutSeconds} error={validationErrors['translation.providerTimeoutSeconds']} onChange={(value) => updateSetting('translation.providerTimeoutSeconds', value)} />
              </div>
            </ConfigSection>

            <ConfigSection
              title="Hạn mức AI dùng chung"
              description="Giới hạn ứng dụng AI theo ngày. Quyền lợi và hạn mức trong gói học vẫn được kiểm tra riêng."
              icon={Gauge}
            >
              <div className="grid gap-4 md:grid-cols-2">
                <SettingField label="Lượt gọi mỗi ngày / người dùng" type="number" min={1} max={10000} value={draft.settings.ai.rateLimit.maxRequestsPerUserPerDay} error={validationErrors['ai.rateLimit.maxRequestsPerUserPerDay']} onChange={(value) => updateSetting('ai.rateLimit.maxRequestsPerUserPerDay', value)} />
                <SettingField label="Token mỗi ngày / người dùng" type="number" min={1} max={10000000} value={draft.settings.ai.rateLimit.maxTokensPerUserPerDay} error={validationErrors['ai.rateLimit.maxTokensPerUserPerDay']} onChange={(value) => updateSetting('ai.rateLimit.maxTokensPerUserPerDay', value)} />
              </div>
              <ListSettingField
                label="Email không áp dụng hạn mức AI chung"
                hint="Mỗi dòng một email, tối đa 50 email. Hạn mức quyền lợi trong gói học vẫn áp dụng."
                value={draft.settings.ai.rateLimit.unlimitedUserEmailsText}
                error={validationErrors['ai.rateLimit.unlimitedUserEmailsText']}
                onChange={(value) => updateSetting('ai.rateLimit.unlimitedUserEmailsText', value)}
              />
              <Banner tone="info" title={tr('Lưu ý về hạn mức')}>
                {tr('Danh sách email chỉ bỏ qua giới hạn AI dùng chung ở cấp ứng dụng; giới hạn lượt AI theo quyền lợi gói học không thay đổi.')}
              </Banner>
            </ConfigSection>
            </div>}

            {isDirty && Object.keys(validationErrors).length > 0 && (
              <Banner tone="warning" title={tr('Cần sửa các trường chưa hợp lệ trước khi lưu.')}>
                {tr('Các giới hạn ở đây được kiểm tra giống với máy chủ để tránh lưu cấu hình không được chấp nhận.')}
              </Banner>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pb-2">
              <div className="flex items-center gap-2 text-xs text-rp-text-muted">
                <ShieldCheck aria-hidden="true" className="h-4 w-4 text-rp-success" />
                <span>{tr('Khóa API được lưu an toàn và không hiển thị lại sau khi lưu.')}</span>
              </div>
              <Button
                type="submit"
                variant="primary"
                size="md"
                icon={Save}
                loading={saveMutation.isPending}
                disabled={!isDirty || Object.keys(validationErrors).length > 0 || revisionConflict}
              >
                {tr('Lưu cấu hình AI')}
              </Button>
            </div>
          </form>
        )}
      </AdminWorkspace>
    </AdminShell>
  );
}
