"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Pencil, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { CategoryIcon } from "@/components/CategoryIcon";
import { ToolFormDialog, type ToolDraft } from "@/components/ToolForm";
import { ToolGrid, ToolGridSkeleton, ToolTag } from "@/components/ToolTag";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/Dialog";
import { EmptyState, PageHeader, SectionBoundary, useAction } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { api } from "@/convex/_generated/api";
import { LIMITS } from "@/convex/model/domain";
import { usePhotoUpload } from "@/lib/usePhotoUpload";
import { useToday } from "@/lib/useToday";

type MyTool = FunctionReturnType<typeof api.tools.mine>[number];

export function ListingsView() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const toast = useToast();
  const createTool = useMutation(api.tools.create);
  const uploadPhoto = usePhotoUpload();
  const adding = params.get("new") === "1";

  function setAdding(open: boolean) {
    router.replace(open ? `${pathname}?new=1` : pathname, { scroll: false });
  }

  return (
    <>
      <PageHeader
        title="My listings"
        lead="The tools you lend. Neighbors see the photo, name, category, condition and description."
        action={
          <Button onClick={() => setAdding(true)}>
            <Plus aria-hidden className="size-5" />
            List a tool
          </Button>
        }
      />

      <SectionBoundary title="Your listings didn't load">
        <MyTools onAdd={() => setAdding(true)} />
      </SectionBoundary>

      <ToolFormDialog
        open={adding}
        onClose={() => setAdding(false)}
        onSubmit={async (draft, photo) => {
          const photoStorageId = (await uploadPhoto(photo)) ?? undefined;
          await createTool({ ...draft, photoStorageId });
          toast.show(`“${draft.name}” is on the board.`);
          setAdding(false);
        }}
      />
    </>
  );
}

function MyTools({ onAdd }: { onAdd: () => void }) {
  const today = useToday();
  const toast = useToast();
  const tools = useQuery(api.tools.mine, today ? { today } : "skip");
  const updateTool = useMutation(api.tools.update);
  const removeTool = useMutation(api.tools.remove);
  const uploadPhoto = usePhotoUpload();
  const removal = useAction(removeTool);
  const [editing, setEditing] = useState<MyTool | null>(null);
  const [deleting, setDeleting] = useState<MyTool | null>(null);

  if (tools === undefined) return <ToolGridSkeleton count={3} />;

  if (tools.length === 0) {
    return (
      <EmptyState
        icon={<CategoryIcon category="power_tools" className="size-10" strokeDasharray="3 3" />}
        title="You haven't listed anything yet"
        action={
          <Button onClick={onAdd}>
            <Plus aria-hidden className="size-5" />
            List your first tool
          </Button>
        }
      >
        Start with the tool you use least. It takes a minute, and you approve every request.
      </EmptyState>
    );
  }

  const atLimit = tools.length >= LIMITS.maxActiveListingsPerUser;

  return (
    <>
      <p className="tabular mb-4 text-sm text-muted">
        {tools.length} {tools.length === 1 ? "listing" : "listings"}
        {atLimit ? `. You've reached the limit of ${LIMITS.maxActiveListingsPerUser}.` : ""}
      </p>
      <ToolGrid>
        {tools.map((tool) => (
          <li key={tool._id}>
            <ToolTag
              tool={tool}
              meta={
                tool.pendingRequestCount > 0 ? (
                  <Link href="/incoming" className="font-semibold text-board underline underline-offset-4 hover:text-ink">
                    {tool.pendingRequestCount} {tool.pendingRequestCount === 1 ? "request is" : "requests are"} waiting
                    for your answer
                  </Link>
                ) : (
                  <span className="text-muted">No requests waiting</span>
                )
              }
              actions={
                <>
                  <Button variant="secondary" size="sm" onClick={() => setEditing(tool)}>
                    <Pencil aria-hidden className="size-4" />
                    Edit
                  </Button>
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => {
                      removal.reset();
                      setDeleting(tool);
                    }}
                  >
                    <Trash2 aria-hidden className="size-4" />
                    Delete
                  </Button>
                </>
              }
            />
          </li>
        ))}
      </ToolGrid>

      <ToolFormDialog
        open={editing !== null}
        initial={
          editing
            ? ({
                name: editing.name,
                category: editing.category,
                condition: editing.condition,
                description: editing.description,
              } satisfies ToolDraft)
            : undefined
        }
        initialPhoto={editing?.photo ?? null}
        onClose={() => setEditing(null)}
        onSubmit={async (draft, photo) => {
          if (!editing) return;
          const photoStorageId = await uploadPhoto(photo);
          await updateTool({ toolId: editing._id, ...draft, photoStorageId });
          toast.show("Changes saved.");
          setEditing(null);
        }}
      />

      <ConfirmDialog
        open={deleting !== null}
        title={deleting ? `Delete “${deleting.name}”?` : "Delete listing?"}
        body={
          deleting ? (
            <p>
              It comes off the board for everyone.
              {deleting.pendingRequestCount > 0
                ? ` ${deleting.pendingRequestCount} pending ${
                    deleting.pendingRequestCount === 1 ? "request" : "requests"
                  } will be declined and the borrowers told why.`
                : ""}
            </p>
          ) : null
        }
        confirmLabel="Delete listing"
        pendingLabel="Deleting…"
        pending={removal.pending}
        error={removal.error}
        onClose={() => setDeleting(null)}
        onConfirm={async () => {
          if (!deleting) return;
          if (await removal.execute({ toolId: deleting._id })) {
            toast.show(`Deleted “${deleting.name}”.`);
            setDeleting(null);
          }
        }}
      />
    </>
  );
}
