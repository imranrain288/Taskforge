"use client";

import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  Key,
  Plus,
  Copy,
  Check,
  Trash2,
  ExternalLink,
  BookOpen,
  AlertTriangle,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  getApiTokensAction,
  createApiTokenAction,
  revokeApiTokenAction,
} from "@/actions/api-token.actions";

interface ApiTokensTabProps {
  organizationId: string;
  orgSlug: string;
  canManage: boolean;
}

export function ApiTokensTab({
  organizationId,
  orgSlug,
  canManage,
}: ApiTokensTabProps) {
  const [tokens, setTokens] = React.useState<any[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [createModalOpen, setCreateModalOpen] = React.useState(false);

  // Form states
  const [tokenName, setTokenName] = React.useState("");
  const [scopes, setScopes] = React.useState<string[]>([
    "read:issues",
    "write:issues",
    "read:projects",
  ]);
  const [expiresInDays, setExpiresInDays] = React.useState(90);
  const [submitting, setSubmitting] = React.useState(false);

  // Newly created token banner
  const [createdToken, setCreatedToken] = React.useState<string | null>(null);
  const [copiedToken, setCopiedToken] = React.useState(false);

  const dialogRef = React.useRef<HTMLDialogElement>(null);

  const fetchTokens = React.useCallback(async () => {
    if (!canManage) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const res = await getApiTokensAction(orgSlug);
    if (res.success && res.data) {
      setTokens(res.data.tokens);
    }
    setLoading(false);
  }, [orgSlug, canManage]);

  React.useEffect(() => {
    fetchTokens();
  }, [fetchTokens]);

  React.useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (createModalOpen) {
      if (!dialog.open) dialog.showModal();
    } else {
      if (dialog.open) dialog.close();
    }
  }, [createModalOpen]);

  const handleCreateToken = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tokenName.trim()) return;

    setSubmitting(true);
    const res = await createApiTokenAction({
      organizationId,
      name: tokenName,
      scopes,
      expiresInDays,
    });
    setSubmitting(false);

    if (!res.success || !res.data) {
      toast.error(res.error || "Failed to generate token.");
      return;
    }

    setCreatedToken(res.data.plaintextToken);
    setCreateModalOpen(false);
    setTokenName("");
    fetchTokens();
    toast.success("API token created! Make sure to copy it now.");
  };

  const handleRevoke = async (tokenId: string) => {
    if (!confirm("Are you sure you want to revoke this API token? Any active integrations using it will immediately stop working.")) return;

    const res = await revokeApiTokenAction(tokenId);
    if (!res.success) {
      toast.error(res.error || "Failed to revoke token.");
      return;
    }
    toast.success("API token revoked.");
    setTokens((prev) =>
      prev.map((t) => (t.id === tokenId ? { ...t, revokedAt: new Date() } : t))
    );
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedToken(true);
    toast.success("Copied API token to clipboard!");
    setTimeout(() => setCopiedToken(false), 2000);
  };

  if (!canManage) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Admin Access Required</CardTitle>
          <CardDescription>
            Only Workspace Owners and Admins can view or manage API tokens.
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* SWAGGER / OPENAPI LINK CARD */}
      <Card className="border-primary/20 bg-primary/5">
        <CardContent className="flex items-center justify-between p-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <BookOpen className="h-5 w-5" />
            </div>
            <div>
              <p className="font-semibold text-sm">Interactive Swagger UI Documentation</p>
              <p className="text-xs text-muted-foreground">
                Explore and test all TaskForge REST API v1 endpoints directly in your browser.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" asChild>
              <Link href="/api/v1/openapi.json" target="_blank">
                Raw OpenAPI JSON
              </Link>
            </Button>
            <Button size="sm" asChild>
              <Link href="/api/v1/docs" target="_blank">
                <ExternalLink className="mr-1.5 h-3.5 w-3.5" />
                Open API Docs
              </Link>
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* NEWLY CREATED TOKEN BANNER */}
      {createdToken && (
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 text-amber-900 dark:text-amber-200">
          <div className="flex items-start justify-between">
            <div className="space-y-2">
              <div className="flex items-center gap-2 font-medium">
                <AlertTriangle className="h-4 w-4 text-amber-600" />
                <span>Save Your API Token</span>
              </div>
              <p className="text-xs">
                This secret token will <strong>never be shown again</strong>. Store it securely in your environment variables or password manager.
              </p>
              <div className="flex items-center gap-2 pt-1">
                <code className="rounded bg-background/80 px-2.5 py-1 font-mono text-xs text-foreground shadow-sm">
                  {createdToken}
                </code>
                <Button
                  size="sm"
                  variant="secondary"
                  className="h-7 text-xs"
                  onClick={() => copyToClipboard(createdToken)}
                >
                  {copiedToken ? (
                    <Check className="mr-1 h-3.5 w-3.5 text-emerald-500" />
                  ) : (
                    <Copy className="mr-1 h-3.5 w-3.5" />
                  )}
                  Copy Token
                </Button>
              </div>
            </div>
            <Button
              variant="ghost"
              size="icon"
              className="h-6 w-6"
              onClick={() => setCreatedToken(null)}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      {/* TOKENS LIST */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold">Active API Tokens</h2>
            <p className="text-sm text-muted-foreground">
              Programmatic Bearer tokens for authenticating scripts, CLIs, and integrations.
            </p>
          </div>
          {canManage && (
            <Button size="sm" onClick={() => setCreateModalOpen(true)}>
              <Plus className="mr-1.5 h-4 w-4" />
              Generate Token
            </Button>
          )}
        </div>

        {loading ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            Loading API tokens...
          </p>
        ) : tokens.length === 0 ? (
          <Card className="border-dashed py-8 text-center">
            <CardContent className="space-y-2">
              <Key className="mx-auto h-8 w-8 text-muted-foreground" />
              <p className="text-sm font-medium">No API tokens generated</p>
              <p className="text-xs text-muted-foreground">
                Create a scoped API token to interact with TaskForge through curl, Python, or GitHub Actions.
              </p>
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-3">
            {tokens.map((token) => {
              const isRevoked = !!token.revokedAt;
              const isExpired = token.expiresAt && new Date(token.expiresAt) < new Date();
              return (
                <Card key={token.id} className="p-4">
                  <div className="flex items-start justify-between">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <Key className="h-4 w-4 text-primary" />
                        <span className="font-medium text-sm">{token.name}</span>
                        {isRevoked ? (
                          <Badge variant="destructive">Revoked</Badge>
                        ) : isExpired ? (
                          <Badge variant="destructive">Expired</Badge>
                        ) : (
                          <Badge variant="default" className="bg-emerald-600">
                            Active
                          </Badge>
                        )}
                        <code className="rounded bg-muted px-2 py-0.5 font-mono text-xs text-muted-foreground">
                          {token.tokenPrefix}...
                        </code>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <span className="text-xs text-muted-foreground">Scopes:</span>
                        {token.scopes.map((s: string) => (
                          <Badge key={s} variant="secondary" className="text-[10px]">
                            {s}
                          </Badge>
                        ))}
                      </div>
                      <div className="flex items-center gap-4 text-xs text-muted-foreground pt-1">
                        <span>Created: {new Date(token.createdAt).toLocaleDateString()}</span>
                        <span>
                          Expires:{" "}
                          {token.expiresAt
                            ? new Date(token.expiresAt).toLocaleDateString()
                            : "Never"}
                        </span>
                        <span>
                          Last Used:{" "}
                          {token.lastUsedAt
                            ? new Date(token.lastUsedAt).toLocaleDateString()
                            : "Never"}
                        </span>
                      </div>
                    </div>
                    {canManage && !isRevoked && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="text-destructive hover:bg-destructive/10"
                        onClick={() => handleRevoke(token.id)}
                      >
                        Revoke
                      </Button>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </div>

      {/* CREATE API TOKEN DIALOG */}
      <dialog
        ref={dialogRef}
        closedby="any"
        aria-labelledby="create-token-title"
        className="w-full max-w-lg rounded-lg border bg-background p-0 shadow-xl backdrop:bg-black/50"
      >
        <div className="p-6">
          <div className="flex items-center justify-between border-b pb-3">
            <h3 id="create-token-title" className="text-lg font-semibold">
              Generate New API Token
            </h3>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setCreateModalOpen(false)}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>

          <form onSubmit={handleCreateToken} className="space-y-4 pt-4">
            <div className="space-y-1.5">
              <Label htmlFor="token-name">Token Name / Description</Label>
              <Input
                id="token-name"
                placeholder="e.g. GitHub Actions CI, Zapier Sync"
                value={tokenName}
                onChange={(e) => setTokenName(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="token-expires">Expiration</Label>
              <select
                id="token-expires"
                value={expiresInDays}
                onChange={(e) => setExpiresInDays(parseInt(e.target.value, 10))}
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm"
              >
                <option value="30">30 days</option>
                <option value="60">60 days</option>
                <option value="90">90 days (Recommended)</option>
                <option value="365">1 year</option>
                <option value="0">Never expires</option>
              </select>
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-semibold">Permissions & Scopes</Label>
              <div className="grid grid-cols-2 gap-2 text-xs">
                {[
                  { id: "read:issues", label: "Read Issues & Comments" },
                  { id: "write:issues", label: "Create & Update Issues" },
                  { id: "read:projects", label: "Read Projects & Members" },
                  { id: "write:projects", label: "Manage Projects" },
                  { id: "admin", label: "Full Administrator Access" },
                ].map((sc) => (
                  <label key={sc.id} className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={scopes.includes(sc.id)}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setScopes((prev) => [...prev, sc.id]);
                        } else {
                          setScopes((prev) => prev.filter((x) => x !== sc.id));
                        }
                      }}
                      className="rounded border-input text-primary"
                    />
                    <span>{sc.label}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setCreateModalOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={submitting}>
                {submitting ? "Generating..." : "Generate Token"}
              </Button>
            </div>
          </form>
        </div>
      </dialog>
    </div>
  );
}

