import Link from "next/link";
import { ChevronLeft, Plus, ShoppingBasket, Undo2 } from "lucide-react";
import { shoppingValues, useShoppingWrite } from "@/components/shopping";
import { Button } from "@/components/ui";
import type { HomeSummary } from "@/lib/shared/polls";

export function HomeShopping({ home, done }: {
  home: HomeSummary;
  done: (message: string) => void;
}) {
  const { save, busy, error } = useShoppingWrite({ done });
  const bought = save.isSuccess && save.variables.action === "buy" ? save.data : null;
  const count = home.shoppingPendingCount;

  return (
    <section className="home-shopping" aria-labelledby="shopping-title">
      <div className="line">
        <h2 id="shopping-title"><ShoppingBasket size={23} />لیست خرید</h2>
        <span className="badge">{count.toLocaleString("fa-IR")} قلم مانده</span>
      </div>
      <form onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        if (busy) return;
        save.mutate(
          { action: "add", body: shoppingValues(new FormData(form)) },
          { onSuccess: () => form.reset() },
        );
      }}>
        <input name="name" aria-label="افزودن سریع به لیست خرید" placeholder="چی لازم داریم؟" required
          pattern=".*\S.*" maxLength={120} readOnly={busy} />
        <Button type="submit" disabled={busy} aria-label="افزودن به خرید"><Plus size={22} /></Button>
      </form>
      {error}
      {home.shoppingPreview.map((item) => (
        <label className="shopping-row" key={item.id}>
          <input type="checkbox" checked={false} aria-label={`خریدم، ${item.name}`}
            disabled={busy} onChange={() => save.mutate({ action: "buy", item })} />
          <span>
            <b>{item.name}</b>
            {item.note && <small>{item.note}</small>}
          </span>
          {item.quantity && <span className="amount">{item.quantity}</span>}
        </label>
      ))}
      {bought ? (
        <div className="line bought-row">
          <span>«{bought.name}» خریداری شد.</span>
          <Button className="text-action" onClick={() => save.mutate({ action: "unbuy", item: bought })}>
            <Undo2 size={16} /> لغو خرید
          </Button>
        </div>
      ) : !count && <p>چیزی برای خرید نمانده.</p>}
      <Link className="shopping-all" href="/shopping" aria-label="لیست کامل خرید و افزودن به خرید">
        لیست کامل خرید <ChevronLeft size={17} />
      </Link>
    </section>
  );
}
