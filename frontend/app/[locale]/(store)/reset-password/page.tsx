"use client";

import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { CheckCircle2, KeyRound, Loader2, XCircle } from "lucide-react";
import { makeResetSchema, ResetValues } from "@/lib/validations/auth";
import { Link } from "@/i18n/navigation";
import { apiClient } from "@/lib/api-client";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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

type Stage = "reading" | "form" | "done" | "invalid";

export default function ResetPasswordPage() {
  const t = useTranslations("Auth");
  const tRegister = useTranslations("Register");
  const [stage, setStage] = useState<Stage>("reading");
  const [token, setToken] = useState("");
  const [error, setError] = useState<string | null>(null);

  // Read the secret from the link, then remove it from the address bar so it
  // does not stay in the browser history or travel in a "Referer" header
  useEffect(() => {
    const found = new URLSearchParams(window.location.search).get("token");
    if (found) {
      window.history.replaceState(null, "", window.location.pathname);
      setToken(found);
      setStage("form");
    } else {
      setStage("invalid");
    }
  }, []);

  const schema = useMemo(
    () =>
      makeResetSchema({
        passwordMin: tRegister("passwordMin"),
        passwordMax: tRegister("passwordMax"),
        mismatch: tRegister("passwordsMismatch"),
      }),
    [tRegister]
  );

  const form = useForm<ResetValues>({
    resolver: zodResolver(schema),
    defaultValues: { password: "", confirmPassword: "" },
  });

  const onSubmit = async (values: ResetValues) => {
    setError(null);
    try {
      await apiClient("/auth/reset-password", {
        method: "POST",
        body: JSON.stringify({ token, password: values.password }),
      });
      setStage("done");
    } catch (err: any) {
      // A used or expired link cannot be fixed by typing again
      if (err?.rawMessage === "Invalid or expired link") {
        setStage("invalid");
      } else {
        // e.g. "too common": the link is still valid, he can try another password
        setError(err.message || t("genericError"));
      }
    }
  };

  if (stage === "reading") {
    return (
      <div className="flex min-h-[80vh] flex-1 items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (stage === "invalid" || stage === "done") {
    const ok = stage === "done";
    return (
      <div className="flex-1 flex items-center justify-center min-h-[80vh] px-4 py-12">
        <Card className="anim-up w-full max-w-md rounded-[28px] border-0 bg-white py-3 shadow-lift ring-1 ring-black/[0.04] sm:rounded-[32px] [&_[data-slot=input]]:h-12 [&_[data-slot=input]]:rounded-xl [&_[data-slot=input]]:border-transparent [&_[data-slot=input]]:bg-secondary [&_[data-slot=input]]:px-4 [&_[data-slot=input]]:text-base [&_[data-slot=input]:focus-visible]:border-primary [&_[data-slot=input]:focus-visible]:bg-white [&_[data-slot=input]:focus-visible]:ring-4 [&_[data-slot=input]:focus-visible]:ring-primary/15">
          <CardHeader className="space-y-1 text-center">
            <div className="flex justify-center mb-4">
              <div
                className={`p-3 rounded-full ${
                  ok ? "bg-primary/10" : "bg-destructive/10"
                }`}
              >
                {ok ? (
                  <CheckCircle2 className="h-8 w-8 text-primary" />
                ) : (
                  <XCircle className="h-8 w-8 text-destructive" />
                )}
              </div>
            </div>
            <CardTitle className="text-2xl font-bold sm:text-3xl">
              {ok ? t("resetDoneTitle") : t("resetInvalidTitle")}
            </CardTitle>
            <CardDescription>
              {ok ? t("resetDoneText") : t("resetInvalidText")}
            </CardDescription>
          </CardHeader>
          <CardFooter className="flex justify-center pb-6">
            <Link
              href={ok ? "/login" : "/forgot-password"}
              className={buttonVariants({ className: "h-12 px-8 font-bold" })}
            >
              {ok ? t("backToLogin") : t("requestNewLink")}
            </Link>
          </CardFooter>
        </Card>
      </div>
    );
  }

  return (
    <div className="flex-1 flex items-center justify-center min-h-[80vh] px-4 py-12">
      <Card className="anim-up w-full max-w-md rounded-[28px] border-0 bg-white py-3 shadow-lift ring-1 ring-black/[0.04] sm:rounded-[32px] [&_[data-slot=input]]:h-12 [&_[data-slot=input]]:rounded-xl [&_[data-slot=input]]:border-transparent [&_[data-slot=input]]:bg-secondary [&_[data-slot=input]]:px-4 [&_[data-slot=input]]:text-base [&_[data-slot=input]:focus-visible]:border-primary [&_[data-slot=input]:focus-visible]:bg-white [&_[data-slot=input]:focus-visible]:ring-4 [&_[data-slot=input]:focus-visible]:ring-primary/15">
        <CardHeader className="space-y-1 text-center">
          <div className="flex justify-center mb-4">
            <div className="p-4 bg-peach rounded-full">
              <KeyRound className="h-8 w-8 text-primary" />
            </div>
          </div>
          <CardTitle className="text-2xl font-bold sm:text-3xl">
            {t("resetTitle")}
          </CardTitle>
          <CardDescription>{t("resetSubtitle")}</CardDescription>
        </CardHeader>

        <CardContent>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
              <FormField
                control={form.control}
                name="password"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t("newPassword")}</FormLabel>
                    <FormControl>
                      <Input
                        type="password"
                        autoComplete="new-password"
                        {...field}
                      />
                    </FormControl>
                    <p className="text-xs text-muted-foreground">
                      {tRegister("passwordHint")}
                    </p>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="confirmPassword"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{tRegister("confirmPassword")}</FormLabel>
                    <FormControl>
                      <Input
                        type="password"
                        autoComplete="new-password"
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
                className="w-full h-12 rounded-full text-base font-bold shadow-flame active:scale-[0.98]"
                disabled={form.formState.isSubmitting}
              >
                {form.formState.isSubmitting ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : (
                  t("resetSubmit")
                )}
              </Button>
            </form>
          </Form>
        </CardContent>
      </Card>
    </div>
  );
}
