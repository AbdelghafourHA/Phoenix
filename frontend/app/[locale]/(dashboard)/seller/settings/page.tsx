"use client";

import { useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ExternalLink, Loader2, Store, Upload, X } from "lucide-react";
import { Link, useRouter } from "@/i18n/navigation";
import { ApiError, apiClient } from "@/lib/api-client";
import { signOut } from "@/lib/auth";
import {
  IMAGE_ACCEPT,
  deleteUploadedImage,
  uploadImage,
  validateImageFile,
} from "@/lib/upload";
import { sellerPath } from "@/lib/seller-url";
import { useAuthStore } from "@/store/authStore";
import { Button, buttonVariants } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";

// The messages come from the translations, so the schemas are built per language
type Translate = (
  key:
    | "nameMin"
    | "nameMax"
    | "currentRequired"
    | "newMin"
    | "newMax"
    | "mismatch"
    | "mustDiffer"
) => string;

const makeProfileSchema = (t: Translate) =>
  z.object({
    name: z.string().trim().min(3, t("nameMin")).max(60, t("nameMax")),
  });
type ProfileValues = z.infer<ReturnType<typeof makeProfileSchema>>;

const makePasswordSchema = (t: Translate) =>
  z
    .object({
      currentPassword: z.string().min(1, t("currentRequired")),
      newPassword: z.string().min(8, t("newMin")).max(64, t("newMax")),
      confirmPassword: z.string(),
    })
    .refine((v) => v.newPassword === v.confirmPassword, {
      message: t("mismatch"),
      path: ["confirmPassword"],
    })
    .refine((v) => v.newPassword !== v.currentPassword, {
      message: t("mustDiffer"),
      path: ["newPassword"],
    });
type PasswordValues = z.infer<ReturnType<typeof makePasswordSchema>>;

export default function SellerSettingsPage() {
  const t = useTranslations("Dashboard.sellerSettings");
  const tc = useTranslations("Dashboard.common");
  const user = useAuthStore((state) => state.user);
  const updateUser = useAuthStore((state) => state.updateUser);
  const router = useRouter();
  const queryClient = useQueryClient();

  // The logo picked in this visit ("" = removed). null = untouched, so the form
  // shows the saved logo. "pending" = uploaded in this visit but not saved yet.
  const [logoDraft, setLogoDraft] = useState<string | null>(null);
  const logoUrl = logoDraft ?? user?.image ?? "";
  const [isUploading, setIsUploading] = useState(false);
  const pendingLogoRef = useRef<string | null>(null);

  const profileSchema = useMemo(() => makeProfileSchema(t), [t]);
  const passwordSchema = useMemo(() => makePasswordSchema(t), [t]);

  const profileForm = useForm<ProfileValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: { name: "" },
  });
  const passwordForm = useForm<PasswordValues>({
    resolver: zodResolver(passwordSchema),
    defaultValues: {
      currentPassword: "",
      newPassword: "",
      confirmPassword: "",
    },
  });

  // Fill the form once the logged-in user is known
  useEffect(() => {
    if (!user) return;
    profileForm.reset({ name: user.name });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  // Leaving the page without saving: do not leave the new logo in Cloudinary
  useEffect(() => {
    return () => {
      if (pendingLogoRef.current)
        void deleteUploadedImage(pendingLogoRef.current);
    };
  }, []);

  // Is there a public store page to link to? (a store with no product has none)
  const { data: storeData } = useQuery({
    queryKey: ["my-store", user?.id],
    queryFn: () => apiClient(`/sellers/${user!.id}`),
    enabled: !!user && user.role === "seller",
    retry: false,
  });
  const store = storeData?.data?.seller as
    | { _id: string; name: string }
    | undefined;

  const handleLogoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // lets him pick the same file again
    if (!file) return;

    const problem = validateImageFile(file, tc);
    if (problem) {
      toast.error(problem);
      return;
    }

    setIsUploading(true);
    try {
      const url = await uploadImage(file);
      // An earlier upload that was never saved is useless now
      if (pendingLogoRef.current)
        void deleteUploadedImage(pendingLogoRef.current);
      pendingLogoRef.current = url;
      setLogoDraft(url);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : tc("uploadFailed"));
    } finally {
      setIsUploading(false);
    }
  };

  const handleRemoveLogo = () => {
    if (pendingLogoRef.current) {
      void deleteUploadedImage(pendingLogoRef.current);
      pendingLogoRef.current = null;
    }
    setLogoDraft("");
  };

  const profileMutation = useMutation({
    mutationFn: (values: ProfileValues) => {
      // Only send the logo when it changed
      const logoChanged = logoUrl !== (user?.image ?? "");
      return apiClient("/auth/me", {
        method: "PUT",
        body: JSON.stringify({
          name: values.name,
          ...(logoChanged ? { image: logoUrl } : {}),
        }),
      });
    },
    onSuccess: (res) => {
      const saved = res.data.user;
      updateUser({ name: saved.name, image: saved.image ?? "" });
      pendingLogoRef.current = null; // it is saved now: do not delete it on leave
      setLogoDraft(null); // the saved logo is now the user's image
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
          message: t("currentWrong"),
        });
      } else {
        toast.error(error.message);
      }
    },
  });

  // Logs him out of every device (a lost phone, a shared computer...)
  const logoutAllMutation = useMutation({
    mutationFn: () => apiClient("/auth/logout-all", { method: "POST" }),
    onSuccess: async () => {
      toast.success(t("loggedOutAll"));
      await signOut(queryClient);
      router.push("/login");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  // The seller area can also be opened by the admin: settings are for sellers only
  if (user && user.role !== "seller") {
    return (
      <div className="mx-auto max-w-2xl rounded-2xl border border-dashed border-border bg-white p-8 text-center text-muted-foreground">
        {t("sellersOnly")}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">{tc("settings")}</h1>
        <p className="text-sm text-muted-foreground">
          {t("subtitle")}
        </p>
      </div>

      {/* Store page link */}
      <div className="flex flex-col items-start justify-between gap-3 rounded-2xl border border-border bg-white p-5 shadow-sm sm:flex-row sm:items-center">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 text-primary">
            <Store className="h-5 w-5" />
          </div>
          <p className="text-sm text-muted-foreground">
            {store
              ? t("visibleHint")
              : t("hiddenHint")}
          </p>
        </div>
        {store && (
          <Link
            href={sellerPath(store)}
            className={buttonVariants({
              variant: "outline",
              className: "rounded-full",
            })}
          >
            <ExternalLink className="h-4 w-4" />
            {t("viewStore")}
          </Link>
        )}
      </div>

      {/* Store information */}
      <section className="rounded-2xl border border-border bg-white p-5 shadow-sm sm:p-6">
        <h2 className="mb-4 text-lg font-bold">{t("storeInfo")}</h2>

        <Form {...profileForm}>
          <form
            onSubmit={profileForm.handleSubmit((values) =>
              profileMutation.mutate(values)
            )}
            className="space-y-5"
          >
            {/* Logo */}
            <div className="space-y-2">
              <Label>{t("logo")}</Label>
              <div className="flex items-center gap-4">
                {logoUrl ? (
                  <div className="relative h-20 w-20 overflow-hidden rounded-full border-2 border-secondary">
                    <Image
                      src={logoUrl}
                      alt={t("logo")}
                      fill
                      sizes="80px"
                      className="object-cover"
                    />
                  </div>
                ) : (
                  <div className="flex h-20 w-20 items-center justify-center rounded-full bg-primary/10 text-2xl font-bold text-primary">
                    {user?.name?.charAt(0).toUpperCase() || "S"}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-full border border-border bg-white px-4 text-sm font-medium transition-colors hover:bg-secondary/50 has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60">
                    {isUploading ? (
                      <Loader2 className="h-4 w-4 animate-spin text-primary" />
                    ) : (
                      <Upload className="h-4 w-4" />
                    )}
                    {logoUrl ? t("changeImage") : t("uploadImage")}
                    <input
                      type="file"
                      accept={IMAGE_ACCEPT}
                      className="hidden"
                      onChange={handleLogoChange}
                      disabled={isUploading}
                    />
                  </label>
                  {logoUrl && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={handleRemoveLogo}
                      className="rounded-full text-destructive hover:text-destructive"
                    >
                      <X className="h-4 w-4" />
                      {t("remove")}
                    </Button>
                  )}
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                {t("logoHint")}
              </p>
            </div>

            <FormField
              control={profileForm.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t("storeNameLabel")}</FormLabel>
                  <FormControl>
                    <Input
                      maxLength={60}
                      autoComplete="organization"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <div className="space-y-2">
              <Label>{tc("email")}</Label>
              <Input value={user?.email ?? ""} readOnly disabled dir="ltr" />
              <p className="text-xs text-muted-foreground">
                {t("emailHint")}
              </p>
            </div>

            <Button
              type="submit"
              disabled={profileMutation.isPending || isUploading}
              className="rounded-full px-6"
            >
              {profileMutation.isPending && (
                <Loader2 className="h-4 w-4 animate-spin" />
              )}
              {tc("saveChanges")}
            </Button>
          </form>
        </Form>
      </section>

      {/* Password */}
      <section className="rounded-2xl border border-border bg-white p-5 shadow-sm sm:p-6">
        <h2 className="mb-4 text-lg font-bold">{t("changePassword")}</h2>

        <Form {...passwordForm}>
          <form
            onSubmit={passwordForm.handleSubmit((values) =>
              passwordMutation.mutate(values)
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

        <div className="mt-6 border-t border-border pt-5">
          <p className="text-sm font-semibold">{t("logoutAllTitle")}</p>
          <p className="mb-3 mt-1 text-xs text-muted-foreground">
            {t("logoutAllHint")}
          </p>
          <Button
            type="button"
            variant="outline"
            disabled={logoutAllMutation.isPending}
            onClick={() => logoutAllMutation.mutate()}
            className="rounded-full px-6"
          >
            {logoutAllMutation.isPending && (
              <Loader2 className="h-4 w-4 animate-spin" />
            )}
            {t("logoutAllButton")}
          </Button>
        </div>
      </section>
    </div>
  );
}
