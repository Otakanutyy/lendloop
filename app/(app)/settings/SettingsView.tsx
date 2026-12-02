"use client";

import { useMutation, useQuery } from "convex/react";
import { Mail, MapPin } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { useMe } from "@/components/AppShell";
import { PageHeader, Skeleton, useAction } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { api } from "@/convex/_generated/api";

export function SettingsView() {
  return (
    <>
      <PageHeader title="Settings" lead="Where you lend from, and how LendLoop reaches you." />
      <div className="max-w-2xl space-y-6">
        <NeighborhoodSetting />
        <EmailSetting />
      </div>
    </>
  );
}

function SettingCard({
  icon,
  title,
  titleId,
  children,
}: {
  icon: ReactNode;
  title: string;
  titleId: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={titleId} className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
      <h2 id={titleId} className="flex items-center gap-2 text-lg font-bold">
        <span aria-hidden className="grid size-9 place-items-center rounded-full bg-chalk text-board">
          {icon}
        </span>
        {title}
      </h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}

function NeighborhoodSetting() {
  const me = useMe();
  const areas = useQuery(api.areas.list);
  const setArea = useMutation(api.users.setArea);
  const save = useAction(setArea);
  const toast = useToast();
  const titleId = useId();
  const selectId = useId();

  return (
    <SettingCard icon={<MapPin className="size-5" />} title="Neighborhood" titleId={titleId}>
      <p className="text-muted">
        Your listings show this neighborhood, and neighbors can filter the board by it. Changing it moves all your
        listings.
      </p>
      {areas === undefined ? (
        <Skeleton className="mt-4 h-11 w-72" />
      ) : areas.length === 0 ? (
        <p className="mt-4 rounded-lg bg-paper px-3 py-2 text-sm">
          No neighborhoods yet. An admin adds them on the Admin page.
        </p>
      ) : (
        <div className="mt-4 max-w-xs">
          <label htmlFor={selectId} className="text-sm font-semibold">
            You lend from
          </label>
          <select
            id={selectId}
            name="area"
            className="field mt-1.5"
            value={me.areaId ?? ""}
            disabled={save.pending}
            aria-busy={save.pending || undefined}
            onChange={async (event) => {
              const areaId = areas.find((area) => area._id === event.target.value)?._id ?? null;
              if (await save.execute({ areaId })) {
                const name = areas.find((area) => area._id === areaId)?.name;
                toast.show(name ? `You're in ${name} now.` : "Neighborhood cleared.");
              }
            }}
          >
            <option value="">Not set</option>
            {areas.map((area) => (
              <option key={area._id} value={area._id}>
                {area.name}
              </option>
            ))}
          </select>
        </div>
      )}
      {save.error ? (
        <p role="alert" className="mt-2 text-sm font-medium text-alert">
          {save.error}
        </p>
      ) : null}
    </SettingCard>
  );
}

function EmailSetting() {
  const me = useMe();
  const setEmail = useMutation(api.users.setEmailNotifications);
  const save = useAction(setEmail);
  const toast = useToast();
  const titleId = useId();
  const switchId = useId();
  const [optimistic, setOptimistic] = useState<boolean | null>(null);
  const on = optimistic ?? me.emailNotifications;
  const canEmail = me.signInEmail !== null;

  return (
    <SettingCard icon={<Mail className="size-5" />} title="Email notifications" titleId={titleId}>
      <p className="text-muted">
        Everything reaches you in the app. Switch this on to also get requests, reminders and messages by email.
        LendLoop keeps your address only while it&apos;s on.
      </p>
      <div className="mt-4 flex items-center justify-between gap-4 rounded-xl bg-paper px-4 py-3">
        <label htmlFor={switchId} className="min-w-0">
          <span className="block font-semibold">Email me too</span>
          <span className="block break-words text-sm text-muted">
            {canEmail ? `To ${me.signInEmail}` : "Your account has no verified email address."}
          </span>
        </label>
        <button
          id={switchId}
          type="button"
          role="switch"
          aria-checked={on}
          disabled={!canEmail || save.pending}
          onClick={async () => {
            const next = !on;
            setOptimistic(next);
            const ok = await save.execute({ enabled: next });
            setOptimistic(null);
            if (ok) toast.show(next ? "Email notifications on." : "Email notifications off. Your address was removed.");
          }}
          className={`relative inline-flex h-8 w-14 shrink-0 items-center rounded-full border-2 transition-colors disabled:opacity-50 ${
            on ? "border-board bg-board" : "border-field-line bg-surface"
          }`}
        >
          <span
            aria-hidden
            className={`inline-block size-6 rounded-full shadow-sm transition-transform ${
              on ? "translate-x-[1.5rem] bg-signal" : "translate-x-0.5 bg-field-line"
            }`}
          />
        </button>
      </div>
      <p className="mt-2 text-sm text-muted">
        If this LendLoop hasn&apos;t set up an email provider yet, notifications stay in the app.
      </p>
      {save.error ? (
        <p role="alert" className="mt-2 text-sm font-medium text-alert">
          {save.error}
        </p>
      ) : null}
    </SettingCard>
  );
}
