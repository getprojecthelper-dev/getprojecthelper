import { useRef, useState } from "react";

/**
 * One real input (so paste, autofill and screen readers work) drawn as
 * separate digit boxes. Shows six boxes and grows to eight for longer codes.
 */
export function AuthCodeInput({
  id,
  value,
  onChange,
  disabled,
  describedBy,
  maxLength = 8,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  describedBy?: string;
  maxLength?: number;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [focused, setFocused] = useState(false);
  const boxes = Math.min(maxLength, Math.max(6, value.length + (value.length >= 6 ? 1 : 0)));

  return (
    <div className="auth-code" onClick={() => inputRef.current?.focus()}>
      <input
        ref={inputRef}
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]{6,8}"
        maxLength={maxLength}
        aria-describedby={describedBy}
        value={value}
        disabled={disabled}
        autoFocus
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onChange={(event) => onChange(event.target.value.replace(/\D/g, "").slice(0, maxLength))}
        className="auth-code__input"
      />
      <div className="auth-code__boxes" aria-hidden="true">
        {Array.from({ length: boxes }, (_, index) => {
          const active = focused && index === Math.min(value.length, boxes - 1);
          return (
            <span
              key={index}
              className={`auth-code__box ${value[index] ? "is-filled" : ""} ${active ? "is-active" : ""}`}
            >
              {value[index] ?? ""}
            </span>
          );
        })}
      </div>
    </div>
  );
}
