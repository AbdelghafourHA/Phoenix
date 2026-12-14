"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Check, Copy, Loader2, ShieldCheck, ShieldOff } from "lucide-react";
import { apiClient } from "@/lib/api-client";
import QrCode from "@/components/shared/QrCode";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

// Two-step verification of the admin (authenticator app).
// Steps to turn it on: password -> scan the code and type the first 6 digits
// -> save the backup codes (shown only once).
type Status = { enabled: boolean; backupCodesLeft: number; available: boolean };
type Setup = { secret: string; otpauthUrl: string };
// Which small form is open under the status line
type Panel = "none" | "password" | "scan" | "codes" | "disable" | "regen";

const STATUS_KEY = ["two-factor-status"];

export default function TwoFactorSettings() {
  const t = useTranslations("TwoFactor");
  const queryClient = useQueryClient();

  const [panel, setPanel] = useState<Panel>("none");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [setup, setSetup] = useState<Setup | null>(null);
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [copied, setCopied] = useState<"key" | "codes" | null>(null);

  const { data: status, isLoading } = useQuery<Status>({
    queryKey: STATUS_KEY,
    queryFn: async () => (await apiClient("/auth/2fa/status")).data,
  });

  const refreshStatus = () =>
    queryClient.invalidateQueries({ queryKey: STATUS_KEY });

  const closePanel = () => {
    setPanel("none");
    setPassword("");
    setCode("");
    setSetup(null);
  };

  // Step 1: the password makes the server create a new key
  const setupMutation = useMutation({
    mutationFn: () =>
      apiClient("/auth/2fa/setup", {
        method: "POST",
        body: JSON.stringify({ password }),
      }),
    onSuccess: (res) => {
      setSetup(res.data);
      setPassword("");
      setCode("");
      setPanel("scan");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  // Step 2: the first code of the app proves the key was copied right
  const enableMutation = useMutation({
    mutationFn: () =>
      apiClient("/auth/2fa/enable", {
        method: "POST",
        body: JSON.stringify({ code: code.trim() }),
      }),
    onSuccess: (res) => {
      setBackupCodes(res.data.backupCodes);
      setSetup(null);
      setCode("");
      setPanel("codes");
      toast.success(t("enabledToast"));
      refreshStatus();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const disableMutation = useMutation({
    mutationFn: () =>
      apiClient("/auth/2fa/disable", {
        method: "POST",
        body: JSON.stringify({ password, code: code.trim() }),
      }),
    onSuccess: () => {
      closePanel();
      toast.success(t("disabledToast"));
      refreshStatus();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const regenMutation = useMutation({
    mutationFn: () =>
      apiClient("/auth/2fa/backup-codes", {
        method: "POST",
        body: JSON.stringify({ password, code: code.trim() }),
      }),
    onSuccess: (res) => {
      setBackupCodes(res.data.backupCodes);
      setPassword("");
      setCode("");
      setPanel("codes");
      toast.success(t("newCodesToast"));
      refreshStatus();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const copy = async (text: string, what: "key" | "codes") => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      // Clipboard blocked: the text stays on screen to copy by hand
    }
  };

  const busy =
    setupMutation.isPending ||
    enableMutation.isPending ||
    disableMutation.isPending ||
    regenMutation.isPending;

  const canConfirm = password.length > 0 && code.trim().length >= 6;

  return (
    <section
      className="anim-up rounded-2xl border border-border bg-white p-5 shadow-sm sm:p-6"
      style={{ "--delay": "100ms" } as React.CSSProperties}
    >
      <div className="mb-1 flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-lg font-bold">
          {status?.enabled ? (
            <ShieldCheck className="h-5 w-5 text-emerald-600" />
          ) : (
            <ShieldOff className="h-5 w-5 text-muted-foreground" />
          )}
          {t("title")}
        </h2>
        {status && (
          <span
            className={
              "rounded-full px-3 py-1 text-xs font-semibold " +
              (status.enabled
                ? "bg-emerald-100 text-emerald-700"
                : "bg-muted text-muted-foreground")
            }
          >
            {status.enabled ? t("statusOn") : t("statusOff")}
          </span>
        )}
      </div>
      <p className="mb-4 text-sm text-muted-foreground">{t("description")}</p>

      {isLoading && <Loader2 className="h-5 w-5 animate-spin" />}

      {/* ---------- OFF ---------- */}
      {status && !status.enabled && panel === "none" && (
        <>
          {!status.available && (
            <p className="mb-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
              {t("unavailable")}
            </p>
          )}
          <Button
            type="button"
            disabled={!status.available}
            onClick={() => setPanel("password")}
            className="rounded-full px-6"
          >
            {t("enableBtn")}
          </Button>
        </>
      )}

      {panel === "password" && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (password && !busy) setupMutation.mutate();
          }}
          className="space-y-3"
        >
          <div className="space-y-2">
            <Label htmlFor="tf-password">{t("passwordLabel")}</Label>
            <Input
              id="tf-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoFocus
            />
          </div>
          <div className="flex gap-2">
            <Button
              type="submit"
              disabled={!password || busy}
              className="rounded-full px-6"
            >
              {setupMutation.isPending && (
                <Loader2 className="h-4 w-4 animate-spin" />
              )}
              {t("continueBtn")}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={closePanel}
              className="rounded-full px-6"
            >
              {t("cancelBtn")}
            </Button>
          </div>
        </form>
      )}

      {panel === "scan" && setup && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (code.trim().length >= 6 && !busy) enableMutation.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <p className="text-sm font-semibold">{t("scanTitle")}</p>
            <p className="mt-1 text-xs text-muted-foreground">
              {t("scanHint")}
            </p>
          </div>

          <div className="flex justify-center">
            <QrCode
              value={setup.otpauthUrl}
              label={t("qrAlt")}
              className="h-48 w-48 rounded-lg border border-border bg-white"
            />
          </div>

          <div className="space-y-2">
            <p className="text-xs text-muted-foreground">{t("manualKey")}</p>
            <div className="flex items-center gap-2">
              <code
                dir="ltr"
                className="flex-1 select-all break-all rounded-lg bg-muted px-3 py-2 text-center font-mono text-sm tracking-wider"
              >
                {setup.secret.match(/.{1,4}/g)?.join(" ")}
              </code>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => copy(setup.secret, "key")}
                className="rounded-full"
              >
                {copied === "key" ? (
                  <Check className="h-4 w-4" />
                ) : (
                  <Copy className="h-4 w-4" />
                )}
                {copied === "key" ? t("copied") : t("copyKey")}
              </Button>
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="tf-first-code">{t("codeStep")}</Label>
            <Input
              id="tf-first-code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder={t("codePlaceholder")}
              autoComplete="one-time-code"
              inputMode="numeric"
              maxLength={7}
              dir="ltr"
              className="text-center text-lg tracking-widest"
            />
          </div>

          <div className="flex gap-2">
            <Button
              type="submit"
              disabled={code.trim().length < 6 || busy}
              className="rounded-full px-6"
            >
              {enableMutation.isPending && (
                <Loader2 className="h-4 w-4 animate-spin" />
              )}
              {t("activateBtn")}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={closePanel}
              className="rounded-full px-6"
            >
              {t("cancelBtn")}
            </Button>
          </div>
        </form>
      )}

      {/* ---------- backup codes (shown once) ---------- */}
      {panel === "codes" && (
        <div className="space-y-3">
          <p className="text-sm font-semibold">{t("backupTitle")}</p>
          <p className="text-xs text-muted-foreground">{t("backupHint")}</p>
          <div
            dir="ltr"
            className="grid grid-cols-2 gap-2 rounded-xl bg-muted p-4 font-mono text-sm tracking-wider"
          >
            {backupCodes.map((c) => (
              <span key={c} className="select-all text-center">
                {c}
              </span>
            ))}
          </div>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => copy(backupCodes.join("\n"), "codes")}
              className="rounded-full px-6"
            >
              {copied === "codes" ? (
                <Check className="h-4 w-4" />
              ) : (
                <Copy className="h-4 w-4" />
              )}
              {copied === "codes" ? t("copied") : t("copyCodes")}
            </Button>
            <Button
              type="button"
              onClick={() => {
                setBackupCodes([]);
                setPanel("none");
              }}
              className="rounded-full px-6"
            >
              {t("doneBtn")}
            </Button>
          </div>
        </div>
      )}

      {/* ---------- ON ---------- */}
      {status?.enabled && panel === "none" && (
        <div className="space-y-5">
          <div>
            <p className="text-sm font-semibold">{t("regenTitle")}</p>
            <p className="mt-1 text-xs text-muted-foreground">
              {t("backupLeft", { count: status.backupCodesLeft })}
              {status.backupCodesLeft <= 2 && (
                <span className="ms-1 font-semibold text-amber-700">
                  {t("lowBackup")}
                </span>
              )}
            </p>
            <p className="mb-3 text-xs text-muted-foreground">
              {t("regenHint")}
            </p>
            <Button
              type="button"
              variant="outline"
              onClick={() => setPanel("regen")}
              className="rounded-full px-6"
            >
              {t("regenBtn")}
            </Button>
          </div>

          <div className="border-t border-border pt-5">
            <p className="text-sm font-semibold">{t("disableTitle")}</p>
            <p className="mb-3 mt-1 text-xs text-muted-foreground">
              {t("disableHint")}
            </p>
            <Button
              type="button"
              variant="outline"
              onClick={() => setPanel("disable")}
              className="rounded-full px-6"
            >
              {t("disableBtn")}
            </Button>
          </div>
        </div>
      )}

      {(panel === "disable" || panel === "regen") && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!canConfirm || busy) return;
            if (panel === "disable") disableMutation.mutate();
            else regenMutation.mutate();
          }}
          className="space-y-3"
        >
          <p className="text-sm font-semibold">
            {panel === "disable" ? t("disableTitle") : t("regenTitle")}
          </p>
          <p className="text-xs text-muted-foreground">{t("confirmHint")}</p>
          <div className="space-y-2">
            <Label htmlFor="tf-confirm-password">{t("passwordLabel")}</Label>
            <Input
              id="tf-confirm-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="tf-confirm-code">{t("codeOrBackup")}</Label>
            <Input
              id="tf-confirm-code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              autoComplete="one-time-code"
              autoCapitalize="characters"
              spellCheck={false}
              maxLength={20}
              dir="ltr"
              className="text-center tracking-widest"
            />
          </div>
          <div className="flex gap-2">
            <Button
              type="submit"
              disabled={!canConfirm || busy}
              variant={panel === "disable" ? "destructive" : "default"}
              className="rounded-full px-6"
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              {panel === "disable" ? t("disableBtn") : t("regenBtn")}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={closePanel}
              className="rounded-full px-6"
            >
              {t("cancelBtn")}
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}
