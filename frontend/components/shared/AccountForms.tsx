"use client";

import { useEffect, useMemo } from "react";
import { useTranslations } from "next-intl";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { ApiError, apiClient } from "@/lib/api-client";
import { useAuthStore } from "@/store/authStore";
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

// Name + password forms of the logged-in user (customer or admin)
export default function AccountForms() {
  const t = useTranslations("Profile");
  const user = useAuthStore((state) => state.user);
  const updateUser = useAuthStore((state) => state.updateUser);

  // The messages are translated, so the schemas are built from `t`
  const profileSchema = useMemo(
    () =>
      z.object({
        name: z
          .string()
          .trim()
          .min(3, t("errNameMin"))
          .max(60, t("errNameMax")),
      }),
    [t]
  );
  const passwordSchema = useMemo(
    () =>
      z
        .object({
          currentPassword: z.string().min(1, t("errCurrentRequired")),
          newPassword: z.string().min(6, t("errPasswordMin")),
          confirmPassword: z.string(),
        })
        .refine((v) => v.newPassword === v.confirmPassword, {
          message: t("errPasswordMatch"),
          path: ["confirmPassword"],
        })
        .refine((v) => v.newPassword !== v.currentPassword, {
          message: t("errPasswordSame"),
          path: ["newPassword"],
        }),
    [t]
  );
  type ProfileValues = z.infer<typeof profileSchema>;
  type PasswordValues = z.infer<typeof passwordSchema>;

  const profileForm = useForm<ProfileValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: { name: user?.name ?? "" },
  });
  const passwordForm = useForm<PasswordValues>({
    resolver: zodResolver(passwordSchema),
    defaultValues: {
      currentPassword: "",
      newPassword: "",
      confirmPassword: "",
    },
  });

  useEffect(() => {
    if (user) profileForm.reset({ name: user.name });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const profileMutation = useMutation({
    mutationFn: (values: ProfileValues) =>
      apiClient("/auth/me", {
        method: "PUT",
        body: JSON.stringify({ name: values.name }),
      }),
    onSuccess: (res) => {
      updateUser({ name: res.data.user.name });
      toast.success(t("saved"));
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const passwordMutation = useMutation({
    mutationFn: (values: PasswordValues) =>
      apiClient("/auth/me", {
        method: "PUT",
        body: JSON.stringify({
          currentPassword: values.currentPassword,
          newPassword: values.newPassword,
        }),
      }),
    onSuccess: () => {
      passwordForm.reset();
      toast.success(t("passwordChanged"));
    },
    onError: (error: Error) => {
      if (
        error instanceof ApiError &&
        error.rawMessage === "Current password is incorrect"
      ) {
        passwordForm.setError("currentPassword", {
          message: t("wrongPassword"),
        });
      } else {
        toast.error(error.message);
      }
    },
  });

  return (
    <>
      <section
        className="anim-up rounded-2xl border border-border bg-white p-5 shadow-sm sm:p-6"
        style={{ "--delay": "100ms" } as React.CSSProperties}
      >
        <h2 className="mb-4 text-lg font-bold">{t("infoTitle")}</h2>
        <Form {...profileForm}>
          <form
            onSubmit={profileForm.handleSubmit((v) =>
              profileMutation.mutate(v)
            )}
            className="space-y-5"
          >
            <FormField
              control={profileForm.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t("name")}</FormLabel>
                  <FormControl>
                    <Input maxLength={60} autoComplete="name" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <div className="space-y-2">
              <Label>{t("email")}</Label>
              <Input value={user?.email ?? ""} readOnly disabled dir="ltr" />
              <p className="text-xs text-muted-foreground">{t("emailHint")}</p>
            </div>

            <Button
              type="submit"
              disabled={profileMutation.isPending}
              className="rounded-full px-6"
            >
              {profileMutation.isPending && (
                <Loader2 className="h-4 w-4 animate-spin" />
              )}
              {t("save")}
            </Button>
          </form>
        </Form>
      </section>

      <section
        className="anim-up rounded-2xl border border-border bg-white p-5 shadow-sm sm:p-6"
        style={{ "--delay": "200ms" } as React.CSSProperties}
      >
        <h2 className="mb-4 text-lg font-bold">{t("securityTitle")}</h2>
        <Form {...passwordForm}>
          <form
            onSubmit={passwordForm.handleSubmit((v) =>
              passwordMutation.mutate(v)
            )}
            className="space-y-4"
          >
            <FormField
              control={passwordForm.control}
              name="currentPassword"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t("currentPassword")}</FormLabel>
                  <FormControl>
                    <Input
                      type="password"
                      autoComplete="current-password"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={passwordForm.control}
              name="newPassword"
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
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={passwordForm.control}
              name="confirmPassword"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t("confirmPassword")}</FormLabel>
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

            <Button
              type="submit"
              variant="outline"
              disabled={passwordMutation.isPending}
              className="rounded-full px-6"
            >
              {passwordMutation.isPending && (
                <Loader2 className="h-4 w-4 animate-spin" />
              )}
              {t("changePassword")}
            </Button>
          </form>
        </Form>
      </section>
    </>
  );
}
