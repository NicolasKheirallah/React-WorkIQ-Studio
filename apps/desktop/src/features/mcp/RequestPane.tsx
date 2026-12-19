import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { Button, Input, Tab, TabList, Textarea } from '@fluentui/react-components';
import {
  CheckmarkCircle16Regular,
  ChevronDown16Regular,
  DocumentText20Regular,
  ErrorCircle20Regular,
  Play16Filled,
  Save20Regular,
  ShieldCheckmark20Regular,
  Stop16Filled,
  Warning20Regular,
} from '@fluentui/react-icons';
import { describeFormFields, type FormField, type ValidationResult } from '@workiq-studio/core';
import type { ToolWithPolicy } from '@/lib/ipc-types';

export type EditorMode = 'form' | 'json';

interface RequestPaneProps {
  tool: ToolWithPolicy | null;
  argsText: string;
  onArgsTextChange: (text: string) => void;
  parsedArgs: Record<string, unknown> | null;
  parseError: string | null;
  validation: ValidationResult | null;
  editorMode: EditorMode;
  onEditorModeChange: (mode: EditorMode) => void;
  readOnlyMode: boolean;
  isRunning: boolean;
  cancelRequested: boolean;
  onRun: () => void;
  onCancel: () => void;
  onSave: () => void;
  canSave: boolean;
}

function accessCopy(tool: ToolWithPolicy): string {
  if (tool.access === 'read') return 'Read-only';
  if (tool.access === 'write') return 'Write-like';
  return 'Unclassified';
}

function initialValueForField(field: FormField): unknown {
  if (field.defaultValue !== undefined) return field.defaultValue;
  if (field.enumValues && field.enumValues.length > 0) return field.enumValues[0];
  switch (field.type) {
    case 'string':
      return '';
    case 'number':
    case 'integer':
      return 0;
    case 'boolean':
      return false;
    case 'array':
      return [];
    case 'object':
      return {};
    default:
      return null;
  }
}

function JsonFieldEditor({
  field,
  value,
  onChange,
}: {
  field: FormField;
  value: unknown;
  onChange: (value: unknown) => void;
}) {
  const [text, setText] = useState(() => JSON.stringify(value ?? null, null, 2));
  const [error, setError] = useState<string | null>(null);
  const errorId = useId();

  useEffect(() => {
    setText(JSON.stringify(value ?? null, null, 2));
    setError(null);
  }, [value]);

  return (
    <>
      <Textarea
        className="mono-textarea"
        resize="vertical"
        rows={field.type === 'array' ? 3 : 3}
        value={text}
        onChange={(_, data) => setText(data.value)}
        onBlur={() => {
          if (!text.trim()) {
            setError(null);
            onChange(undefined);
            return;
          }
          try {
            const parsed: unknown = JSON.parse(text);
            setError(null);
            onChange(parsed);
          } catch (caught) {
            setError(caught instanceof Error ? caught.message : 'Invalid JSON');
          }
        }}
        spellCheck={false}
        aria-label={`${field.name} as JSON${field.type !== 'any' ? ` (${field.type})` : ''}`}
        aria-describedby={error ? errorId : undefined}
      />
      {error ? (
        <div className="field-error" id={errorId} role="alert">
          Valid JSON is required before leaving this field: {error}
        </div>
      ) : null}
    </>
  );
}

/**
 * Required fields stay in view; optional ones fold away so the request reads as one question.
 * When nothing is required, every field is shown.
 */
function ArgumentForm<T extends { name: string; required: boolean }>({
  fields,
  renderField,
  isSet,
}: {
  fields: T[];
  renderField: (field: T) => ReactNode;
  isSet: (name: string) => boolean;
}) {
  const primary = fields.some((field) => field.required)
    ? fields.filter((field) => field.required)
    : fields;
  const optional = fields.filter((field) => !primary.includes(field));
  const setCount = optional.filter((field) => isSet(field.name)).length;
  return (
    <div className="argument-form">
      {primary.map(renderField)}
      {optional.length > 0 ? (
        <details className="optional-fields">
          <summary>
            Optional fields ({optional.length}){setCount > 0 ? ` · ${setCount} set` : ''}
          </summary>
          <div className="argument-form">{optional.map(renderField)}</div>
        </details>
      ) : null}
    </div>
  );
}

export function RequestPane({
  tool,
  argsText,
  onArgsTextChange,
  parsedArgs,
  parseError,
  validation,
  editorMode,
  onEditorModeChange,
  readOnlyMode,
  isRunning,
  cancelRequested,
  onRun,
  onCancel,
  onSave,
  canSave,
}: RequestPaneProps) {
  const fields = useMemo(() => (tool ? describeFormFields(tool.inputSchema) : []), [tool]);
  const requiredFields = new Set(
    fields.filter((field) => field.required).map((field) => field.name),
  );
  const formDisabled = parsedArgs === null;

  // The request pane is a scroll region at desktop widths. macOS overlay
  // scrollbars hide that fact at rest, so surface a quiet "more fields" cue
  // whenever there is measurable content below the fold.
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const [moreBelow, setMoreBelow] = useState(false);

  useEffect(() => {
    const node = bodyRef.current;
    if (!node) return;
    const measure = () => {
      setMoreBelow(node.scrollHeight - node.scrollTop - node.clientHeight > 8);
    };
    measure();
    const resizeObserver = new ResizeObserver(measure);
    resizeObserver.observe(node);
    const mutationObserver = new MutationObserver(measure);
    mutationObserver.observe(node, { childList: true, subtree: true, characterData: true });
    window.addEventListener('resize', measure);
    return () => {
      resizeObserver.disconnect();
      mutationObserver.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [tool?.name, editorMode]);

  const scrollToMore = () => {
    const node = bodyRef.current;
    if (!node) return;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    node.scrollBy({
      top: Math.max(120, node.clientHeight * 0.75),
      behavior: reduceMotion ? 'auto' : 'smooth',
    });
  };

  const setField = (name: string, value: unknown) => {
    if (!tool || parsedArgs === null) return;
    const next: Record<string, unknown> = { ...parsedArgs };
    if (value === undefined) {
      delete next[name];
    } else {
      next[name] = value;
    }
    onArgsTextChange(JSON.stringify(next, null, 2));
  };

  if (!tool) {
    return (
      <div className="pane">
        <div className="pane-header">
          <div className="pane-title">
            <DocumentText20Regular aria-hidden="true" />
            Request
          </div>
        </div>
        <div className="pane-empty pane-empty--roomy">
          <strong>No tool selected</strong>
          <p>Select a tool from the catalog to inspect its schema and prepare arguments.</p>
        </div>
      </div>
    );
  }

  const blockedByReadOnly = tool.requiresApproval && readOnlyMode;
  const hasErrors = !parsedArgs || (validation ? !validation.valid : true);
  const runDisabled = isRunning || blockedByReadOnly || hasErrors;
  const errorCount = (parseError ? 1 : 0) + (validation?.errors.length ?? 0);
  const visibleErrors = validation?.errors.slice(0, 8) ?? [];

  return (
    <div className="pane">
      <div className="pane-header">
        <div className="pane-title">
          <DocumentText20Regular aria-hidden="true" />
          Request
          <span className="pane-context">MCP · tools/call</span>
        </div>
        <div className="pane-header__actions">
          {moreBelow ? (
            <button type="button" className="pane-scroll-more" onClick={scrollToMore}>
              More fields <ChevronDown16Regular aria-hidden="true" />
            </button>
          ) : null}
          <span className={`policy-chip policy-chip--${tool.access}`}>{accessCopy(tool)}</span>
        </div>
      </div>

      <div className="pane-scroll-wrap">
        <div
          className="pane-body request-body"
          ref={bodyRef}
          onScroll={(event) => {
            const node = event.currentTarget;
            setMoreBelow(node.scrollHeight - node.scrollTop - node.clientHeight > 8);
          }}
        >
          <div className="tool-detail">
            <div className="tool-detail__name-row">
              <code className="tool-detail__name">{tool.name}</code>
              {tool.title ? <span className="tool-detail__title">{tool.title}</span> : null}
            </div>
            <p className="tool-detail__description">
              {tool.description ||
                'The server did not provide a description for this tool. Its schema is shown below.'}
            </p>
            <div className="tool-detail__signals">
              {tool.signals.length > 0 ? tool.signals.join(' · ') : 'No policy signals.'}
            </div>
          </div>

          <div className="editor-section-head">
            <TabList
              className="pane-tabs"
              size="small"
              selectedValue={editorMode}
              onTabSelect={(_, data) => onEditorModeChange(data.value as EditorMode)}
              aria-label="Argument editor mode"
            >
              <Tab
                value="form"
                id="arguments-tab-form"
                aria-controls="arguments-panel"
                disabled={formDisabled}
              >
                Form
              </Tab>
              <Tab value="json" id="arguments-tab-json" aria-controls="arguments-panel">
                JSON
              </Tab>
            </TabList>
            <span className="arguments-hint">
              {fields.length} schema {fields.length === 1 ? 'field' : 'fields'}
              {requiredFields.size > 0 ? ` · ${requiredFields.size} required` : ''}
            </span>
          </div>

          <div
            id="arguments-panel"
            role="tabpanel"
            aria-labelledby={editorMode === 'form' ? 'arguments-tab-form' : 'arguments-tab-json'}
          >
            {editorMode === 'json' ? (
              <div className="json-editor-shell">
                {/* Status sits above the editor so the error is visible without
                  scrolling past a 210px code field. */}
                {parseError ? (
                  <div className="field-error" role="alert">
                    JSON syntax error: {parseError}
                  </div>
                ) : (
                  <div className="editor-ok">
                    <CheckmarkCircle16Regular aria-hidden="true" /> Valid JSON object
                  </div>
                )}
                <Textarea
                  className="code-textarea"
                  value={argsText}
                  onChange={(_, data) => onArgsTextChange(data.value)}
                  spellCheck={false}
                  autoCapitalize="off"
                  autoCorrect="off"
                  rows={16}
                  resize="vertical"
                  aria-label="Tool arguments as JSON"
                  aria-invalid={parseError ? true : undefined}
                  data-testid="arguments-json-editor"
                />
              </div>
            ) : formDisabled ? (
              <div className="callout callout--warning">
                <span>
                  Fix the JSON syntax error in the JSON tab before switching back to the form.
                </span>
              </div>
            ) : fields.length === 0 ? (
              <div className="callout callout--info">
                <span>
                  This tool declares an empty object schema. It takes no arguments; use{' '}
                  <code>{'{}'}</code>.
                </span>
              </div>
            ) : (
              <ArgumentForm
                fields={fields}
                renderField={(field) => {
                  const included = field.required || field.name in (parsedArgs ?? {});
                  const value = parsedArgs?.[field.name];
                  const inputId = `argument-${field.name.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
                  const includeId = `${inputId}-include`;
                  const describedBy = field.description ? `${inputId}-help` : undefined;
                  return (
                    <div
                      className={`field-block${field.required ? ' field-block--required' : ''}`}
                      key={field.name}
                    >
                      <div className="field-block__head">
                        <label className="field-block__label" htmlFor={inputId}>
                          <code>{field.name}</code>
                          <span className="field-type">{field.type}</span>
                          {field.required ? (
                            <span className="required-mark">required</span>
                          ) : (
                            <span className="optional-mark">optional</span>
                          )}
                        </label>
                        {!field.required ? (
                          <label className="include-toggle" htmlFor={includeId}>
                            <input
                              id={includeId}
                              type="checkbox"
                              checked={included}
                              onChange={(event) =>
                                setField(
                                  field.name,
                                  event.target.checked ? initialValueForField(field) : undefined,
                                )
                              }
                            />
                            Include
                          </label>
                        ) : null}
                      </div>
                      {field.description ? (
                        <p className="field-help" id={`${inputId}-help`}>
                          {field.description}
                        </p>
                      ) : null}
                      {included ? (
                        field.type === 'boolean' ? (
                          <label className="boolean-field" htmlFor={inputId}>
                            <input
                              id={inputId}
                              type="checkbox"
                              checked={value === true}
                              onChange={(event) => setField(field.name, event.target.checked)}
                              aria-describedby={describedBy}
                            />
                            <span>{value === true ? 'true' : 'false'}</span>
                          </label>
                        ) : field.enumValues && field.enumValues.length > 0 ? (
                          <select
                            id={inputId}
                            className="native-select"
                            value={value === undefined ? '' : String(value)}
                            onChange={(event) => {
                              const next = field.enumValues?.find(
                                (candidate) => String(candidate) === event.target.value,
                              );
                              setField(field.name, next ?? event.target.value);
                            }}
                            aria-describedby={describedBy}
                          >
                            {!field.enumValues.some(
                              (candidate) => String(candidate) === String(value),
                            ) ? (
                              <option value="">Choose a value…</option>
                            ) : null}
                            {field.enumValues.map((candidate) => (
                              <option key={String(candidate)} value={String(candidate)}>
                                {String(candidate)}
                              </option>
                            ))}
                          </select>
                        ) : field.type === 'string' ? (
                          <Textarea
                            id={inputId}
                            className={/json/i.test(field.name) ? 'mono-textarea' : undefined}
                            value={typeof value === 'string' ? value : ''}
                            onChange={(_, data) => setField(field.name, data.value)}
                            resize="vertical"
                            rows={
                              field.name === 'query' ||
                              field.name === 'question' ||
                              /json/i.test(field.name)
                                ? 3
                                : 1
                            }
                            aria-describedby={describedBy}
                            spellCheck={field.name === 'query' || field.name === 'question'}
                          />
                        ) : field.type === 'number' || field.type === 'integer' ? (
                          <Input
                            id={inputId}
                            type="number"
                            value={
                              typeof value === 'number' && Number.isFinite(value)
                                ? String(value)
                                : ''
                            }
                            onChange={(_, data) => {
                              if (data.value.trim() === '') {
                                setField(field.name, undefined);
                              } else {
                                const number = Number(data.value);
                                setField(field.name, Number.isFinite(number) ? number : data.value);
                              }
                            }}
                            aria-describedby={describedBy}
                          />
                        ) : (
                          <JsonFieldEditor
                            field={field}
                            value={value}
                            onChange={(next) => setField(field.name, next)}
                          />
                        )
                      ) : (
                        <div className="field-omitted">Omitted. Include it to send a value.</div>
                      )}
                    </div>
                  );
                }}
                isSet={(name) => name in (parsedArgs ?? {})}
              />
            )}
          </div>

          {visibleErrors.length > 0 ? (
            <div className="issue-list" aria-label="Argument validation issues">
              <div className="issue-list__title">
                <ErrorCircle20Regular aria-hidden="true" /> {errorCount} argument{' '}
                {errorCount === 1 ? 'issue' : 'issues'} block this call
              </div>
              {visibleErrors.map((issue, index) => (
                <div className="issue-item" key={`${issue.path}-${index}`}>
                  <code>{issue.path}</code>
                  <span>{issue.message}</span>
                </div>
              ))}
              {validation && validation.errors.length > visibleErrors.length ? (
                <div className="issue-more">
                  + {validation.errors.length - visibleErrors.length} more issues
                </div>
              ) : null}
            </div>
          ) : null}
          {validation && validation.unvalidatedKeywords.length > 0 ? (
            <div className="callout callout--subtle">
              <span>
                <strong>Server remains the authority.</strong> This schema uses{' '}
                {validation.unvalidatedKeywords.map((keyword) => `“${keyword}”`).join(', ')}, which
                the local bounded validator does not enforce. Work IQ Studio still sends validated
                JSON and displays the server’s response.
              </span>
            </div>
          ) : null}
        </div>
      </div>

      <div className="request-footer">
        <div
          className={`policy-banner${blockedByReadOnly ? ' policy-banner--blocked' : tool.requiresApproval ? ' policy-banner--review' : ' policy-banner--read'}`}
        >
          {blockedByReadOnly ? (
            <>
              <Warning20Regular aria-hidden="true" />
              <span>
                <strong>Read-only mode blocks this tool.</strong> Turn it off in the top bar, then
                approve this single call.
              </span>
            </>
          ) : tool.requiresApproval ? (
            <>
              <Warning20Regular aria-hidden="true" />
              <span>
                <strong>Write-like or unclassified.</strong> You will review and approve this exact
                call before it runs.
              </span>
            </>
          ) : (
            <>
              <ShieldCheckmark20Regular aria-hidden="true" />
              <span>
                <strong>Read operation.</strong> Allowed while read-only mode is on.
              </span>
            </>
          )}
        </div>
        <div className="request-actions">
          <Button
            appearance="secondary"
            icon={<Save20Regular />}
            onClick={onSave}
            disabled={!canSave || isRunning}
          >
            Save
          </Button>
          {isRunning ? (
            <Button
              appearance="primary"
              icon={<Stop16Filled />}
              onClick={onCancel}
              disabled={cancelRequested}
            >
              {cancelRequested ? 'Cancelling…' : 'Cancel call'}
            </Button>
          ) : (
            <Button
              appearance="primary"
              icon={<Play16Filled />}
              onClick={onRun}
              disabled={runDisabled}
              title={
                blockedByReadOnly
                  ? 'Read-only mode blocks this write-like tool'
                  : hasErrors
                    ? 'Fix argument issues before running'
                    : 'Run this MCP tool'
              }
            >
              {tool.requiresApproval ? 'Review & run' : 'Run tool'}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
