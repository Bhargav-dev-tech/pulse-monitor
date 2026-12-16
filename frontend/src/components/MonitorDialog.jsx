import { useEffect, useRef, useState } from 'react';
import './monitorDialog.css';
import {
  createMonitor,
  deleteMonitor,
  requestErrorMessage,
  runManualCheck,
  updateMonitor,
} from '../api/monitors.js';

const INTERVALS = [
  [30, '30 seconds'],
  [60, '1 minute'],
  [300, '5 minutes'],
  [900, '15 minutes'],
];

const FAILURE_MESSAGES = {
  TIMEOUT: 'The endpoint timed out.',
  DNS_ERROR: 'The hostname could not be resolved.',
  CONNECTION_ERROR: 'The connection failed.',
  TLS_ERROR: 'TLS verification or negotiation failed.',
  DESTINATION_BLOCKED: 'The destination is blocked by the public address policy.',
};

function checkFeedback(result) {
  const status = result.status === 'UP' ? 'Endpoint is up.' : 'Endpoint is down.';
  const details = result.statusCode
    ? `HTTP ${result.statusCode} in ${result.latencyMs} ms.`
    : FAILURE_MESSAGES[result.errorCode];
  return details ? `${status} ${details}` : status;
}

export function MonitorDialog({ monitor, onClose, onSaved, onDeleted, onRefresh, fallbackFocus }) {
  const dialog = useRef(null);
  const nameField = useRef(null);
  const keepButton = useRef(null);
  const [current, setCurrent] = useState(monitor);
  const [values, setValues] = useState({
    name: monitor?.name ?? '',
    url: monitor?.url ?? '',
    intervalSeconds: monitor?.intervalSeconds ?? 60,
    enabled: monitor?.enabled ?? true,
  });
  const [pending, setPending] = useState(null);
  const [error, setError] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    const element = dialog.current;
    const opener = document.activeElement;
    element.showModal();
    return () => {
      if (element.open) element.close();
      if (opener?.isConnected && opener !== document.body) opener.focus();
      else fallbackFocus.current?.focus();
    };
  }, [fallbackFocus]);

  useEffect(() => {
    if (confirmDelete) keepButton.current?.focus();
    else nameField.current?.focus();
  }, [confirmDelete]);

  async function perform(action, operation) {
    if (pending) return;
    setPending(action);
    setError(null);
    setFeedback(null);
    try {
      await operation();
    } catch (failure) {
      setError(failure);
      if (failure.name === 'TimeoutError' || failure instanceof TypeError) onRefresh();
    } finally {
      setPending(null);
    }
  }

  function change(field, value) {
    setValues((previous) => ({ ...previous, [field]: value }));
    setError(null);
  }

  const draft = {
    ...values,
    name: values.name.trim(),
    url: values.url.trim(),
  };
  const changes = current
    ? Object.fromEntries(Object.entries(draft).filter(([field, value]) => current[field] !== value))
    : draft;
  const canSave = !pending && draft.name && draft.url && Object.keys(changes).length > 0;
  const hasUrlEdit = current && current.url !== draft.url;
  const fieldMessage = (field) => error?.details?.find((detail) => detail.field === field)?.message;

  function save(event) {
    event.preventDefault();
    if (!canSave) return;
    void perform('save', async () => {
      const result = current
        ? await updateMonitor(current.id, changes)
        : await createMonitor(draft);
      onSaved(result, current ? 'Monitor updated.' : 'Monitor added.');
      onClose();
    });
  }

  function toggleEnabled() {
    void perform('toggle', async () => {
      const result = await updateMonitor(current.id, { enabled: !current.enabled });
      setCurrent(result);
      setValues((previous) => {
        const draftEntries = Object.entries(previous).map(([field, value]) => [
          field,
          value === current[field] || field === 'enabled' ? result[field] : value,
        ]);
        return Object.fromEntries(draftEntries);
      });
      onSaved(result);
      setFeedback(result.enabled ? 'Monitoring resumed.' : 'Monitoring paused.');
    });
  }

  function runCheck() {
    void perform('check', async () => {
      const result = await runManualCheck(current.id);
      setFeedback(checkFeedback(result));
      onRefresh();
    });
  }

  function remove() {
    void perform('delete', async () => {
      await deleteMonitor(current.id);
      onDeleted(current);
      onClose();
    });
  }

  function close(event) {
    event?.preventDefault();
    if (pending) return;
    if (confirmDelete) {
      setConfirmDelete(false);
      setError(null);
    } else {
      onClose();
    }
  }

  return (
    <dialog
      ref={dialog}
      className="monitor-dialog"
      aria-labelledby="monitor-dialog-title"
      onCancel={close}
    >
      <div className="dialog-heading">
        <h2 id="monitor-dialog-title">
          {confirmDelete ? 'Delete monitor' : current ? 'Manage monitor' : 'Add monitor'}
        </h2>
        <button type="button" className="text-button" onClick={onClose} disabled={Boolean(pending)}>
          Close
        </button>
      </div>

      <div className="dialog-body">
        {error && (
          <p className="error-message" role="alert">
            {requestErrorMessage(error)}
          </p>
        )}
        {feedback && (
          <p className="action-feedback" role="status">
            {feedback}
          </p>
        )}

        {confirmDelete ? (
          <>
            <p className="delete-message">
              Delete <strong>{current.name}</strong> and its check history?
            </p>
            <div className="dialog-actions">
              <button ref={keepButton} type="button" onClick={close} disabled={Boolean(pending)}>
                Keep monitor
              </button>
              <button
                type="button"
                className="danger-button"
                onClick={remove}
                disabled={Boolean(pending)}
              >
                {pending === 'delete' ? 'Deleting…' : 'Delete monitor'}
              </button>
            </div>
          </>
        ) : (
          <>
            <form onSubmit={save}>
              <fieldset disabled={Boolean(pending)} className="monitor-fields">
                <label htmlFor="monitor-name">Name</label>
                <input
                  ref={nameField}
                  id="monitor-name"
                  value={values.name}
                  onChange={(event) => change('name', event.target.value)}
                  required
                  maxLength={80}
                  aria-invalid={Boolean(fieldMessage('name'))}
                  aria-describedby={fieldMessage('name') ? 'monitor-name-error' : undefined}
                />
                {fieldMessage('name') && (
                  <p id="monitor-name-error" className="field-error">
                    {fieldMessage('name')}
                  </p>
                )}

                <label htmlFor="monitor-url">Endpoint URL</label>
                <input
                  id="monitor-url"
                  type="url"
                  value={values.url}
                  onChange={(event) => change('url', event.target.value)}
                  placeholder="https://api.example.com/health"
                  required
                  maxLength={2048}
                  aria-invalid={Boolean(fieldMessage('url'))}
                  aria-describedby={fieldMessage('url') ? 'monitor-url-error' : 'monitor-url-hint'}
                />
                {fieldMessage('url') ? (
                  <p id="monitor-url-error" className="field-error">
                    {fieldMessage('url')}
                  </p>
                ) : (
                  <p id="monitor-url-hint" className="field-hint">
                    Use a public HTTP or HTTPS endpoint.
                  </p>
                )}

                <label htmlFor="monitor-interval">Check interval</label>
                <select
                  id="monitor-interval"
                  value={values.intervalSeconds}
                  onChange={(event) => change('intervalSeconds', Number(event.target.value))}
                >
                  {INTERVALS.map(([seconds, label]) => (
                    <option key={seconds} value={seconds}>
                      {label}
                    </option>
                  ))}
                </select>

                {!current && (
                  <label className="checkbox-label">
                    <input
                      type="checkbox"
                      checked={values.enabled}
                      onChange={(event) => change('enabled', event.target.checked)}
                    />
                    Enable monitoring
                  </label>
                )}
              </fieldset>
              <div className="dialog-actions">
                <button type="submit" className="primary-button" disabled={!canSave}>
                  {pending === 'save' ? 'Saving…' : current ? 'Save changes' : 'Add monitor'}
                </button>
              </div>
            </form>

            {current && (
              <section className="monitor-actions" aria-label="Monitor actions">
                <div className="action-buttons">
                  <button
                    type="button"
                    onClick={runCheck}
                    disabled={Boolean(pending) || !current.enabled || hasUrlEdit}
                  >
                    {pending === 'check' ? 'Checking…' : 'Run check'}
                  </button>
                  <button type="button" onClick={toggleEnabled} disabled={Boolean(pending)}>
                    {current.enabled ? 'Pause monitoring' : 'Resume monitoring'}
                  </button>
                  <button
                    type="button"
                    className="text-button danger-text"
                    onClick={() => {
                      setError(null);
                      setFeedback(null);
                      setConfirmDelete(true);
                    }}
                    disabled={Boolean(pending)}
                  >
                    Delete monitor
                  </button>
                </div>
                {hasUrlEdit && <p className="field-hint">Save the URL before running a check.</p>}
              </section>
            )}
          </>
        )}
      </div>
    </dialog>
  );
}
