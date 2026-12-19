"use client";

import {
  createContext,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import {
  ArrowLeftRight,
  BookOpen,
  CalendarDays,
  Check,
  House,
  MessagesSquare,
  ShoppingBasket,
  Sparkles,
} from "lucide-react";
import { api } from "@/lib/client/api";
import { useUnreadCount } from "@/lib/client/unread";
import type { Profile } from "@/lib/shared/contracts";
import { Button, Card, Dialog } from "./ui";

const routes = [
  ["/", "خانه", House],
  ["/chat", "گپ", MessagesSquare],
  ["/shopping", "خرید", ShoppingBasket],
  ["/plan", "برنامه", CalendarDays],
  ["/bank", "بانک غذا", BookOpen],
] as const;
const avatars: Record<string, string> = {
  father: "👨🏻‍🍳",
  mother: "👩🏻",
  son: "🧑🏻‍💻",
  brother: "👦🏻",
};
const key = "chi-darim:user-id:v1";
export const Actor = createContext<Profile | null>(null);
export const Family = createContext<Profile[]>([]);
export const SwitchingProfile = createContext(false);

function subscribe(update: () => void) {
  window.addEventListener("storage", update);
  return () => window.removeEventListener("storage", update);
}

function storedId() {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function Logo({ size }: { size: number }) {
  return (
    <Image
      className="logo"
      src="/logo.jpg"
      alt="چی داریم؟"
      width={size}
      height={size}
      unoptimized
    />
  );
}

export function Avatar({ user }: { user: Profile }) {
  return (
    <span aria-hidden className="avatar" data-role={user.role}>
      {avatars[user.avatarKey] ?? user.name[0]}
    </span>
  );
}

function Navigation({ actorId }: { actorId: number }) {
  const pathname = usePathname();
  const count = useUnreadCount(actorId, pathname !== "/chat");
  const unread = count ? count.toLocaleString("fa-IR") : null;
  return (
    <nav aria-label="منوی اصلی">
      {routes.map(([path, title, Icon]) => (
        <Link
          key={path}
          href={path}
          aria-current={path === pathname ? "page" : undefined}
          aria-label={path === "/chat" && unread ? `${title}، ${unread} پیام خوانده‌نشده` : undefined}
        >
          <span className="nav-icon" aria-hidden>
            <Icon size={22} />
            {path === "/chat" && unread && (
              <span className="unread-badge" dir="ltr">
                {count! > 99 ? "۹۹+" : unread}
              </span>
            )}
          </span>
          {title}
        </Link>
      ))}
    </nav>
  );
}

function Identity({ children }: { children: ReactNode }) {
  const id = useSyncExternalStore(subscribe, storedId, () => undefined);
  const [switching, setSwitching] = useState(false);
  const [failed, setFailed] = useState(false);
  const profiles = useQuery({
    queryKey: ["users"],
    queryFn: () => api<Profile[]>("/api/users"),
    retry: false,
  });
  const users = profiles.data;
  if ((!users && profiles.isError) || (users && users.length !== 4)) {
    return (
      <main className="center">
        <Card>
          <p role="alert">دریافت اعضای خانواده ممکن نشد.</p>
          <Button
            onClick={() => profiles.refetch()}
            disabled={profiles.isFetching}
          >
            تلاش دوباره
          </Button>
        </Card>
      </main>
    );
  }
  if (!users || id === undefined)
    return (
      <main className="center" role="status">
        در حال دریافت اعضای خانواده…
      </main>
    );
  const active = users.find((user) => String(user.id) === id);

  function choose(user: Profile) {
    try {
      localStorage.setItem(key, String(user.id));
    } catch {
      setFailed(true);
      return;
    }
    setFailed(false);
    setSwitching(false);
    window.dispatchEvent(new Event("storage"));
  }

  const picker = (
    <div className="picker">
      <div className="brand">
        <Sparkles aria-hidden />
        <Logo size={112} />
        <Sparkles aria-hidden />
      </div>
      <h1 id="picker-title">شما کی هستید؟</h1>
      <p>برای ادامه، نام خودتان را انتخاب کنید.</p>
      <div className="choices">
        {users.map((user) => (
          <Button className="choice" key={user.id} onClick={() => choose(user)}>
            <Avatar user={user} />
            {user.name}
            {user.id === active?.id && <Check aria-label="انتخاب فعلی" />}
          </Button>
        ))}
      </div>
      {failed && (
        <p role="alert">
          ذخیرهٔ انتخاب ممکن نیست. دسترسی مرورگر به حافظه را بررسی کنید.
        </p>
      )}
    </div>
  );

  if (!active) return <main className="center">{picker}</main>;
  return (
    <div key={active.id} className="shell">
      <header>
        <div className="wordmark">
          <Logo size={46} />
          چی داریم؟
        </div>
        <Button className="switch" onClick={() => setSwitching(true)}>
          <Avatar user={active} />
          <span>
            {active.name}
            <small>تغییر کاربر</small>
          </span>
          <ArrowLeftRight size={16} />
        </Button>
      </header>
      <QueryScope>
        <Navigation actorId={active.id} />
        <main>
          {profiles.isError && <p role="alert">اتصال برقرار نیست</p>}
          <Family value={users}>
            <Actor value={active}>
              <SwitchingProfile value={switching}>{children}</SwitchingProfile>
            </Actor>
          </Family>
        </main>
      </QueryScope>
      {switching && (
        <Dialog dismiss={() => setSwitching(false)}>{picker}</Dialog>
      )}
    </div>
  );
}

// Remount the entire actor-specific cache on selection changes, including in other tabs.
function QueryScope({ children }: { children: ReactNode }) {
  const [client] = useState(() => new QueryClient());
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

export default function FamilyShell({ children }: { children: ReactNode }) {
  return (
    <QueryScope>
      <Identity>{children}</Identity>
    </QueryScope>
  );
}
