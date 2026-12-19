import { useState } from 'react';
import { Button, Input } from '@fluentui/react-components';
import { newId } from '@workiq-studio/core';
import { useAppStore } from '@/app/store';
import { variableProblem, type Environment } from '@/lib/variables';

export function EnvironmentsSection() {
  const environments = useAppStore((state) => state.settings.environments);
  const activeId = useAppStore((state) => state.settings.activeEnvironmentId);
  const updateSettings = useAppStore((state) => state.updateSettings);
  const [newName, setNewName] = useState('');
  const [name, setName] = useState('');
  const [value, setValue] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const active = environments.find((environment) => environment.id === activeId);

  const create = () => {
    const environment = { id: newId('env'), name: newName.trim(), variables: {} };
    updateSettings({
      environments: [...environments, environment],
      activeEnvironmentId: environment.id,
    });
    setNewName('');
  };

  const replace = (next: Environment) =>
    updateSettings({
      environments: environments.map((entry) => (entry.id === next.id ? next : entry)),
    });

  const addVariable = () => {
    if (!active) return;
    const next = variableProblem(name.trim(), value);
    setProblem(next);
    if (next) return;
    replace({ ...active, variables: { ...active.variables, [name.trim()]: value } });
    setName('');
    setValue('');
  };

  const removeVariable = (key: string) => {
    if (!active) return;
    const { [key]: _removed, ...rest } = active.variables;
    replace({ ...active, variables: rest });
  };

  return (
    <section className="settings-section" id="environments">
      <div className="settings-section__head">
        <div>
          <h2>Environments</h2>
          <p>
            Write <code>{'{{tenantId}}'}</code> or <code>{'{{endpoint}}'}</code> in tool arguments
            and endpoints. The active environment fills them in just before sending. Values are
            stored in plain text, so keep secrets out.
          </p>
        </div>
      </div>

      <div className="env-row">
        <label htmlFor="env-active">Active environment</label>
        <select
          id="env-active"
          className="native-select"
          value={active?.id ?? ''}
          onChange={(event) => updateSettings({ activeEnvironmentId: event.target.value || null })}
        >
          <option value="">None</option>
          {environments.map((environment) => (
            <option key={environment.id} value={environment.id}>
              {environment.name}
            </option>
          ))}
        </select>
        {active ? (
          <Button
            appearance="subtle"
            onClick={() =>
              updateSettings({
                environments: environments.filter((entry) => entry.id !== active.id),
                activeEnvironmentId: null,
              })
            }
          >
            Delete “{active.name}”
          </Button>
        ) : null}
      </div>

      <div className="env-row">
        <Input
          aria-label="New environment name"
          placeholder="New environment name"
          value={newName}
          onChange={(_, data) => setNewName(data.value)}
        />
        <Button onClick={create} disabled={!newName.trim()}>
          Add environment
        </Button>
      </div>

      {active ? (
        <>
          <table className="check-table">
            <thead>
              <tr>
                <th scope="col">Variable</th>
                <th scope="col">Value</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(active.variables).map(([key, entry]) => (
                <tr key={key}>
                  <td>
                    <code>{key}</code>
                  </td>
                  <td>{entry}</td>
                  <td>
                    <Button
                      size="small"
                      appearance="subtle"
                      aria-label={`Remove ${key}`}
                      onClick={() => removeVariable(key)}
                    >
                      Remove
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="env-row">
            <Input
              aria-label="Variable name"
              placeholder="tenantId"
              value={name}
              onChange={(_, data) => setName(data.value)}
              spellCheck={false}
            />
            <Input
              aria-label="Variable value"
              placeholder="Value"
              value={value}
              onChange={(_, data) => setValue(data.value)}
              spellCheck={false}
            />
            <Button onClick={addVariable} disabled={!name.trim()}>
              Add variable
            </Button>
          </div>
          {problem ? (
            <p className="env-problem" role="alert">
              {problem}
            </p>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
