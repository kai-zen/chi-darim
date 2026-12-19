"use client";

import { useContext, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Actor } from "./family-shell";
import { Button, Dialog } from "./ui";
import { ProposalForm } from "./proposal-form";
import { Results, useList } from "./meal-ui";
import { api } from "@/lib/client/api";
import { jalali } from "@/lib/shared/date";
import { kinds, type Proposal } from "@/lib/shared/meals";
import {
  slots,
  statuses,
  type PlanEntry,
  type PlanState,
  type Slot,
} from "@/lib/shared/plan";

export type Address = { date: string; slot: Slot };
type Change =
  | { proposalId: number; replaceExistingPlan: boolean }
  | { state: PlanState };

function Choices({
  date,
  slot,
  choose,
  create,
}: Address & {
  choose: (p: Proposal) => void;
  create: () => void;
}) {
  const list = useList<Proposal>("proposals", { state: "active" });
  const eligible = list.rows.filter(
    (p) =>
      !p.proposedDate || (p.proposedDate === date && p.proposedSlot === slot),
  );
  return (
    <>
      <Button className="outline" onClick={create}>
        پیشنهاد جدید
      </Button>
      <Results list={list} empty="هنوز پیشنهادی ثبت نشده است.">
        {!eligible.length && (
          <p>در این صفحه پیشنهاد مناسبی برای این وعده نیست.</p>
        )}
        {eligible.map((p) => (
          <Button className="plan-option" key={p.id} onClick={() => choose(p)}>
            <strong>{p.title}</strong>
            <small>
              {kinds[p.kind]} · پیشنهاد {p.creatorName}
            </small>
          </Button>
        ))}
      </Results>
    </>
  );
}

export function MealDialog({
  address,
  entry,
  close,
  done,
  preset,
}: {
  address: Address;
  preset?: Proposal;
  entry?: PlanEntry;
  close: () => void;
  done: (message: string) => void;
}) {
  const { date, slot } = address;
  const [mode, setMode] = useState<"actions" | "select" | "new">(
    entry ? "actions" : "select",
  );
  const [choice, choose] = useState<Proposal | undefined>(preset);
  const [cancel, confirmCancel] = useState(false);
  const actor = useContext(Actor)!;
  const client = useQueryClient();
  const refresh = async () => {
    await Promise.all(
      ["plan", "home", "polls"].map((key) =>
        client.invalidateQueries({ queryKey: [key] }),
      ),
    );
  };
  const save = useMutation({
    mutationFn: (body: Change) =>
      api<PlanEntry>(`/api/plan/${date}/${slot}`, {
        method: "state" in body ? "PATCH" : "PUT",
        actorId: actor.id,
        body,
      }),
    retry: false,
    onSuccess: async () => {
      await refresh();
      done("برنامه به‌روز شد.");
    },
    onError: async () => {
      choose(undefined);
      confirmCancel(false);
      await refresh();
    },
  });
  const select = () => {
    choose(undefined);
    setMode("select");
  };
  if (mode === "new")
    return (
      <ProposalForm
        initial="home"
        meal={address}
        close={select}
        done={select}
      />
    );
  return (
    <Dialog
      title={slots[slot] + " · " + jalali(date)}
      dismiss={close}
      busy={save.isPending}
    >
      <fieldset className="meal-actions" disabled={save.isPending}>
        {save.error && (
          <p role="alert">
            {"code" in save.error
              ? save.error.message
              : "نتیجه مشخص نیست. برنامه را دوباره بررسی کنید."}
          </p>
        )}
        {choice ? (
          <>
            <p>
              {entry ? (
                <>
                  «{choice.title}» جایگزین «{entry.title}» شود؟
                </>
              ) : (
                <>«{choice.title}» برای این وعده ثبت شود؟</>
              )}
            </p>
            <Button
              onClick={() =>
                save.mutate({
                  proposalId: choice.id,
                  replaceExistingPlan: !!entry,
                })
              }
            >
              {entry ? "تأیید جایگزینی" : "ثبت در برنامه"}
            </Button>
            <Button className="text-action" onClick={preset ? close : select}>
              بازگشت
            </Button>
          </>
        ) : cancel ? (
          <>
            <p>وعدهٔ «{entry?.title}» لغو شود؟</p>
            <Button
              className="button danger"
              onClick={() => save.mutate({ state: "cancelled" })}
            >
              تأیید لغو
            </Button>
            <Button
              className="text-action"
              onClick={() => confirmCancel(false)}
            >
              بازگشت
            </Button>
          </>
        ) : mode === "select" || !entry ? (
          <Choices {...address} choose={choose} create={() => setMode("new")} />
        ) : (
          <>
            <strong>
              {entry.title} · {statuses[entry.state]}
            </strong>
            {entry.state === "planned" ? (
              <>
                <Button onClick={() => save.mutate({ state: "eaten" })}>
                  خورده شد
                </Button>
                <Button
                  className="text-action"
                  onClick={() => confirmCancel(true)}
                >
                  لغو وعده
                </Button>
              </>
            ) : (
              <Button onClick={() => save.mutate({ state: "planned" })}>
                بازگرداندن به برنامه
              </Button>
            )}
            {entry.state !== "eaten" && (
              <Button className="outline" onClick={select}>
                تغییر غذا
              </Button>
            )}
          </>
        )}
      </fieldset>
    </Dialog>
  );
}
