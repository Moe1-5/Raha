import { useState, type FormEvent } from "react";
import { Send } from "lucide-react";
import { GrowingTextarea } from "../shared/inputs";
import { api, type Pagination } from "../api";
import {
  ConversationMessages,
  type Conversation,
} from "../customer/SupportConversation";
import { useAction, useResource } from "../shared/hooks";
import { useLocale } from "../shared/Locale";
import {
  Alert,
  Button,
  Empty,
  Field,
  Loading,
  Pager,
  Panel,
  Refresh,
  Status,
  field,
} from "../shared/ui";
import type { OperationsProps } from "./types";
type Thread = {
  id: string;
  bookingId: string;
  status: string;
  guestName: string;
  guestEmail: string;
  hotelName: string;
  createdAt: string;
};
export function SupportInbox({ token }: OperationsProps) {
  const { t } = useLocale(),
    action = useAction(),
    [offset, setOffset] = useState(0),
    [status, setStatus] = useState("open"),
    [selected, setSelected] = useState(""),
    [message, setMessage] = useState("");
  const list = useResource<{ threads: Thread[]; pagination: Pagination }>(
      `/v1/admin/support?limit=20&offset=${offset}&status=${status}`,
      token,
    ),
    thread = useResource<Conversation & { bookingId: string }>(
      selected ? `/v1/admin/support/${selected}` : null,
      token,
    );
  async function reply(event: FormEvent) {
    event.preventDefault();
    await action.run(
      async () => {
        await api(`/v1/admin/support/${selected}/replies`, {
          method: "POST",
          token,
          body: { message },
        });
        setMessage("");
        thread.refresh();
      },
      t("تم إرسال الرد.", "Reply sent.", "Yanıt gönderildi."),
    );
  }
  async function close() {
    await action.run(
      async () => {
        await api(`/v1/admin/support/${selected}/close`, {
          method: "POST",
          token,
        });
        thread.refresh();
        list.refresh();
      },
      t("تم إغلاق المحادثة.", "Conversation closed.", "Talep kapatıldı."),
    );
  }
  return (
    <div>
      <Alert>{action.error || list.error || thread.error}</Alert>
      <Alert success>{action.notice}</Alert>
      <div className="grid items-start gap-6 xl:grid-cols-[.8fr_1.2fr]">
        <Panel
          title={t(
            "صندوق خدمة العملاء",
            "Support inbox",
            "Destek gelen kutusu",
          )}
          action={<Refresh onClick={list.refresh} busy={list.loading} />}
        >
          <Field label={t("الحالة", "Status", "Durum")}>
            <select
              className={field + " mb-5"}
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setOffset(0);
              }}
            >
              <option value="open">{t("المفتوحة", "Open", "Açık")}</option>
              <option value="closed">{t("المغلقة", "Closed", "Kapalı")}</option>
            </select>
          </Field>
          {list.loading ? (
            <Loading />
          ) : !list.data?.threads.length ? (
            <Empty
              title={t(
                "صندوق الدعم خالٍ",
                "Your inbox is clear",
                "Gelen kutusu boş",
              )}
            />
          ) : (
            <div className="grid gap-3">
              {list.data.threads.map((item) => (
                <button
                  key={item.id}
                  onClick={() => {
                    setSelected(item.id);
                    setMessage("");
                  }}
                  className={`rounded-2xl border p-4 text-start ${selected === item.id ? "border-teal bg-teal/5" : "border-coffee/10"}`}
                >
                  <div className="flex flex-wrap justify-between gap-2">
                    <strong className="text-sm">{item.guestName}</strong>
                    <Status value={item.status} />
                  </div>
                  <p className="mt-2 text-xs text-coffee/60">
                    {item.hotelName}
                  </p>
                  <p className="mt-2 break-all text-xs" dir="ltr">
                    {item.guestEmail}
                  </p>
                </button>
              ))}
            </div>
          )}
          <Pager
            offset={offset}
            next={list.data?.pagination.nextOffset}
            busy={list.loading}
            onChange={setOffset}
          />
        </Panel>
        <Panel
          title={t("المحادثة", "Conversation", "Görüşme")}
          action={
            selected ? (
              <Refresh onClick={thread.refresh} busy={thread.loading} />
            ) : undefined
          }
        >
          {!selected ? (
            <Empty
              title={t(
                "اختر طلب دعم",
                "Choose a support request",
                "Destek talebi seçin",
              )}
              body={t(
                "طلبات التعديل أو الإلغاء تُراجع هنا؛ الرد لا يغيّر حالة الدفع أو الحجز.",
                "Review change/cancellation requests here. Sending a reply does not change payment or booking status.",
                "Yanıt vermek ödeme veya rezervasyon durumunu değiştirmez.",
              )}
            />
          ) : thread.loading ? (
            <Loading />
          ) : (
            thread.data && (
              <>
                <p
                  className="mb-4 break-all font-mono text-xs text-coffee/60"
                  dir="ltr"
                >
                  {thread.data.bookingId}
                </p>
                <ConversationMessages data={thread.data} />
                {thread.data.status === "open" ? (
                  <>
                    <form className="mt-5 grid gap-4" onSubmit={reply}>
                      <Field
                        label={t("رد الإدارة", "Admin reply", "Yönetim yanıtı")}
                      >
                        <GrowingTextarea
                          className={field + " min-h-32"}
                          required
                          minLength={5}
                          maxLength={4000}
                          value={message}
                          onChange={(e) => setMessage(e.target.value)}
                        />
                      </Field>
                      <Button type="submit" busy={action.busy}>
                        <Send size={16} />
                        {t("إرسال الرد", "Send reply", "Yanıt gönder")}
                      </Button>
                    </form>
                    <Button
                      variant="secondary"
                      className="mt-3"
                      busy={action.busy}
                      onClick={() => void close()}
                    >
                      {t(
                        "إغلاق المحادثة",
                        "Close conversation",
                        "Talebi kapat",
                      )}
                    </Button>
                  </>
                ) : (
                  <Status value="closed" />
                )}
              </>
            )
          )}
        </Panel>
      </div>
    </div>
  );
}
