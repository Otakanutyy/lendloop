"use client";

import { useMutation, useQuery } from "convex/react";
import { useEffect, useId, useRef, useState } from "react";
import { api } from "@/convex/_generated/api";
import { timeAgo } from "@/lib/dates";

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const container = useRef<HTMLDivElement>(null);
  const unread = useQuery(api.notifications.unreadCount) ?? 0;
  const notifications = useQuery(api.notifications.list, open ? {} : "skip");
  const markAllRead = useMutation(api.notifications.markAllRead);

  useEffect(() => {
    if (!open) return;
    function onPointer(event: PointerEvent) {
      if (!container.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="relative" ref={container}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
        onClick={() => setOpen((value) => !value)}
        className="relative grid size-9 place-items-center rounded-full hover:bg-ink/5"
      >
        <svg aria-hidden viewBox="0 0 24 24" className="size-5 fill-none stroke-current stroke-2">
          <path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8" strokeLinejoin="round" />
          <path d="M10.3 21a1.9 1.9 0 0 0 3.4 0" strokeLinecap="round" />
        </svg>
        {unread > 0 ? (
          <span className="absolute -right-0.5 -top-0.5 grid min-w-5 place-items-center rounded-full bg-stamp px-1 text-[11px] font-bold leading-5 text-white">
            {unread > 99 ? "99+" : unread}
          </span>
        ) : null}
      </button>

      {open ? (
        <div
          id={panelId}
          className="absolute right-0 z-20 mt-2 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-xl border border-line bg-surface shadow-lg"
        >
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <h2 className="font-display text-base font-bold">Notifications</h2>
            <button
              type="button"
              className="text-sm font-semibold text-ink-soft hover:underline disabled:text-muted disabled:no-underline"
              disabled={unread === 0}
              onClick={() => void markAllRead({})}
            >
              Mark all as read
            </button>
          </div>
          <ul className="max-h-96 divide-y divide-line overflow-y-auto">
            {notifications === undefined ? (
              <li className="px-4 py-6 text-center text-sm text-muted">Loading…</li>
            ) : notifications.length === 0 ? (
              <li className="px-4 py-6 text-center text-sm text-muted">
                Nothing yet. Updates about your requests and loans show up here.
              </li>
            ) : (
              notifications.map((notification) => (
                <li key={notification._id} className="flex gap-3 px-4 py-3">
                  <span
                    aria-hidden
                    className={`mt-1.5 size-2 shrink-0 rounded-full ${
                      notification.read
                        ? "bg-transparent"
                        : notification.kind === "reminder"
                          ? "bg-stamp"
                          : "bg-ink"
                    }`}
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold">{notification.title}</p>
                    <p className="text-sm text-muted">{notification.body}</p>
                    <p className="mt-1 text-xs text-muted">{timeAgo(notification._creationTime)}</p>
                  </div>
                </li>
              ))
            )}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
