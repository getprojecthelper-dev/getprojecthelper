import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { LoaderCircle, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { deleteMyAccount } from "@/lib/account.functions";
import { signOutAndRedirect } from "@/lib/sign-out";

import "@/components/settings.css";

export const Route = createFileRoute("/_authenticated/settings")({
  head: () => ({
    meta: [
      { title: "Account settings — GetProjectHelper" },
      { name: "description", content: "Manage your GetProjectHelper account details." },
      { property: "og:title", content: "Account settings — GetProjectHelper" },
      { property: "og:description", content: "Manage your account details." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: SettingsPage,
});

function SettingsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const deleteAccount = useServerFn(deleteMyAccount);
  const [name, setName] = useState((user?.user_metadata?.["full_name"] as string) ?? "");
  const [avatarUrl, setAvatarUrl] = useState("");
  // Follows the field on blur, so half-typed addresses are never requested.
  const [avatarPreview, setAvatarPreview] = useState("");
  const [conciseGuidance, setConciseGuidance] = useState(true);
  const [busy, setBusy] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteConfirmation, setDeleteConfirmation] = useState("");
  const [deleteBusy, setDeleteBusy] = useState(false);

  useEffect(() => {
    if (!user) return;
    void supabase
      .from("profiles")
      .select("full_name,avatar_url,preferences")
      .eq("id", user.id)
      .maybeSingle()
      .then(({ data }) => {
        if (!data) return;
        setName(data.full_name ?? "");
        setAvatarUrl(data.avatar_url ?? "");
        setAvatarPreview(data.avatar_url ?? "");
        const preferences = data.preferences as { concise_guidance?: boolean } | null;
        setConciseGuidance(preferences?.concise_guidance ?? true);
      });
  }, [user]);

  const save = async () => {
    if (!user) return;
    setBusy(true);
    const cleanName = name.trim();
    const cleanAvatar = avatarUrl.trim();
    const [{ error }, { error: profileError }] = await Promise.all([
      supabase.auth.updateUser({ data: { full_name: cleanName, avatar_url: cleanAvatar } }),
      supabase
        .from("profiles")
        .update({
          full_name: cleanName,
          avatar_url: cleanAvatar || null,
          preferences: { concise_guidance: conciseGuidance },
        })
        .eq("id", user.id),
    ]);
    setBusy(false);
    if (error || profileError) {
      console.error(error ?? profileError);
      toast.error("We couldn't update your profile.");
      return;
    }
    toast.success("Profile updated.");
  };

  const removeAccount = async () => {
    if (deleteConfirmation !== "DELETE") return;
    setDeleteBusy(true);
    try {
      await deleteAccount({ data: { confirmation: "DELETE" } });
      toast.success("Your account has been deleted.");
      await signOutAndRedirect(queryClient, () => navigate({ to: "/auth", replace: true }));
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "We couldn't delete your account. Please try again.",
      );
      setDeleteBusy(false);
    }
  };

  return (
    <main className="settings-page">
      <h1>Account settings</h1>

      <section className="settings-card" aria-labelledby="settings-profile-title">
        <div className="settings-row">
          <div className="settings-row__intro">
            <h2 id="settings-profile-title">Profile</h2>
            <p>Your name and picture in GetProjectHelper.</p>
            <span className="settings-avatar" aria-hidden="true">
              {avatarPreview.startsWith("https://") ? (
                <img
                  src={avatarPreview}
                  alt=""
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarPreview("")}
                />
              ) : (
                (name.trim() || user?.email || "?").charAt(0).toUpperCase()
              )}
            </span>
          </div>
          <div className="settings-fields">
            <div>
              <Label htmlFor="name">Display name</Label>
              <Input
                id="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your name"
              />
            </div>
            <div>
              <Label htmlFor="email">Email</Label>
              <Input id="email" value={user?.email ?? ""} readOnly disabled />
            </div>
            <div>
              <Label htmlFor="avatar">Avatar image URL</Label>
              <Input
                id="avatar"
                type="url"
                value={avatarUrl}
                onChange={(e) => setAvatarUrl(e.target.value)}
                onBlur={() => setAvatarPreview(avatarUrl.trim())}
                placeholder="https://example.com/photo.jpg"
              />
            </div>
          </div>
        </div>
        <div className="settings-row">
          <div className="settings-row__intro">
            <h2>AI guidance</h2>
            <p>How explanations are written for you.</p>
          </div>
          <label className="settings-check">
            <input
              type="checkbox"
              checked={conciseGuidance}
              onChange={(e) => setConciseGuidance(e.target.checked)}
            />
            <span>
              Keep guidance concise
              <small>Prefer short explanations with one example and one analogy.</small>
            </span>
          </label>
        </div>
        <div className="settings-card__footer">
          <Button className="settings-save" disabled={busy} onClick={() => void save()}>
            {busy ? "Saving…" : "Save changes"}
          </Button>
        </div>
      </section>

      <section className="settings-card settings-action" aria-labelledby="settings-session-title">
        <div>
          <h2 id="settings-session-title">Session</h2>
          <p>Signing out clears this session on this device.</p>
        </div>
        <Button
          variant="outline"
          onClick={() =>
            void signOutAndRedirect(queryClient, () => navigate({ to: "/auth", replace: true }))
          }
        >
          Sign out
        </Button>
      </section>

      <section
        className="settings-card settings-action settings-action--danger"
        aria-labelledby="delete-account-title"
      >
        <div>
          <h2 id="delete-account-title">Delete account</h2>
          <p>Permanently remove your account, projects, documents, and saved project data.</p>
        </div>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            setDeleteConfirmation("");
            setDeleteOpen(true);
          }}
        >
          <Trash2 className="h-4 w-4" /> Delete account
        </Button>
      </section>

      <AlertDialog
        open={deleteOpen}
        onOpenChange={(open) => {
          if (!deleteBusy) setDeleteOpen(open);
        }}
      >
        <AlertDialogContent className="settings-dialog">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete your account permanently?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes your projects, documents, credits history, and account details. Any
              active paid subscription will be canceled immediately. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-2">
            <Label htmlFor="delete-account-confirmation">Type DELETE to confirm</Label>
            <Input
              id="delete-account-confirmation"
              autoComplete="off"
              value={deleteConfirmation}
              onChange={(event) => setDeleteConfirmation(event.target.value)}
              disabled={deleteBusy}
            />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteBusy}>Keep my account</AlertDialogCancel>
            <Button
              type="button"
              variant="destructive"
              disabled={deleteBusy || deleteConfirmation !== "DELETE"}
              onClick={() => void removeAccount()}
            >
              {deleteBusy ? (
                <>
                  <LoaderCircle className="h-4 w-4 animate-spin" /> Deleting…
                </>
              ) : (
                "Delete permanently"
              )}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </main>
  );
}
