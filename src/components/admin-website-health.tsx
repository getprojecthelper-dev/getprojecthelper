import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Activity, AlertTriangle, CheckCircle2, CircleHelp, Loader2, RefreshCw, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TurnstileWidget } from "@/components/turnstile-widget";
import { getWebsiteHealth, runWebsiteHealthTest } from "@/lib/website-health.functions";
import { useAuth } from "@/hooks/use-auth";
import type { HealthCheck, HealthStatus } from "@/lib/website-health";

const styles = {
  pass: { label: "Passed", icon: CheckCircle2, color: "text-emerald-500" },
  warning: { label: "Needs attention", icon: AlertTriangle, color: "text-amber-500" },
  fail: { label: "Failed", icon: ShieldAlert, color: "text-destructive" },
  not_checked: { label: "Not verified", icon: CircleHelp, color: "text-muted-foreground" },
};
type Action = "signup" | "login" | "resend" | "verify" | "reset" | "missing";
const actions = [
  { id: "signup", name: "Signup" }, { id: "login", name: "Login" }, { id: "resend", name: "Resend OTP" }, { id: "verify", name: "Verify OTP" }, { id: "reset", name: "Password recovery" }, { id: "missing", name: "OTP did not arrive" },
] as const;

function CheckRow({ check }: { check: HealthCheck }) {
  const info = styles[check.status], Icon = info.icon;
  return <div className="flex items-start gap-3 border-b border-border/60 py-4 last:border-0">
    <Icon className={"mt-0.5 h-5 w-5 shrink-0 " + info.color} aria-hidden="true" />
    <div className="min-w-0 flex-1 space-y-1">
      <div className="flex flex-wrap items-center gap-2"><strong className="capitalize">{check.label}</strong><span className={"text-xs font-medium " + info.color}>{info.label}</span></div>
      <p className="text-sm text-muted-foreground">{check.detail}</p>
      {check.status !== "pass" && check.fix && <p className="text-sm"><strong>Recommended fix:</strong> {check.fix}</p>}
    </div>
  </div>;
}

export function AdminWebsiteHealth() {
  const { user } = useAuth();
  const fetchHealth = useServerFn(getWebsiteHealth);
  const runTest = useServerFn(runWebsiteHealthTest);
  const health = useQuery({ queryKey: ["admin-website-health", user?.id], queryFn: () => fetchHealth(), enabled: Boolean(user?.id), retry: false, refetchInterval: 120000, refetchOnWindowFocus: false });
  const [action, setAction] = useState<Action>("signup");
  const [token, setToken] = useState<string | null>(null);
  const [otp, setOtp] = useState("");
  const [resetKey, setResetKey] = useState(0);
  const [results, setResults] = useState<HealthCheck[]>([]);
  const test = useMutation({
    mutationFn: () => runTest({ data: { action, ...(token && action !== "missing" ? { token } : {}), ...(action === "verify" ? { otp } : {}) } }),
    onSuccess: (r) => { setResults(old => [...old.filter(item => item.id !== r.id), r]); void health.refetch(); },
    onSettled: () => { setToken(null); setOtp(""); setResetKey(k => k + 1); },
  });
  if (health.isPending) return <div className="panel flex items-center gap-3 p-6"><Loader2 className="h-5 w-5 animate-spin" /> Running website diagnostics…</div>;
  if (health.isError || !health.data) return <div className="panel space-y-3 p-6"><h2 className="font-display text-xl">Website Health</h2><p className="text-sm text-destructive">Unable to load diagnostics. Check your admin session or service availability.</p><Button onClick={() => void health.refetch()}>Retry</Button></div>;
  const checks = health.data.checks;
  const all = [...checks, ...results];
  const groups: HealthStatus[] = ["pass", "fail", "warning", "not_checked"];
  return <section className="space-y-5">
    <header className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="flex items-center gap-2 font-display text-2xl"><Activity className="h-5 w-5 text-primary"/>Website Health</h2><p className="mt-1 text-sm text-muted-foreground">Automatically refreshes every two minutes while open. Diagnose broken services and recommended fixes.</p></div><Button disabled={health.isFetching} onClick={() => void health.refetch()}><RefreshCw className={"mr-2 h-4 w-4 " + (health.isFetching ? "animate-spin" : "")}/>Run diagnostics</Button></header>
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{groups.map(status => <div key={status} className="panel p-4"><p className="text-xs text-muted-foreground">{styles[status].label}</p><p className={"font-display text-3xl " + styles[status].color}>{all.filter(c => c.status === status).length}</p></div>)}</div>
    <div className="panel p-5"><h3 className="font-semibold">{all.some(c => c.status === "fail") ? "Issues detected" : "No verified failures detected"}</h3><p className="text-sm text-muted-foreground">Last scan: {new Date(health.data.checkedAt).toLocaleString()}. Passing checks do not guarantee complete functionality or security.</p>{all.filter(c => c.status === "fail").map(c => <CheckRow key={c.id} check={c}/>)}</div>
    <div className="panel space-y-4 p-5">
      <h3 className="font-display text-lg">Authentication journey test</h3>
      <p className="text-sm text-muted-foreground">Run real requests using a dedicated non-admin test account and controlled inbox. CAPTCHA stays enabled; no customer accounts or payments are changed.</p>
      {!health.data.testConfigured ? <p className="rounded-lg border border-amber-500/30 p-3 text-sm">Set server secrets <code>WEBSITE_HEALTH_TEST_EMAIL</code> and <code>WEBSITE_HEALTH_TEST_PASSWORD</code> to enable controlled tests.</p> : <>
        <div className="flex flex-wrap gap-2">{actions.map(a => <Button key={a.id} variant={action === a.id ? "default" : "outline"} disabled={test.isPending} onClick={() => { setAction(a.id); setToken(null); setOtp(""); setResetKey(k => k + 1); }}>{a.name}</Button>)}</div>
        {action !== "missing" && <TurnstileWidget action={action === "reset" ? "login" : action === "resend" ? "verify" : action} onToken={setToken} resetKey={resetKey} />}
        {action === "verify" && <div className="space-y-1"><label htmlFor="website-health-otp" className="text-sm">Code from dedicated test inbox</label><Input id="website-health-otp" className="max-w-48" value={otp} inputMode="numeric" autoComplete="off" maxLength={8} onChange={e => setOtp(e.target.value.replace(/\D/g, ""))} /></div>}
        <Button disabled={test.isPending || (action !== "missing" && !token) || (action === "verify" && !/^\d{6,8}$/.test(otp))} onClick={() => test.mutate()}>{test.isPending ? "Testing…" : action === "missing" ? "Record missing OTP" : "Run selected test"}</Button>
        {test.isError && <p role="alert" className="text-sm text-destructive">Test failed to run. Check your admin session and server logs.</p>}
        {results.map(c => <CheckRow key={c.id} check={c}/>)}
      </>}
    </div>
    <div className="panel p-5"><h3 className="font-display text-lg">Service diagnostics & recent signals</h3>{checks.map(c => <CheckRow key={c.id} check={c}/>)}</div>
    <p className="text-xs text-muted-foreground">Email acceptance does not guarantee inbox delivery. This is an in-app diagnostic, not continuous external monitoring or a penetration test.</p>
  </section>;
}
