"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { makeLoginSchema, LoginValues } from "@/lib/validations/auth";
import { Link } from "@/i18n/navigation";
import { useAuthStore } from "@/store/authStore";
import { useQueryClient } from "@tanstack/react-query";
import { LogIn, Loader2, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { ApiError, apiClient } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import GuestGuard from "@/components/auth/GuestGuard";
import { useRedirectParam } from "@/hooks/use-redirect-param";

export default function LoginPage() {
  const t = useTranslations("Login");
  const tf = useTranslations("TwoFactor");
  const redirect = useRedirectParam();
  const queryClient = useQueryClient();
  const setAuth = useAuthStore((state) => state.setAuth);
  const [error, setError] = useState<string | null>(null);
  // Second step of the admin login: the server accepted the password and gave
  // a short-lived "challenge"; the 6-digit code must come with it.
  const [challenge, setChallenge] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [verifying, setVerifying] = useState(false);

  const schema = useMemo(
    () =>
      makeLoginSchema({
        emailInvalid: t("emailInvalid"),
        passwordRequired: t("passwordRequired"),
      }),
    [t]
  );

  const form = useForm<LoginValues>({
    resolver: zodResolver(schema),
    defaultValues: { email: "", password: "" },
  });

  const onSubmit = async (values: LoginValues) => {
    setError(null);
    try {
      const data = await apiClient("/auth/login", {
        method: "POST",
        body: JSON.stringify(values),
      });

      // The admin has two-step verification: no login yet, ask for the code
      if (data.data?.twoFactorRequired && data.data.challenge) {
        setCode("");
        setChallenge(data.data.challenge);
        return;
      }

      // Start with an empty cache, then save the user.
      // GuestGuard sends each role to its own page.
      queryClient.clear();
      setAuth(data.data.user);
    } catch (err: any) {
      setError(err.message || t("error"));
    }
  };

  const onVerify = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!challenge || verifying) return;
    if (code.trim().length < 6) {
      setError(tf("codeRequired"));
      return;
    }

    setError(null);
    setVerifying(true);
    try {
      const data = await apiClient("/auth/login/2fa", {
        method: "POST",
        body: JSON.stringify({ challenge, code: code.trim() }),
      });

      queryClient.clear();
      setAuth(data.data.user);
      if (data.data.backupCodeUsed) {
        toast.info(tf("backupUsed", { count: data.data.backupCodesLeft ?? 0 }));
      }
    } catch (err: any) {
      setError(err.message || t("error"));
      // The challenge is gone (too old, too many wrong codes...): start again
      if (
        err instanceof ApiError &&
        (err.status === 429 ||
          err.rawMessage === "Your sign-in expired, please sign in again")
      ) {
        setChallenge(null);
        setCode("");
      }
    } finally {
      setVerifying(false);
    }
  };

  const backToPassword = () => {
    setChallenge(null);
    setCode("");
    setError(null);
  };

  return (
    <GuestGuard>
      <div className="flex-1 flex items-center justify-center min-h-[80vh] px-4 py-12">
        {challenge ? (
        <Card className="anim-up w-full max-w-md rounded-[28px] border-0 bg-white py-3 shadow-lift ring-1 ring-black/[0.04] sm:rounded-[32px] [&_[data-slot=input]]:h-12 [&_[data-slot=input]]:rounded-xl [&_[data-slot=input]]:border-transparent [&_[data-slot=input]]:bg-secondary [&_[data-slot=input]]:px-4 [&_[data-slot=input]]:text-base [&_[data-slot=input]:focus-visible]:border-primary [&_[data-slot=input]:focus-visible]:bg-white [&_[data-slot=input]:focus-visible]:ring-4 [&_[data-slot=input]:focus-visible]:ring-primary/15">
          <CardHeader className="space-y-1 text-center">
            <div className="flex justify-center mb-4">
              <div className="p-4 bg-peach rounded-full">
                <ShieldCheck className="h-8 w-8 text-primary" />
              </div>
            </div>
            <CardTitle className="text-2xl font-bold sm:text-3xl">
              {tf("loginTitle")}
            </CardTitle>
            <CardDescription>{tf("loginSubtitle")}</CardDescription>
          </CardHeader>

          <CardContent>
            <form onSubmit={onVerify} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="two-factor-code">{tf("codeLabel")}</Label>
                <Input
                  id="two-factor-code"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder={tf("codePlaceholder")}
                  autoComplete="one-time-code"
                  autoFocus
                  autoCapitalize="characters"
                  spellCheck={false}
                  maxLength={20}
                  dir="ltr"
                  className="text-center text-lg tracking-widest"
                />
                <p className="text-xs text-muted-foreground">
                  {tf("codeHint")}
                </p>
              </div>

              {error && (
                <div className="p-3 text-sm text-white bg-destructive rounded-2xl text-center">
                  {error}
                </div>
              )}

              <Button
                type="submit"
                className="w-full h-12 rounded-full text-base font-bold shadow-flame active:scale-[0.98] mt-2"
                disabled={verifying}
              >
                {verifying ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : (
                  tf("verifyBtn")
                )}
              </Button>
            </form>
          </CardContent>

          <CardFooter className="flex justify-center border-t border-border/60 bg-transparent pt-6">
            <button
              type="button"
              onClick={backToPassword}
              className="text-sm font-medium text-primary hover:underline"
            >
              {tf("backToLogin")}
            </button>
          </CardFooter>
        </Card>
        ) : (
        <Card className="anim-up w-full max-w-md rounded-[28px] border-0 bg-white py-3 shadow-lift ring-1 ring-black/[0.04] sm:rounded-[32px] [&_[data-slot=input]]:h-12 [&_[data-slot=input]]:rounded-xl [&_[data-slot=input]]:border-transparent [&_[data-slot=input]]:bg-secondary [&_[data-slot=input]]:px-4 [&_[data-slot=input]]:text-base [&_[data-slot=input]:focus-visible]:border-primary [&_[data-slot=input]:focus-visible]:bg-white [&_[data-slot=input]:focus-visible]:ring-4 [&_[data-slot=input]:focus-visible]:ring-primary/15">
          <CardHeader className="space-y-1 text-center">
            <div className="flex justify-center mb-4">
              <div className="p-4 bg-peach rounded-full">
                <LogIn className="h-8 w-8 text-primary" />
              </div>
            </div>
            <CardTitle className="text-2xl font-bold sm:text-3xl">{t("title")}</CardTitle>
            <CardDescription>{t("subtitle")}</CardDescription>
          </CardHeader>

          <CardContent>
            <Form {...form}>
              <form
                onSubmit={form.handleSubmit(onSubmit)}
                className="space-y-4"
              >
                <FormField
                  control={form.control}
                  name="email"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t("email")}</FormLabel>
                      <FormControl>
                        <Input
                          placeholder={t("emailPlaceholder")}
                          type="email"
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="password"
                  render={({ field }) => (
                    <FormItem>
                      <div className="flex items-center justify-between gap-2">
                        <FormLabel>{t("password")}</FormLabel>
                        <Link
                          href="/forgot-password"
                          className="text-xs font-medium text-primary hover:underline"
                        >
                          {t("forgotLink")}
                        </Link>
                      </div>
                      <FormControl>
                        <Input
                          placeholder={t("passwordPlaceholder")}
                          type="password"
                          autoComplete="current-password"
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {error && (
                  <div className="p-3 text-sm text-white bg-destructive rounded-2xl text-center">
                    {error}
                  </div>
                )}

                <Button
                  type="submit"
                  className="w-full h-12 rounded-full text-base font-bold shadow-flame active:scale-[0.98] mt-2"
                  disabled={form.formState.isSubmitting}
                >
                  {form.formState.isSubmitting ? (
                    <Loader2 className="h-5 w-5 animate-spin" />
                  ) : (
                    t("loginBtn")
                  )}
                </Button>
              </form>
            </Form>
          </CardContent>

          <CardFooter className="flex justify-center border-t border-border/60 bg-transparent pt-6">
            <div className="text-sm text-muted-foreground">
              {t("noAccount")}{" "}
              <Link
                href={
                  redirect
                    ? `/register?redirect=${encodeURIComponent(redirect)}`
                    : "/register"
                }
                className="text-primary font-bold hover:underline"
              >
                {t("registerLink")}
              </Link>
            </div>
          </CardFooter>
        </Card>
        )}
      </div>
    </GuestGuard>
  );
}
