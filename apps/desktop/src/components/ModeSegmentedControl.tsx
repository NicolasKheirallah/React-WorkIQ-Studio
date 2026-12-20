import { ToggleButton, Tooltip } from '@fluentui/react-components';

export type PlaygroundMode = 'demo' | 'live';

interface ModeSegmentedControlProps {
  mode: PlaygroundMode;
  onChange: (mode: PlaygroundMode) => void;
  desktopAvailable: boolean;
  disabled?: boolean;
  liveLabel?: string;
  liveDisabledReason?: string;
  ariaLabel?: string;
}

/**
 * Shared Fluent 2 segmented mode switcher used across demo/live playgrounds
 * so every surface presents the exact same control affordance.
 */
export function ModeSegmentedControl({
  mode,
  onChange,
  desktopAvailable,
  disabled = false,
  liveLabel = 'Live (desktop app)',
  liveDisabledReason = 'Live Microsoft 365 requests require the desktop app.',
  ariaLabel = 'Execution mode',
}: ModeSegmentedControlProps) {
  const liveButton = (
    <ToggleButton
      size="small"
      appearance={mode === 'live' ? 'primary' : 'subtle'}
      checked={mode === 'live'}
      disabled={disabled || !desktopAvailable}
      onClick={() => onChange('live')}
    >
      {liveLabel}
    </ToggleButton>
  );

  return (
    <div className="segmented-control" role="group" aria-label={ariaLabel}>
      <ToggleButton
        size="small"
        appearance={mode === 'demo' ? 'primary' : 'subtle'}
        checked={mode === 'demo'}
        disabled={disabled}
        onClick={() => onChange('demo')}
      >
        Synthetic demo
      </ToggleButton>
      {desktopAvailable ? (
        liveButton
      ) : (
        <Tooltip content={liveDisabledReason} relationship="description">
          <span className="segmented-control__tooltip-wrap">{liveButton}</span>
        </Tooltip>
      )}
    </div>
  );
}
