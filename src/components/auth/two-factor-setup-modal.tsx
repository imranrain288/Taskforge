"use client";

import * as React from "react";
import Image from "next/image";
import { toast } from "sonner";
import {
  ShieldCheck,
  Copy,
  Check,
  AlertTriangle,
  Download,
  KeyRound,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  initiateTwoFactorSetupAction,
  confirmTwoFactorEnableAction,
} from "@/actions/two-factor.actions";

interface TwoFactorSetupModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export function TwoFactorSetupModal({
  isOpen,
  onClose,
  onSuccess,
}: TwoFactorSetupModalProps) {
  const dialogRef = React.useRef<HTMLDialogElement>(null);
  const [step, setStep] = React.useState<"loading" | "scan" | "backup">("loading");
  const [qrCodeDataUrl, setQrCodeDataUrl] = React.useState("");
  const [secret, setSecret] = React.useState("");
  const [verificationCode, setVerificationCode] = React.useState("");
  const [verifying, setVerifying] = React.useState(false);
  const [backupCodes, setBackupCodes] = React.useState<string[]>([]);
  const [copiedCodes, setCopiedCodes] = React.useState(false);

  // Load TOTP setup
  React.useEffect(() => {
    if (!isOpen) {
      setStep("loading");
      setVerificationCode("");
      return;
    }

    const loadSetup = async () => {
      setStep("loading");
      const res = await initiateTwoFactorSetupAction();
      if (res.success && res.data) {
        setQrCodeDataUrl(res.data.qrCodeDataUrl);
        setSecret(res.data.secret);
        setStep("scan");
      } else {
        toast.error(res.error || "Failed to initialize 2FA setup.");
        onClose();
      }
    };

    loadSetup();
  }, [isOpen, onClose]);

  // Handle native <dialog> with closedby="any"
  React.useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen) {
      if (!dialog.open) dialog.showModal();
    } else {
      if (dialog.open) dialog.close();
    }

    const handleBackdropClick = (e: MouseEvent) => {
      if (e.target === dialog && step !== "backup") {
        const rect = dialog.getBoundingClientRect();
        const isInDialog =
          rect.top <= e.clientY &&
          e.clientY <= rect.top + rect.height &&
          rect.left <= e.clientX &&
          e.clientX <= rect.left + rect.width;
        if (!isInDialog) onClose();
      }
    };

    dialog.addEventListener("click", handleBackdropClick);
    return () => dialog.removeEventListener("click", handleBackdropClick);
  }, [isOpen, onClose, step]);

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (verificationCode.length !== 6) {
      toast.error("Please enter a 6-digit code.");
      return;
    }

    setVerifying(true);
    const res = await confirmTwoFactorEnableAction({
      secret,
      token: verificationCode,
    });
    setVerifying(false);

    if (!res.success || !res.data) {
      toast.error(res.error || "Invalid verification code.");
      return;
    }

    setBackupCodes(res.data.backupCodes);
    setStep("backup");
    toast.success("Two-factor authentication enabled!");
  };

  const copyBackupCodes = () => {
    navigator.clipboard.writeText(backupCodes.join("\n"));
    setCopiedCodes(true);
    toast.success("Backup codes copied to clipboard!");
    setTimeout(() => setCopiedCodes(false), 2000);
  };

  const downloadBackupCodes = () => {
    const blob = new Blob([backupCodes.join("\n")], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `taskforge-recovery-codes.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleFinish = () => {
    onSuccess();
    onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      closedby={step === "backup" ? "closerequest" : "any"}
      aria-labelledby="totp-title"
      className="w-full max-w-md rounded-lg border bg-background p-0 shadow-2xl backdrop:bg-black/50"
    >
      <div className="p-6">
        <div className="flex items-center justify-between border-b pb-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-primary" />
            <h3 id="totp-title" className="text-base font-semibold">
              Two-Factor Authentication (TOTP)
            </h3>
          </div>
          <Button variant="ghost" size="icon" onClick={onClose}>
            <X className="h-4 w-4" />
          </Button>
        </div>

        {step === "loading" && (
          <div className="py-12 text-center text-sm text-muted-foreground">
            Initializing security credentials...
          </div>
        )}

        {step === "scan" && (
          <div className="space-y-4 pt-4">
            <p className="text-xs text-muted-foreground">
              Scan this QR code using an authenticator app such as Google
              Authenticator, 1Password, Authy, or Microsoft Authenticator.
            </p>

            <div className="flex justify-center p-2">
              {qrCodeDataUrl && (
                <div className="rounded-lg border bg-white p-2 shadow-sm">
                  <Image
                    src={qrCodeDataUrl}
                    alt="2FA QR Code"
                    width={180}
                    height={180}
                    unoptimized
                  />
                </div>
              )}
            </div>

            <div className="rounded border bg-muted/50 p-2.5 text-center">
              <span className="text-[11px] text-muted-foreground">
                Manual entry code:
              </span>
              <p className="font-mono text-xs font-semibold tracking-wider text-foreground">
                {secret}
              </p>
            </div>

            <form onSubmit={handleVerify} className="space-y-3 pt-2">
              <div className="space-y-1.5">
                <Label htmlFor="twofa-code">6-Digit Verification Code</Label>
                <Input
                  id="twofa-code"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={6}
                  placeholder="123456"
                  className="font-mono text-center text-lg tracking-widest"
                  value={verificationCode}
                  onChange={(e) => setVerificationCode(e.target.value)}
                  autoComplete="one-time-code"
                  required
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={onClose}
                >
                  Cancel
                </Button>
                <Button type="submit" size="sm" disabled={verifying}>
                  {verifying ? "Verifying..." : "Verify & Enable"}
                </Button>
              </div>
            </form>
          </div>
        )}

        {step === "backup" && (
          <div className="space-y-4 pt-4">
            <div className="flex items-center gap-2 rounded-md bg-amber-500/10 p-3 text-xs text-amber-900 dark:text-amber-200">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
              <span>
                Save these 10 emergency backup recovery codes. Each code can be
                used once if you lose access to your authenticator device.
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 rounded-md border bg-muted/40 p-3 font-mono text-xs text-foreground">
              {backupCodes.map((code, idx) => (
                <div key={idx} className="flex items-center gap-1.5 py-0.5">
                  <span className="text-muted-foreground">{idx + 1}.</span>
                  <span className="font-semibold">{code}</span>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between gap-2 pt-2">
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={copyBackupCodes}
                >
                  {copiedCodes ? (
                    <Check className="mr-1 h-3.5 w-3.5 text-emerald-500" />
                  ) : (
                    <Copy className="mr-1 h-3.5 w-3.5" />
                  )}
                  Copy
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={downloadBackupCodes}
                >
                  <Download className="mr-1 h-3.5 w-3.5" />
                  Download
                </Button>
              </div>
              <Button size="sm" onClick={handleFinish}>
                Done
              </Button>
            </div>
          </div>
        )}
      </div>
    </dialog>
  );
}

