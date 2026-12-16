interface SettingsToggleProps {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}

export function SettingsToggle({
  label,
  description,
  checked,
  onChange,
  disabled = false,
}: SettingsToggleProps) {
  return (
    <div
      className={`flex items-center justify-between gap-3 border border-accent/20 bg-surface-overlay px-3 py-3 ${
        disabled ? "opacity-70" : ""
      }`}
    >
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-gray-200">{label}</span>
        {description && (
          <span className="mt-0.5 block text-xs text-gray-500">{description}</span>
        )}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`cyber-toggle ${checked ? "cyber-toggle-on" : "cyber-toggle-off"}`}
      >
        <span
          className={`cyber-toggle-thumb ${checked ? "cyber-toggle-thumb-on" : ""}`}
        />
      </button>
    </div>
  );
}
