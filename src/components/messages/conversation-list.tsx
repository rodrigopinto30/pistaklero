import { getLocale, getTranslations } from "next-intl/server";
import { Avatar } from "@/components/avatar";
import { Button } from "@/components/ui/button";
import { timeAgo } from "@/lib/jobs/time";
import { unblockUser } from "@/lib/messages/actions";
import { boxHref, MESSAGE_BOXES, type MessageBox } from "@/lib/messages/boxes";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { Link } from "@/i18n/navigation";
import { MessageTicks, statusOf } from "./message-ticks";

/**
 * Las conversaciones: pestañas Bandeja · Solicitudes (· Bloqueados, si bloqueaste a alguien) y, en
 * cada una, quién, lo último y si hay sin leer. Cambiar de pestaña (o de conversación, con una ya
 * abierta) reemplaza la página en el historial: "Volver" y el botón del navegador no las recorren.
 */
export async function ConversationList({ box, activeId }: { box: MessageBox; activeId?: string }) {
  const t = await getTranslations("Messages");
  const locale = await getLocale();
  const supabase = await createClient();
  const list = (which: MessageBox) => supabase.rpc("my_conversations", { p_box: which });
  const none = Promise.resolve({ data: null });
  const [{ data: rows }, { data: requests }, { data: blocked }] = await Promise.all([
    list(box),
    box === "requests" ? none : list("requests"),
    box === "blocked" ? none : list("blocked"),
  ]);
  const conversations = rows ?? [];
  const requestCount = box === "requests" ? conversations.length : (requests ?? []).length;
  const hasBlocked = box === "blocked" || (blocked ?? []).length > 0;
  const boxes = MESSAGE_BOXES.filter((key) => key !== "blocked" || hasBlocked);
  const empty = { inbox: t("emptyInbox"), requests: t("emptyRequests"), blocked: t("emptyBlocked") }[box];

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <nav aria-label={t("boxesLabel")} className="shrink-0">
        <ul className="flex flex-wrap gap-2">
          {boxes.map((key) => (
            <li key={key}>
              <Link
                href={boxHref(key)}
                replace
                aria-current={box === key ? "page" : undefined}
                className="inline-flex h-10 items-center gap-2 rounded-full bg-secondary px-4 text-sm font-medium aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground"
              >
                {t(key)}
                {key === "requests" && requestCount > 0 && <span className="rounded-full bg-destructive px-2 text-xs text-white">{requestCount}</span>}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {conversations.length === 0 ? (
        <p className="rounded-2xl bg-card p-5 text-sm text-muted-foreground shadow-soft">{empty}</p>
      ) : (
        // La lista se desplaza sola (la página ocupa justo la pantalla).
        <ul aria-label={t("listLabel")} className="flex min-h-0 flex-col gap-1 overflow-y-auto overscroll-contain rounded-2xl bg-card p-2 shadow-soft">
          {conversations.map((c) =>
            box === "blocked" ? (
              // Bloqueados: se desbloquea ahí mismo, sin abrir la conversación.
              <li key={c.id} className={cn("flex items-center gap-2 rounded-xl pr-2", c.id === activeId && "bg-muted")}>
                <Link
                  href={{ pathname: "/messages/[id]", params: { id: c.id } }}
                  replace={Boolean(activeId)}
                  aria-current={c.id === activeId ? "page" : undefined}
                  className="flex min-w-0 flex-1 items-center gap-3 rounded-xl p-3 transition-colors hover:bg-muted"
                >
                  <Avatar path={c.other_avatar} name={c.other_name} size="md" />
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate font-medium">{c.other_name}</span>
                    {c.other_subtitle && <span className="truncate text-xs text-muted-foreground">{c.other_subtitle}</span>}
                    <span className="truncate text-sm text-muted-foreground">{t("blockedTag")}</span>
                  </span>
                </Link>
                <form action={unblockUser} className="shrink-0">
                  <input type="hidden" name="userId" value={c.other_id} />
                  <Button type="submit" variant="outline" size="sm" aria-label={t("unblockName", { name: c.other_name })}>
                    {t("unblock")}
                  </Button>
                </form>
              </li>
            ) : (
              <li key={c.id}>
                <Link
                  href={{ pathname: "/messages/[id]", params: { id: c.id } }}
                  replace={Boolean(activeId)}
                  aria-current={c.id === activeId ? "page" : undefined}
                  className={cn("flex items-center gap-3 rounded-xl p-3 transition-colors hover:bg-muted", c.id === activeId && "bg-muted")}
                >
                  <Avatar path={c.other_avatar} name={c.other_name} size="md" />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className={cn("truncate", c.unread > 0 ? "font-semibold" : "font-medium")}>{c.other_name}</span>
                      <time dateTime={c.last_message_at} className="shrink-0 text-xs text-muted-foreground">
                        {timeAgo(c.last_message_at, locale)}
                      </time>
                    </span>
                    {c.other_subtitle && <span className="truncate text-xs text-muted-foreground">{c.other_subtitle}</span>}
                    <span className={cn("flex min-w-0 items-center gap-1 text-sm", c.unread > 0 ? "text-foreground" : "text-muted-foreground")}>
                      {/* Si lo último es mío, con sus tildes (como en las mensajerías). */}
                      {!c.waiting && c.last_sender && c.last_sender !== c.other_id && (
                        <MessageTicks status={statusOf(c.last_message_at, { delivered_at: c.other_delivered_at, read_at: c.other_read_at })} />
                      )}
                      <span className="truncate">
                        {c.waiting ? t("waitingTag") : c.last_sender && c.last_sender !== c.other_id ? t("you", { body: c.last_body ?? "" }) : c.last_body}
                      </span>
                    </span>
                  </span>
                  {c.unread > 0 && (
                    <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-xs font-semibold text-primary-foreground">
                      <span aria-hidden="true">{c.unread}</span>
                      <span className="sr-only">{t("unread", { count: c.unread })}</span>
                    </span>
                  )}
                </Link>
              </li>
            )
          )}
        </ul>
      )}
    </div>
  );
}
