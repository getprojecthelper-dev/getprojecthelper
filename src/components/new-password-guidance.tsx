import { Check } from "lucide-react";
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "@/lib/password-policy";

export function NewPasswordGuidance({ id, password }: { id: string; password: string }) {
  const remaining = PASSWORD_MIN_LENGTH - password.length;
  const tooLong = password.length > PASSWORD_MAX_LENGTH;
  const ok = password.length > 0 && remaining <= 0 && !tooLong;
  return (
    <p
      id={id}
      aria-live="polite"
      className="flex items-start gap-1.5 text-[13px] leading-5 text-auth-sage"
    >
      {ok ? (
        <>
          <Check className="mt-0.5 size-3.5 shrink-0 text-[#15803d]" aria-hidden="true" />
          <span>Long enough. A few unrelated words make a strong, memorable password.</span>
        </>
      ) : password.length === 0 ? (
        <span>
          At least {PASSWORD_MIN_LENGTH} characters. A few unrelated words you have never used
          before work well.
        </span>
      ) : tooLong ? (
        <span>Use {PASSWORD_MAX_LENGTH} characters or fewer.</span>
      ) : (
        <span>
          {remaining} more {remaining === 1 ? "character" : "characters"} to go.
        </span>
      )}
    </p>
  );
}
