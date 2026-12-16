"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { KeyRound, Loader2, MailCheck } from "lucide-react";
import { makeForgotSchema, ForgotValues } from "@/lib/validations/auth";
import { Link } from "@/i18n/navigation";
import { apiClient } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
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

export default function ForgotPasswordPage() {
  const t = useTranslations("Auth");
  const tLogin = useTranslations("Login");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const schema = useMemo(
    () => makeForgotSchema({ emailInvalid: tLogin("emailInvalid") }),
    [tLogin]
  );

  const form = useForm<ForgotValues>({
    resolver: zodResolver(schema),
    defaultValues: { email: "" },
  });

  const onSubmit = async (values: ForgotValues) => {
    setError(null);
    try {
      await apiClient("/auth/forgot-password", {
        method: "POST",
        body: JSON.stringify(values),
      });
      // The same screen whether the email has an account or not
      setSentTo(values.email);
    } catch (err: any) {
      setError(err.message || t("genericError"));
    }
  };

  return (
    <div className="flex-1 flex items-center justify-center min-h-[80vh] px-4 py-12">
      <Card className="anim-up w-full max-w-md rounded-[28px] border-0 bg-white py-3 shadow-lift ring-1 ring-black/[0.04] sm:rounded-[32px] [&_[data-slot=input]]:h-12 [&_[data-slot=input]]:rounded-xl [&_[data-slot=input]]:border-transparent [&_[data-slot=input]]:bg-secondary [&_[data-slot=input]]:px-4 [&_[data-slot=input]]:text-base [&_[data-slot=input]:focus-visible]:border-primary [&_[data-slot=input]:focus-visible]:bg-white [&_[data-slot=input]:focus-visible]:ring-4 [&_[data-slot=input]:focus-visible]:ring-primary/15">
        <CardHeader className="space-y-1 text-center">
          <div className="flex justify-center mb-4">
            <div className="p-4 bg-peach rounded-full">
              {sentTo ? (
                <MailCheck className="h-8 w-8 text-primary" />
              ) : (
                <KeyRound className="h-8 w-8 text-primary" />
              )}
            </div>
          </div>
          <CardTitle className="text-2xl font-bold sm:text-3xl">
            {sentTo ? t("forgotSentTitle") : t("forgotTitle")}
          </CardTitle>
          <CardDescription>
            {sentTo ? t("forgotSentText", { email: sentTo }) : t("forgotSubtitle")}
          </CardDescription>
        </CardHeader>

        {!sentTo && (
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
                      <FormLabel>{tLogin("email")}</FormLabel>
                      <FormControl>
                        <Input
                          placeholder={tLogin("emailPlaceholder")}
                          type="email"
                          autoComplete="email"
                          dir="ltr"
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
                    t("forgotSend")
                  )}
                </Button>
              </form>
            </Form>
          </CardContent>
        )}

        <CardFooter className="flex justify-center border-t border-border/60 bg-transparent pt-6">
          <Link
            href="/login"
            className="text-sm text-primary font-bold hover:underline"
          >
            {t("backToLogin")}
          </Link>
        </CardFooter>
      </Card>
    </div>
  );
}
