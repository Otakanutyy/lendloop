"use client";

import { useMutation, useQuery } from "convex/react";
import {
  Bell,
  BellRing,
  CalendarClock,
  ClipboardList,
  Clock,
  Hourglass,
  MessageCircle,
  ServerCrash,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { api } from "@/convex/_generated/api";
import type { NotificationKind } from "@/convex/model/events";
import { timeAgo } from "@/lib/dates";
import { Button } from "./ui/Button";
import { useAction } from "./ui/States";

function badgeText(unread: number): string {
  return unread > 99 ? "99+" : String(unread);
}

// The accessible name repeats the badge text, so voice users can say what they see.
function unreadLabel(unread: number): string {
  if (unread === 0) return "Notifications";
  return `Notifications, ${badgeText(unread)} unread`;
}

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const headingId = useId();
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const unread = useQuery(api.notifications.unreadCount) ?? 0;
  const markAllRead = useMutation(api.notifications.markAllRead);
  const marking = useAction(() => markAllRead({}));

  useEffect(() => {
    if (!open) return;
    heading.current?.focus();
    function onPointer(event: PointerEvent) {
      if (event.target instanceof Node && !container.current?.contains(event.target)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        trigger.current?.focus();
      }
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
        ref={trigger}
        type="button"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={unreadLabel(unread)}
        onClick={() => setOpen((value) => !value)}
        className="relative grid size-11 place-items-center rounded-full text-white transition-colors hover:bg-white/10"
      >
        {unread > 0 ? <BellRing aria-hidden className="size-5" /> : <Bell aria-hidden className="size-5" />}
        {unread > 0 ? (
          <span
            aria-hidden
            className="tabular absolute right-0.5 top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-signal px-1 text-[0.6875rem] font-bold text-ink ring-2 ring-board"
          >
            {badgeText(unread)}
          </span>
        ) : null}
      </button>

      {open ? (
        <section
          id={panelId}
          aria-labelledby={headingId}
          className="fixed inset-x-2 top-[4.25rem] z-40 overflow-hidden rounded-2xl border border-line bg-surface text-ink shadow-xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-[24rem]"
        >
          <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-2">
            <h2 id={headingId} ref={heading} tabIndex={-1} className="py-1.5 text-base font-bold">
              Notifications
            </h2>
            {unread > 0 ? (
              <Button
                variant="ghost"
                size="sm"
                pending={marking.pending}
                pendingLabel="Marking…"
                onClick={() => void marking.execute()}
              >
                Mark all as read
              </Button>
            ) : null}
          </div>
          {marking.error ? <p className="px-4 pt-2 text-sm font-medium text-alert">{marking.error}</p> : null}
          <NotificationList />
        </section>
      ) : null}
    </div>
  );
}

/** Alerts (something is late or broken) get the red treatment; everything else is calm. */
const KIND_ICON: Record<NotificationKind, { icon: LucideIcon; alert: boolean }> = {
  request: { icon: Bell, alert: false },
  reminder: { icon: Clock, alert: true },
  heads_up: { icon: CalendarClock, alert: false },
  nudge: { icon: Hourglass, alert: false },
  message: { icon: MessageCircle, alert: false },
  escalation: { icon: TriangleAlert, alert: true },
  summary: { icon: ClipboardList, alert: false },
  system: { icon: ServerCrash, alert: true },
};

function NotificationIcon({ kind }: { kind: NotificationKind }) {
  const { icon: Icon, alert } = KIND_ICON[kind];
  return (
    <span
      aria-hidden
      className={`mt-0.5 grid size-8 shrink-0 place-items-center rounded-full ${
        alert ? "bg-alert-soft text-alert" : "bg-chalk text-board"
      }`}
    >
      <Icon className="size-4" />
    </span>
  );
}

function NotificationList() {
  const notifications = useQuery(api.notifications.list);
  if (notifications === undefined) {
    return (
      <p role="status" className="px-4 py-8 text-center text-sm text-muted">
        Loading…
      </p>
    );
  }
  if (notifications.length === 0) {
    return (
      <div className="px-6 py-10 text-center">
        <Bell aria-hidden className="mx-auto size-8 text-field-line" />
        <p className="mt-3 font-semibold">You&apos;re all caught up</p>
        <p className="mt-1 text-sm text-muted">Updates about your requests and loans show up here.</p>
      </div>
    );
  }
  return (
    <ul className="max-h-[min(28rem,70dvh)] divide-y divide-line overflow-y-auto overscroll-contain">
      {notifications.map((notification) => (
        <li key={notification._id} className={`flex gap-3 px-4 py-3 ${notification.read ? "" : "bg-signal-soft/50"}`}>
          <NotificationIcon kind={notification.kind} />
          <div className="min-w-0 flex-1">
            <p className="flex items-start justify-between gap-2 text-sm font-semibold">
              <span className="break-words">{notification.title}</span>
              {notification.read ? null : <span className="sr-only">Unread</span>}
            </p>
            <p className="break-words text-sm text-muted">{notification.body}</p>
            <p className="mt-1 text-xs text-muted">{timeAgo(notification._creationTime)}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}
