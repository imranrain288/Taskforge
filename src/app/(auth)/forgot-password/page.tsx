"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { forgotPasswordAction } from "@/actions/auth.actions";

export default function ForgotPasswordPage() {
  const [email, setEmail] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [submitted, setSubmitted] = React.useState(false);
  const [previewResetUrl, setPreviewResetUrl] = React.useState<string | null>(
    null
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    const res = await forgotPasswordAction({ email });
    setLoading(false);

    if (!res.success) {
      toast.error(res.error || "Request failed.");
      return;
    }

    setSubmitted(true);
    if (res.data?.previewResetUrl) {
      setPreviewResetUrl(res.data.previewResetUrl);
    }
    toast.success("Password reset link generated!");
  };

  return (
    <Card className="w-full max-w-md shadow-md">
      <CardHeader className="space-y-1">
        <CardTitle className="text-2xl font-bold">Reset your password</CardTitle>
        <CardDescription>
          Enter your account email and we&apos;ll send you a password reset link
        </CardDescription>
      </CardHeader>
      <CardContent>
        {submitted ? (
          <div className="space-y-4 rounded-lg border bg-muted/40 p-4 text-sm">
            <div className="flex items-center gap-2 font-semibold text-primary">
              <CheckCircle2 className="h-5 w-5" />
              <span>Check your email</span>
            </div>
            <p className="text-muted-foreground">
              If an account exists for <strong>{email}</strong>, a 1-hour reset
              link has been sent.
            </p>
            {previewResetUrl && (
              <div className="space-y-1 rounded border bg-background p-3 text-xs">
                <p className="font-semibold text-foreground">
                  Dev Mode Reset Link Preview:
                </p>
                <Link
                  href={previewResetUrl}
                  className="break-all text-primary underline"
                >
                  {previewResetUrl}
                </Link>
              </div>
            )}
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="email">Email Address</Label>
              <Input
                id="email"
                name="email"
                type="email"
                autoComplete="username"
                spellCheck={false}
                placeholder="alex@acme.dev"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? "Sending reset link..." : "Send Reset Link"}
            </Button>
          </form>
        )}
      </CardContent>
      <CardFooter className="border-t pt-4">
        <Link
          href="/login"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to sign in
        </Link>
      </CardFooter>
    </Card>
  );
}

