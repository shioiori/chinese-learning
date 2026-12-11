import { ANNOUNCEMENT_BODY_MAX, ANNOUNCEMENT_TITLE_MAX, type AdminAnnouncement } from "@cl/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Field, FormError, underlineInput } from "../components/form";
import { api, ApiRequestError } from "../lib/api";
import { AdminOrders } from "../features/shop/AdminOrders";

const USERS_KEY = ["admin", "users"] as const;
const LIST_KEY = ["admin", "announcements"] as const;

/** Trang admin (PLAN.md mục 16): gửi thông báo hiện trong web, xem ai đã đọc, thu hồi. */
export function AdminPage() {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Quản trị</h1>
      <AdminOrders />
      <SendForm />
      <SentList />
    </div>
  );
}

function SendForm() {
  const qc = useQueryClient();
  const users = useQuery({ queryKey: USERS_KEY, queryFn: api.adminUsers });
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [audience, setAudience] = useState<"all" | "selected">("all");
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [done, setDone] = useState<string | null>(null);

  const send = useMutation({
    mutationFn: api.createAnnouncement,
    onSuccess: (r) => {
      setTitle("");
      setBody("");
      setPicked(new Set());
      setDone(`Đã gửi tới ${r.recipients} người. Tin sẽ hiện khi họ mở web.`);
      void qc.invalidateQueries({ queryKey: LIST_KEY });
    },
  });
  const fields = send.error instanceof ApiRequestError ? send.error.fields : {};

  function submit(e: FormEvent) {
    e.preventDefault();
    setDone(null);
    send.mutate({ title, body, audience, userIds: audience === "selected" ? [...picked] : undefined });
  }

  function toggle(id: number) {
    setPicked((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }

  const list = users.data?.users ?? [];
  return (
    <section className="card p-5 sm:p-6">
      <h2 className="mb-1 font-semibold">Gửi thông báo</h2>
      <p className="mb-4 text-sm text-ink-500">
        Gửi ngay. Tin hiện dạng hộp nổi khi người nhận mở web (đã đăng nhập), tới khi họ bấm "Đã biết và không hiện lại".
      </p>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field
          label="Tiêu đề"
          name="title"
          value={title}
          maxLength={ANNOUNCEMENT_TITLE_MAX}
          onChange={(e) => setTitle(e.target.value)}
          error={fields.title}
        />
        <div className="space-y-1">
          <label htmlFor="body" className="block text-sm font-medium text-ink-700">
            Nội dung
          </label>
          <textarea
            id="body"
            rows={5}
            value={body}
            maxLength={ANNOUNCEMENT_BODY_MAX}
            onChange={(e) => setBody(e.target.value)}
            className={`${underlineInput} resize-y`}
            aria-invalid={fields.body ? true : undefined}
          />
          <p className="flex justify-between text-xs text-ink-500">
            <span className="text-son-700">{fields.body}</span>
            <span>
              {body.length}/{ANNOUNCEMENT_BODY_MAX}
            </span>
          </p>
        </div>

        <fieldset className="space-y-2">
          <legend className="mb-1 text-sm font-medium text-ink-700">Người nhận</legend>
          <div className="seg" role="group">
            <button type="button" className="seg-item" aria-pressed={audience === "all"} onClick={() => setAudience("all")}>
              Tất cả ({list.length})
            </button>
            <button
              type="button"
              className="seg-item"
              aria-pressed={audience === "selected"}
              onClick={() => setAudience("selected")}
            >
              Chọn người nhận
            </button>
          </div>
          {audience === "selected" && (
            <div className="max-h-64 space-y-1 overflow-y-auto rounded-xl border border-ink-200 p-2">
              {users.isPending && <p className="p-2 text-sm text-ink-500">Đang tải…</p>}
              {list.length === 0 && !users.isPending && <p className="p-2 text-sm text-ink-500">Chưa có người học nào.</p>}
              {list.map((u) => (
                <label key={u.id} className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-2 hover:bg-ink-100">
                  <input type="checkbox" checked={picked.has(u.id)} onChange={() => toggle(u.id)} className="h-4 w-4 accent-son-600" />
                  <span className="min-w-0">
                    <span className="font-medium">{u.displayName}</span>{" "}
                    <span className="text-sm text-ink-500">
                      @{u.username} · {u.email}
                    </span>
                  </span>
                </label>
              ))}
            </div>
          )}
          {fields.userIds && <p className="text-sm text-son-700">{fields.userIds}</p>}
        </fieldset>

        <FormError message={send.isError && !Object.keys(fields).length ? send.error.message : null} />
        {done && <p className="rounded-xl border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800">{done}</p>}
        <button type="submit" className="btn btn-primary" disabled={send.isPending}>
          {send.isPending ? "Đang gửi…" : "Gửi ngay"}
        </button>
      </form>
    </section>
  );
}

function SentList() {
  const q = useQuery({ queryKey: LIST_KEY, queryFn: api.adminAnnouncements });
  return (
    <section className="card p-5 sm:p-6">
      <h2 className="mb-4 font-semibold">Đã gửi</h2>
      {q.isPending && <p className="text-ink-500">Đang tải…</p>}
      {q.isError && <p className="text-son-700">{q.error.message}</p>}
      {q.data?.announcements.length === 0 && <p className="text-ink-500">Chưa gửi thông báo nào.</p>}
      <ul className="space-y-4">
        {q.data?.announcements.map((a) => <SentItem key={a.id} a={a} />)}
      </ul>
    </section>
  );
}

function SentItem({ a }: { a: AdminAnnouncement }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const del = useMutation({
    mutationFn: () => api.deleteAnnouncement(a.id),
    onSuccess: () => qc.invalidateQueries({ queryKey: LIST_KEY }),
  });
  const retrigger = useMutation({
    mutationFn: () => api.retriggerAnnouncement(a.id),
    onSuccess: (r) => {
      setNote(r.reshown ? `Đã hiện lại cho ${r.reshown} người đã xem.` : "Chưa ai bấm đã xem, tin vẫn đang hiện.");
      void qc.invalidateQueries({ queryKey: LIST_KEY });
    },
  });
  const seen = a.recipients.filter((r) => r.dismissedAt).length;

  if (editing) {
    return (
      <li className="rounded-xl border border-ink-200 p-4">
        <EditForm
          a={a}
          seen={seen}
          onDone={(msg) => {
            setEditing(false);
            setNote(msg);
          }}
          onCancel={() => setEditing(false)}
        />
      </li>
    );
  }

  return (
    <li className="rounded-xl border border-ink-200 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-medium">{a.title}</p>
          <p className="text-xs text-ink-500">
            {new Date(a.createdAt).toLocaleString("vi-VN")} · {a.audience === "all" ? "Tất cả" : "Người được chọn"}
          </p>
        </div>
        <span className="chip">
          Đã xem {seen}/{a.recipients.length}
        </span>
      </div>
      <p className="mt-2 whitespace-pre-wrap break-words text-sm text-ink-700">{a.body}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
          {open ? "Ẩn người nhận" : "Xem người nhận"}
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => {
            setNote(null);
            setEditing(true);
          }}
        >
          Sửa
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          disabled={retrigger.isPending || seen === 0}
          title={seen === 0 ? "Chưa ai bấm đã xem" : undefined}
          onClick={() => {
            setNote(null);
            if (confirm(`Hiện lại thông báo này cho ${seen} người đã xem?`)) retrigger.mutate();
          }}
        >
          Hiện lại
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-sm text-son-700"
          disabled={del.isPending}
          onClick={() => {
            if (confirm("Thu hồi thông báo này? Người chưa xem sẽ không thấy nữa.")) del.mutate();
          }}
        >
          Thu hồi
        </button>
      </div>
      {del.isError && <p className="mt-2 text-sm text-son-700">{del.error.message}</p>}
      {retrigger.isError && <p className="mt-2 text-sm text-son-700">{retrigger.error.message}</p>}
      {note && <p className="mt-2 text-sm text-green-800">{note}</p>}
      {open && (
        <ul className="mt-2 space-y-1 text-sm">
          {a.recipients.map((r) => (
            <li key={r.id} className="flex justify-between gap-2">
              <span>
                {r.displayName} <span className="text-ink-500">@{r.username}</span>
              </span>
              <span className={r.dismissedAt ? "text-green-700" : "text-ink-500"}>
                {r.dismissedAt ? `Đã xem ${new Date(r.dismissedAt).toLocaleString("vi-VN")}` : "Chưa xem"}
              </span>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

function EditForm({
  a,
  seen,
  onDone,
  onCancel,
}: {
  a: AdminAnnouncement;
  seen: number;
  onDone: (msg: string) => void;
  onCancel: () => void;
}) {
  const qc = useQueryClient();
  const [title, setTitle] = useState(a.title);
  const [body, setBody] = useState(a.body);
  const [reshow, setReshow] = useState(false);
  const save = useMutation({
    mutationFn: () => api.updateAnnouncement(a.id, { title, body, reshow }),
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: LIST_KEY });
      onDone(r.reshown ? `Đã lưu và hiện lại cho ${r.reshown} người đã xem.` : "Đã lưu. Người chưa xem sẽ thấy bản mới.");
    },
  });
  const fields = save.error instanceof ApiRequestError ? save.error.fields : {};
  const bodyId = `edit-body-${a.id}`;

  return (
    <form
      className="space-y-4"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <Field
        label="Tiêu đề"
        name={`edit-title-${a.id}`}
        value={title}
        maxLength={ANNOUNCEMENT_TITLE_MAX}
        onChange={(e) => setTitle(e.target.value)}
        error={fields.title}
      />
      <div className="space-y-1">
        <label htmlFor={bodyId} className="block text-sm font-medium text-ink-700">
          Nội dung
        </label>
        <textarea
          id={bodyId}
          rows={5}
          value={body}
          maxLength={ANNOUNCEMENT_BODY_MAX}
          onChange={(e) => setBody(e.target.value)}
          className={`${underlineInput} resize-y`}
          aria-invalid={fields.body ? true : undefined}
        />
        <p className="flex justify-between text-xs text-ink-500">
          <span className="text-son-700">{fields.body}</span>
          <span>
            {body.length}/{ANNOUNCEMENT_BODY_MAX}
          </span>
        </p>
      </div>
      <label className="flex cursor-pointer items-center gap-3 text-sm">
        <input
          type="checkbox"
          checked={reshow}
          onChange={(e) => setReshow(e.target.checked)}
          disabled={seen === 0}
          className="h-4 w-4 accent-son-600"
        />
        <span>Hiện lại cho người đã xem ({seen} người)</span>
      </label>
      <p className="text-xs text-ink-500">Người nhận giữ nguyên. Người chưa xem luôn thấy bản mới.</p>
      <FormError message={save.isError && !Object.keys(fields).length ? save.error.message : null} />
      <div className="flex flex-wrap gap-2">
        <button type="submit" className="btn btn-primary btn-sm" disabled={save.isPending}>
          {save.isPending ? "Đang lưu…" : "Lưu"}
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel} disabled={save.isPending}>
          Huỷ
        </button>
      </div>
    </form>
  );
}
