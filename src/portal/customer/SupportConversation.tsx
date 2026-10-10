import { useState, type FormEvent } from "react";
import { Headphones, Plus, Send } from "lucide-react";
import { api } from "../api";
import { useAction, useResource } from "../shared/hooks";
import { useLocale } from "../shared/Locale";
import {
  Alert,
  Button,
  Empty,
  Field,
  Loading,
  Panel,
  Refresh,
  Status,
  field,
} from "../shared/ui";
type Thread = { id: string; status: string; createdAt: string };
export type Conversation = {
  id?: string;
  status: string;
  messages: {
    id: string;
    senderKind: string;
    message: string;
    createdAt: string;
  }[];
};
export function ConversationMessages({ data }: { data: Conversation }) {
  const { t, language } = useLocale();
  return (
    <div
      className="grid max-h-[30rem] gap-4 overflow-y-auto py-3"
      aria-live="polite"
    >
      {data.messages.map((m) => (
        <article
          key={m.id}
          className={`max-w-[94%] rounded-2xl p-4 ${m.senderKind === "admin" ? "justify-self-start bg-teal/5" : "justify-self-end bg-fawn-soft"}`}
        >
          <div className="flex flex-wrap items-center gap-3 text-xs text-coffee/60">
            <strong>
              {m.senderKind === "admin"
                ? t("دعم رحلة الراحة", "Raha support", "Raha destek")
                : t("العميل", "Customer", "Misafir")}
            </strong>
            <time dateTime={m.createdAt}>
              {new Date(m.createdAt).toLocaleString(language, {
                timeZone: "Asia/Riyadh",
              })}
            </time>
          </div>
          <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-8">
            {m.message}
          </p>
        </article>
      ))}
    </div>
  );
}
export function SupportConversation({
  bookingId,
  token,
}: {
  bookingId: string;
  token: string;
}) {
  const { t, language } = useLocale(),
    action = useAction();
  const [threadId, setThreadId] = useState(""),
    [message, setMessage] = useState("");
  const base = `/v1/bookings/${bookingId}/support`;
  const list = useResource<{ threads: Thread[] }>(base, token);
  const thread = useResource<Conversation>(
    threadId ? `${base}/${threadId}` : null,
    token,
  );
  const closed = thread.data?.status === "closed";
  async function send(event: FormEvent) {
    event.preventDefault();
    await action.run(
      async () => {
        if (threadId)
          await api(`${base}/${threadId}/replies`, {
            method: "POST",
            token,
            body: { message },
          });
        else {
          const created = await api<{ threadId: string }>(base, {
            method: "POST",
            token,
            body: { message },
          });
          setThreadId(created.threadId);
        }
        setMessage("");
        list.refresh();
        thread.refresh();
      },
      t(
        "تم إرسال رسالتك إلى الإدارة.",
        "Your message was sent to the admin team.",
        "Mesajınız yönetime gönderildi.",
      ),
    );
  }
  return (
    <Panel
      title={t(
        "نحن هنا لمساعدتك",
        "We’re here to help",
        "Size yardımcı olmak için buradayız",
      )}
      subtitle={t(
        "لطلب الإلغاء استخدم قسم طلبات الإلغاء أعلاه. أرسل أي استفسار أو تعديل آخر إلى الدعم هنا. الاسترداد يحتاج مراجعة منفصلة.",
        "Use the cancellation section above to request cancellation. Send other questions or changes here. Refunds require separate review.",
        "İptal için yukarıdaki iptal bölümünü kullanın. Diğer soruları buradan gönderin. İadeler ayrıca incelenir.",
      )}
      action={<Headphones className="text-olive" />}
    >
      <Alert>{action.error || list.error || thread.error}</Alert>
      <Alert success>{action.notice}</Alert>
      {list.loading ? (
        <Loading />
      ) : (
        <div className="mb-5 flex flex-wrap gap-2">
          {list.data?.threads.map((item) => (
            <Button
              key={item.id}
              variant="secondary"
              aria-pressed={threadId === item.id}
              onClick={() => {
                setThreadId(item.id);
                setMessage("");
              }}
            >
              {new Date(item.createdAt).toLocaleDateString(language)}{" "}
              <Status value={item.status} />
            </Button>
          ))}
          <Button
            variant="secondary"
            onClick={() => {
              setThreadId("");
              setMessage("");
            }}
          >
            <Plus size={16} />
            {t("طلب جديد", "New conversation", "Yeni talep")}
          </Button>
          <Refresh
            onClick={() => {
              list.refresh();
              thread.refresh();
            }}
            busy={thread.loading}
          />
        </div>
      )}
      {threadId &&
        (thread.loading ? (
          <Loading />
        ) : (
          thread.data && <ConversationMessages data={thread.data} />
        ))}
      {closed ? (
        <Empty
          title={t(
            "تم إغلاق هذه المحادثة",
            "This conversation is closed",
            "Bu talep kapatıldı",
          )}
          body={t(
            "يمكنك بدء طلب جديد إذا احتجت مساعدة أخرى.",
            "Start a new conversation if you need further help.",
            "Yeni bir talep oluşturabilirsiniz.",
          )}
        />
      ) : (
        <form onSubmit={send} className="grid gap-4">
          <Field
            label={t(
              "رسالتك إلى خدمة العملاء",
              "Message to customer support",
              "Destek mesajınız",
            )}
          >
            <textarea
              className={field + " min-h-32"}
              required
              minLength={5}
              maxLength={4000}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={t(
                "كيف يمكننا مساعدتك؟",
                "How can we help?",
                "Nasıl yardımcı olabiliriz?",
              )}
            />
          </Field>
          <Button type="submit" busy={action.busy}>
            <Send size={17} />
            {t("إرسال إلى الإدارة", "Send to support", "Desteğe gönder")}
          </Button>
        </form>
      )}
    </Panel>
  );
}
