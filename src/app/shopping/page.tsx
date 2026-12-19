"use client";

import { useState, type FormEvent } from "react";
import { ChevronDown, History, Plus, ShoppingBasket } from "lucide-react";
import {
  ShoppingCard,
  shoppingValues,
  useShoppingWrite,
} from "@/components/shopping";
import { Button, Dialog } from "@/components/ui";
import { Editor, Results, useFeedback, useList } from "@/components/meal-ui";
import type { ShoppingItem } from "@/lib/shared/shopping";
import "./shopping.css";

function Fields({
  item,
  onName,
}: {
  item?: ShoppingItem;
  onName?: (value: string) => void;
}) {
  return (
    <>
      <div className="grocery-fields">
        <label>
          نام کالا
          <input
            name="name"
            required
            maxLength={120}
            placeholder="مثلاً نان"
            defaultValue={item?.name}
            onChange={(event) => onName?.(event.target.value)}
          />
        </label>
        <label>
          مقدار (اختیاری)
          <input
            name="quantity"
            maxLength={60}
            placeholder="۲ عدد"
            defaultValue={item?.quantity ?? ""}
          />
        </label>
      </div>
      <label>
        یادداشت (اختیاری)
        <input name="note" maxLength={500} defaultValue={item?.note ?? ""} />
      </label>
    </>
  );
}

function normalize(name: string) {
  return name.trim().replaceAll("ي", "ی").replaceAll("ك", "ک").toLowerCase();
}

export default function Shopping() {
  const { toast, setMessage } = useFeedback();
  const [history, showHistory] = useState(false);
  const [expanded, expand] = useState(false);
  const [name, setName] = useState("");
  const [editing, edit] = useState<ShoppingItem>();
  const [removing, remove] = useState<ShoppingItem>();
  const pending = useList<ShoppingItem>(
    "shopping",
    { state: "pending" },
    !history,
  );
  const bought = useList<ShoppingItem>(
    "shopping",
    { state: "bought" },
    !history && expanded,
  );
  const removed = useList<ShoppingItem>(
    "shopping",
    { state: "removed" },
    history,
  );
  const duplicate = pending.rows.find(
    (row) => normalize(row.name) === normalize(name),
  );

  const write = useShoppingWrite({
    expandBought: () => expand(true),
    done(message) {
      remove(undefined);
      setMessage(message);
    },
  });
  const { save, busy, error } = write;

  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    if (busy) return;
    save.mutate(
      { action: "add", body: shoppingValues(new FormData(form)) },
      {
        onSuccess: () => {
          form.reset();
          setName("");
        },
      },
    );
  }

  function card(item: ShoppingItem) {
    return (
      <ShoppingCard
        key={item.id}
        item={item}
        write={write}
        edit={edit}
        remove={remove}
      />
    );
  }

  return (
    <section className="meals groceries">
      <div className="line">
        <h1>لیست خرید</h1>
        <Button
          className="text-action"
          disabled={busy}
          aria-pressed={history}
          onClick={() => {
            save.reset();
            setName("");
            showHistory(!history);
          }}
        >
          {history ? <ShoppingBasket size={18} /> : <History size={18} />}
          {history ? "بازگشت به لیست" : "حذف‌شده‌ها"}
        </Button>
      </div>
      {history ? (
        <Results list={removed} empty="هنوز کالایی حذف نشده است.">
          <div className="entries">{removed.rows.map(card)}</div>
        </Results>
      ) : (
        <>
          <form className="grocery-add" onSubmit={add}>
            <fieldset disabled={busy}>
              <Fields onName={setName} />
              {duplicate && (
                <a className="text-action" href={"#item-" + duplicate.id}>
                  «{duplicate.name}» در لیست هست. مشاهدهٔ مورد قبلی
                </a>
              )}
              <Button type="submit">
                <Plus size={18} />
                {busy && save.variables?.action === "add"
                  ? "در حال افزودن…"
                  : "افزودن به خرید"}
              </Button>
            </fieldset>
          </form>
          {!removing && error}
          <h2>برای خرید</h2>
          <Results list={pending} empty="چیزی برای خرید نمانده است.">
            <div className="entries">{pending.rows.map(card)}</div>
          </Results>
          <Button
            className="outline"
            aria-expanded={expanded}
            onClick={() => expand(!expanded)}
          >
            خریداری‌شده‌ها <ChevronDown size={18} />
          </Button>
          {expanded && (
            <Results list={bought} empty="هنوز خریدی ثبت نشده است.">
              <div className="entries">{bought.rows.map(card)}</div>
            </Results>
          )}
        </>
      )}
      {editing && (
        <Editor
          resource="shopping"
          id={editing.id}
          title="ویرایش کالا"
          submit="ذخیره"
          fields={shoppingValues}
          close={() => edit(undefined)}
          done={(message) => {
            edit(undefined);
            setMessage(message);
          }}
        >
          <Fields item={editing} />
        </Editor>
      )}
      {removing && (
        <Dialog
          title="حذف کالا"
          busy={busy}
          dismiss={() => {
            save.reset();
            remove(undefined);
          }}
        >
          <p>«{removing.name}» از لیست خرید حذف شود؟ سابقهٔ آن باقی می‌ماند.</p>
          {error}
          <Button
            className="button danger"
            disabled={busy}
            onClick={() => save.mutate({ action: "remove", item: removing })}
          >
            تأیید حذف
          </Button>
        </Dialog>
      )}
      {toast}
    </section>
  );
}
