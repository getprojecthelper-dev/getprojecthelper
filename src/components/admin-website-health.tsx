import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Activity, AlertTriangle, CheckCircle2, CircleHelp, Copy, Loader2, RefreshCw, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TurnstileWidget } from "@/components/turnstile-widget";
import { getWebsiteHealth, getWebsiteHealthEmailLogs, runWebsiteHealthTest } from "@/lib/website-health.functions";
import { useAuth } from "@/hooks/use-auth";
import type { HealthCheck, HealthStatus, ReviewedHealthCheck } from "@/lib/website-health";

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

function CheckRow({ check }: { check: HealthCheck | ReviewedHealthCheck }) {
  const info = styles[check.status], Icon = info.icon;
  const reviewed = "verification" in check ? check : null;
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const adverse = check.status === "warning" || check.status === "fail";
  return <div className="flex items-start gap-3 border-b border-border/60 py-4 last:border-0">
    <Icon className={"mt-0.5 h-5 w-5 shrink-0 " + info.color} aria-hidden="true" />
    <div className="min-w-0 flex-1 space-y-2">
      <div className="flex flex-wrap items-center gap-2"><strong className="capitalize">{check.label}</strong><span className={"text-xs font-medium " + info.color}>{info.label}</span></div>
      <p className="text-sm text-muted-foreground">{check.detail}</p>
      {reviewed && <p className="text-xs text-muted-foreground">{reviewed.verification} {reviewed.aiReview === "supported" ? "AI evidence review supports this finding." : reviewed.aiReview === "not_needed" ? "AI review not needed." : reviewed.aiReview === "inconclusive" ? "AI review inconclusive." : "AI review unavailable."}</p>}
      {adverse && <div className="space-y-2 rounded-lg border border-border p-3 text-sm">
        <p><strong>Description:</strong> {reviewed?.description || check.detail}</p>
        <p><strong>Recommended solution:</strong> {reviewed?.solution || check.fix || "Review the relevant service logs and reproduce the issue."}</p>
        {reviewed?.prompt && <details className="space-y-2"><summary className="cursor-pointer font-medium">Troubleshooting prompt</summary><textarea aria-label="Troubleshooting prompt" className="w-full rounded-md border border-border bg-background p-2 text-xs" readOnly rows={5} value={reviewed.prompt}/><Button size="sm" variant="outline" onClick={async () => { try { await navigator.clipboard.writeText(reviewed.prompt); setCopied(true); setCopyFailed(false); } catch { setCopyFailed(true); } }}><Copy className="mr-1 h-3.5 w-3.5"/>{copied ? "Copied" : "Copy prompt"}</Button>{copyFailed && <p className="text-xs text-muted-foreground">Select and copy the text above manually.</p>}</details>}
        {!reviewed && <p className="text-xs text-muted-foreground">Single test observation. Run diagnostics or repeat the test with a fresh CAPTCHA before diagnosing an outage.</p>}
      </div>}
    </div>
  </div>;
}

export function AdminWebsiteHealth() {
  const { user } = useAuth();
  const fetchHealth = useServerFn(getWebsiteHealth);
  const runTest = useServerFn(runWebsiteHealthTest);
  const fetchEmailLogs = useServerFn(getWebsiteHealthEmailLogs);
  const emailLogs = useQuery({ queryKey: ["admin-health-email-logs", user?.id], queryFn: () => fetchEmailLogs(), enabled: Boolean(user?.id), retry: false, refetchInterval: 30000 });
  const health = useQuery({ queryKey: ["admin-website-health", user?.id], queryFn: () => fetchHealth(), enabled: Boolean(user?.id), retry: false, staleTime: Infinity, refetchOnWindowFocus: false });
  const [action, setAction] = useState<Action>("signup");
  const [token, setToken] = useState<string | null>(null);
  const [otp, setOtp] = useState("");
  const [resetKey, setResetKey] = useState(0);
  const [results, setResults] = useState<HealthCheck[]>([]);
  const test = useMutation({
    mutationFn: () => runTest({ data: { action, ...(token && action !== "missing" ? { token } : {}), ...(action === "verify" ? { otp } : {}) } }),
    onSuccess: (r) => { setResults(old => [...old.filter(item => item.id !== r.id), r]); void emailLogs.refetch(); },
    onSettled: () => { setToken(null); setOtp(""); setResetKey(k => k + 1); },
  });
  if (health.isPending) return <div className="panel flex items-center gap-3 p-6"><Loader2 className="h-5 w-5 animate-spin" /> Running website diagnostics…</div>;
  if (health.isError || !health.data) return <div className="panel space-y-3 p-6"><h2 className="font-display text-xl">Website Health</h2><p className="text-sm text-destructive">Unable to load diagnostics. Check your admin session or service availability.</p><Button onClick={() => void health.refetch()}>Retry</Button></div>;
  const checks = health.data.checks;
  const all = checks;
  const groups: HealthStatus[] = ["pass", "fail", "warning", "not_checked"];
  return <section className="space-y-5">
    <header className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="flex items-center gap-2 font-display text-2xl"><Activity className="h-5 w-5 text-primary"/>Website Health</h2><p className="mt-1 text-sm text-muted-foreground">Two independent read-only scans followed by an AI evidence review. Run again to refresh; AI reviews use provider tokens.</p></div><Button disabled={health.isFetching} onClick={() => void health.refetch()}><RefreshCw className={"mr-2 h-4 w-4 " + (health.isFetching ? "animate-spin" : "")}/>{health.isFetching ? "Verifying…" : "Run diagnostics"}</Button></header>
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{groups.map(status => <div key={status} className="panel p-4"><p className="text-xs text-muted-foreground">{styles[status].label}</p><p className={"font-display text-3xl " + styles[status].color}>{all.filter(c => c.status === status).length}</p></div>)}</div>
    <div className="panel p-5"><h3 className="font-semibold">{all.some(c => c.status === "fail") ? "Issues detected" : "No verified failures detected"}</h3><p className="text-sm text-muted-foreground">Last scan: {new Date(health.data.checkedAt).toLocaleString()}. AI review: {health.data.aiReview.replaceAll("_", " ")}. AI reviews evidence, not the live services independently. Passing checks do not guarantee complete functionality or security.</p>{all.filter(c => c.status === "fail").map(c => <CheckRow key={c.id} check={c}/>)}</div>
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
    <div className="panel space-y-3 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="font-display text-lg">Email testing logs</h3><p className="text-xs text-muted-foreground">Latest 100 events from the last seven days. Test requests and email webhook events are separate; HTTP acceptance is not inbox delivery.</p></div><Button size="sm" variant="outline" disabled={emailLogs.isFetching} onClick={() => void emailLogs.refetch()}><RefreshCw className="mr-1 h-4 w-4"/>Refresh logs</Button></div>
      {emailLogs.isPending ? <p className="text-sm">Loading email logs…</p> : emailLogs.isError || !emailLogs.data?.available ? <p className="text-sm text-amber-500">Email logs are unavailable. Apply the website health email log migration and check service-role access.</p> : emailLogs.data.logs.length === 0 ? <p className="text-sm text-muted-foreground">No email test or webhook activity recorded yet. Run a dedicated signup or OTP test.</p> : <div className="overflow-x-auto"><table className="w-full text-left text-xs"><thead><tr className="border-b border-border text-muted-foreground"><th className="py-2 pr-3">Time</th><th className="py-2 pr-3">Source / action</th><th className="py-2 pr-3">Result</th><th className="py-2">Details</th></tr></thead><tbody>{emailLogs.data.logs.map(log => <tr className="border-b border-border/50 align-top" key={log.id}><td className="whitespace-nowrap py-3 pr-3">{new Date(log.created_at).toLocaleString()}</td><td className="py-3 pr-3 capitalize">{log.source} / {log.action.replaceAll("_"," ")}</td><td className="py-3 pr-3 capitalize">{log.status.replaceAll("_"," ")}</td><td className="py-3">{log.detail}</td></tr>)}</tbody></table></div>}
      <p className="text-xs text-muted-foreground">Logs never include recipient addresses, codes, passwords, message bodies or raw provider errors.</p>
    </div>
    <div className="panel p-5"><h3 className="font-display text-lg">Service diagnostics & recent signals</h3>{checks.map(c => <CheckRow key={c.id} check={c}/>)}</div>
    <p className="text-xs text-muted-foreground">Email acceptance does not guarantee inbox delivery. This is an in-app diagnostic, not continuous external monitoring or a penetration test.</p>
  </section>;
}
