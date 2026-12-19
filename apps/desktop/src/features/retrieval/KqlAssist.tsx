import { useState } from 'react';
import { Button, Input } from '@fluentui/react-components';
import { appendTerm, KQL_PROPERTIES, kqlWarnings } from '@/lib/kql';

/** Warnings for the filter, and a way to add a term without typing the syntax. */
export function KqlAssist({
  filter,
  dataSource,
  label,
  onChange,
}: {
  filter: string;
  dataSource: string;
  /** Distinguishes the controls when two queries are on screen. */
  label: string;
  onChange: (next: string) => void;
}) {
  const [property, setProperty] = useState<string>('FileType');
  const [value, setValue] = useState('');
  const warnings = kqlWarnings(filter, dataSource);

  return (
    <>
      {warnings.length > 0 ? (
        <div className="kql-warnings" role="status">
          <strong>Check the filter. Invalid KQL runs the query without any filter.</strong>
          <ul>
            {warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {dataSource !== 'externalItem' ? (
        <div className="kql-builder">
          <select
            className="native-select"
            aria-label={`${label}: property to filter on`}
            value={property}
            onChange={(event) => setProperty(event.target.value)}
          >
            {KQL_PROPERTIES.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
          <Input
            aria-label={`${label}: value to filter on`}
            placeholder="Value"
            value={value}
            onChange={(_, data) => setValue(data.value)}
          />
          <Button
            size="small"
            disabled={!value.trim()}
            onClick={() => {
              onChange(appendTerm(filter, property, value));
              setValue('');
            }}
          >
            Add to filter
          </Button>
        </div>
      ) : null}
    </>
  );
}
