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
      <Card className="anim-up w-full max-w-md shadow-lg border-border">
        <CardHeader className="space-y-1 text-center">
          <div className="flex justify-center mb-4">
            <div className="p-3 bg-primary/10 rounded-full">
              {sentTo ? (
                <MailCheck className="h-8 w-8 text-primary" />
              ) : (
                <KeyRound className="h-8 w-8 text-primary" />
              )}
            </div>
          </div>
          <CardTitle className="text-2xl font-bold">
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
                  <div className="p-3 text-sm text-white bg-destructive rounded-md text-center">
                    {error}
                  </div>
                )}

                <Button
                  type="submit"
                  className="w-full h-12 text-lg font-bold"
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

        <CardFooter className="flex justify-center border-t border-border pt-6">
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
