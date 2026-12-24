"use client";

interface AuthFieldProps {
  label: string;
  type: "email" | "password" | "text";
  value: string;
  onChange: (v: string) => void;
  autoComplete?: string;
  required?: boolean;
  minLength?: number;
  disabled?: boolean;
}

export function AuthField({
  label,
  type,
  value,
  onChange,
  autoComplete,
  required,
  minLength,
  disabled,
}: AuthFieldProps): React.ReactElement {
  return (
    <label className="block">
      <span className="text-[12px] font-medium text-sentinel-muted">
        {label}
      </span>
      <input
        type={type}
        value={value}
        autoComplete={autoComplete}
        required={required}
        minLength={minLength}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className="input mt-1.5"
      />
    </label>
  );
}
