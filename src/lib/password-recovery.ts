const PASSWORD_RECOVERY_PENDING_KEY = "getprojecthelper.password-recovery-pending";

export function isPasswordRecoveryPending() {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(PASSWORD_RECOVERY_PENDING_KEY) === "true";
  } catch {
    return false;
  }
}

export function markPasswordRecoveryPending() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PASSWORD_RECOVERY_PENDING_KEY, "true");
  } catch {
    // Auth flow still works in browsers that block local storage.
  }
}

export function clearPasswordRecoveryPending() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(PASSWORD_RECOVERY_PENDING_KEY);
  } catch {
    // Auth flow still works in browsers that block local storage.
  }
}
