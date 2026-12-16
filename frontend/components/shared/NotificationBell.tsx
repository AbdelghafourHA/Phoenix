"use client";

import { useEffect, useRef, useState } from "react";
import { Bell, CheckCheck, Loader2 } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@/i18n/navigation";
import { apiClient } from "@/lib/api-client";
import { useAuthStore } from "@/store/authStore";
import {
  BELL_TEXT,
  notificationText,
  timeAgo,
  type AppNotification,
  type NotificationLang,
} from "@/lib/notification-text";

interface NotificationBellProps {
  // The language of the texts: the store follows the page, dashboards use "ar"
  lang: string;
}

const POLL_MS = 45_000;
const QUERY_KEY = ["notifications"];

// The bell: unread counter + the latest notifications.
// It asks the server again every 45 seconds, and only while the tab is visible.
export default function NotificationBell({
  lang: requestedLang,
}: NotificationBellProps) {
  const lang: NotificationLang =
    requestedLang === "fr" || requestedLang === "en" ? requestedLang : "ar";
  const router = useRouter();
  const queryClient = useQueryClient();
  const loggedIn = useAuthStore((state) => !!state.user);
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const text = BELL_TEXT[lang];

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: QUERY_KEY,
    queryFn: () => apiClient("/notifications?limit=20"),
    enabled: loggedIn,
    refetchInterval: POLL_MS,
    refetchIntervalInBackground: false,
    staleTime: 30_000,
  });

  const notifications: AppNotification[] = data?.data?.notifications ?? [];
  const unread: number = data?.data?.unreadCount ?? 0;

  const refresh = () => queryClient.invalidateQueries({ queryKey: QUERY_KEY });

  const markRead = useMutation({
    mutationFn: (id: string) =>
      apiClient(`/notifications/${id}/read`, { method: "PATCH" }),
    onSettled: refresh,
  });

  const markAllRead = useMutation({
    mutationFn: () => apiClient("/notifications/read-all", { method: "PATCH" }),
    onSettled: refresh,
  });

  // Close on outside click and on Escape
  useEffect(() => {
    if (!open) return;

    const onPointerDown = (event: PointerEvent) => {
      if (!wrapperRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };

    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const openNotification = (notification: AppNotification) => {
    if (!notification.readAt) markRead.mutate(notification._id);
    setOpen(false);
    if (notification.link) router.push(notification.link);
  };

  if (!loggedIn) return null;

  return (
    <div ref={wrapperRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        aria-label={text.unread(unread)}
        aria-expanded={open}
        aria-haspopup="true"
        className="relative flex h-10 w-10 cursor-pointer items-center justify-center rounded-full text-foreground transition-colors hover:bg-secondary hover:text-primary active:scale-95 md:h-11 md:w-11"
      >
        <Bell className="h-5 w-5 md:h-[22px] md:w-[22px]" strokeWidth={1.75} />
        {unread > 0 && (
          <span
            aria-hidden="true"
            className="absolute end-0 top-0 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[10px] font-bold tabular-nums text-white ring-2 ring-white md:h-[18px] md:min-w-[18px]"
          >
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>

      {open && (
        <div
          className="fixed inset-x-3 top-[4.5rem] z-50 overflow-hidden rounded-2xl border border-border bg-white shadow-lift sm:absolute sm:inset-x-auto sm:end-0 sm:top-full sm:mt-2 sm:w-96"
          role="region"
          aria-label={text.title}
        >
          <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
            <h2 className="text-sm font-semibold">{text.title}</h2>
            {unread > 0 && (
              <button
                type="button"
                onClick={() => markAllRead.mutate()}
                disabled={markAllRead.isPending}
                className="flex cursor-pointer items-center gap-1 text-xs font-medium text-primary hover:underline disabled:opacity-50"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                {text.markAll}
              </button>
            )}
          </div>

          <div className="max-h-96 overflow-y-auto">
            {isLoading ? (
              <div className="flex justify-center py-10">
                <Loader2 className="h-5 w-5 animate-spin text-primary" />
              </div>
            ) : isError && notifications.length === 0 ? (
              <div className="px-4 py-8 text-center text-sm text-muted-foreground">
                <p>{text.loadError}</p>
                <button
                  type="button"
                  onClick={() => refetch()}
                  className="mt-2 cursor-pointer text-primary hover:underline"
                >
                  {text.retry}
                </button>
              </div>
            ) : notifications.length === 0 ? (
              <p className="px-4 py-10 text-center text-sm text-muted-foreground">
                {text.empty}
              </p>
            ) : (
              <ul className="divide-y">
                {notifications.map((notification) => {
                  const { title, body } = notificationText(notification, lang);
                  const isUnread = !notification.readAt;

                  return (
                    <li key={notification._id}>
                      <button
                        type="button"
                        onClick={() => openNotification(notification)}
                        className={`flex w-full cursor-pointer items-start gap-3 px-4 py-3 text-start transition-colors hover:bg-secondary/60 ${
                          isUnread ? "bg-secondary/40" : ""
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                            isUnread ? "bg-accent" : "bg-transparent"
                          }`}
                        />
                        <span className="min-w-0 flex-1">
                          <span
                            className={`block text-sm ${
                              isUnread ? "font-semibold" : "font-medium"
                            }`}
                          >
                            {title}
                          </span>
                          {body && (
                            <span className="mt-0.5 block break-words text-xs text-muted-foreground">
                              {body}
                            </span>
                          )}
                          <span className="mt-1 block text-[11px] text-muted-foreground">
                            {timeAgo(notification.createdAt, lang)}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
