"use client";

import Script from "next/script";
import { useTranslations } from "next-intl";
import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { Magnet } from "@/components/ui/Magnet";
import { track } from "@/lib/track";
import { sendMessage } from "./actions";
import { checkContact } from "./check";
import type { ContactState, FieldErrors } from "./schema";

const field =
  "mt-2 w-full rounded-xl border-2 border-fg/35 bg-transparent px-4 py-3 text-fg outline-none transition-colors focus:border-accent aria-[invalid=true]:border-accent";

const ORDER = ["name", "email", "company", "message"] as const;
type Summary = { name: string; email: string; company: string; message: string };
const DRAFT = "contact-draft";

/** F-08. Always parallax speed 1 (never moves while being filled in). Sending asks for confirmation first. */
export function ContactForm({ siteKey }: { siteKey: string }) {
  const t = useTranslations("form");
  const [state, action, pending] = useActionState<ContactState, FormData>(sendMessage, { status: "idle" });
  const formRef = useRef<HTMLFormElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const awaiting = useRef(false);
  const [clientErrors, setClientErrors] = useState<FieldErrors | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [view, setView] = useState<"confirm" | "result">("confirm");
  const errors = clientErrors ?? state.errors ?? {};

  // Restore this tab's draft, so a reload or language switch keeps what was typed.
  useEffect(() => {
    try {
      const draft = JSON.parse(sessionStorage.getItem(DRAFT) ?? "{}") as Partial<Summary>;
      for (const k of ORDER) {
        const el = formRef.current?.elements.namedItem(k) as HTMLInputElement | null;
        if (el && typeof draft[k] === "string") el.value = draft[k];
      }
    } catch {
      /* storage blocked or bad JSON: start empty */
    }
  }, []);

  const saveDraft = () => {
    if (!formRef.current) return;
    const fd = new FormData(formRef.current);
    try {
      sessionStorage.setItem(DRAFT, JSON.stringify(Object.fromEntries(ORDER.map((k) => [k, String(fd.get(k) ?? "")]))));
    } catch {
      /* storage blocked: the fields still keep their values */
    }
  };

  useEffect(() => {
    if (state.status === "success") {
      formRef.current?.reset();
      try {
        sessionStorage.removeItem(DRAFT);
      } catch {
        /* storage blocked */
      }
      track("contact_form");
    }
    if (state.status !== "idle") (window as Window & { turnstile?: { reset: () => void } }).turnstile?.reset();
    if (awaiting.current) {
      awaiting.current = false;
      setView("result");
    }
  }, [state]);

  const focusFirst = (found: FieldErrors) => {
    const form = formRef.current;
    const name = ORDER.find((k) => found[k]);
    if (name) (form?.elements.namedItem(name) as HTMLElement | null)?.focus();
    else if (found.captcha) form?.querySelector(".cf-turnstile")?.scrollIntoView({ block: "center", behavior: "smooth" });
  };

  // The native submit only opens the dialog; the action runs from "Yes, send".
  const onSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const get = (k: string) => String(fd.get(k) ?? "");
    const fields = { name: get("name"), email: get("email"), company: get("company"), message: get("message"), captcha: get("cf-turnstile-response") };
    const found = checkContact(fields);
    setClientErrors(found);
    if (Object.keys(found).length) return focusFirst(found);
    setSummary({ name: fields.name.trim(), email: fields.email, company: fields.company.trim(), message: fields.message.trim() });
    setView("confirm");
    dialogRef.current?.showModal();
    window.__lenis?.stop();
  };

  const send = () => {
    if (!formRef.current || pending) return;
    awaiting.current = true;
    setClientErrors(null);
    const data = new FormData(formRef.current);
    startTransition(() => action(data));
  };

  const close = () => {
    if (!pending) dialogRef.current?.close();
  };

  const input = (name: "name" | "email" | "company" | "message", label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="block">
      <span className="label text-muted">{label}</span>
      {name === "message" ? (
        <textarea name={name} required rows={5} maxLength={4000} aria-invalid={Boolean(errors[name])} aria-describedby={errors[name] ? `${name}-error` : undefined} className={`${field} resize-y`} />
      ) : (
        <input name={name} aria-invalid={Boolean(errors[name])} aria-describedby={errors[name] ? `${name}-error` : undefined} className={field} {...props} />
      )}
      {errors[name] && (
        <span id={`${name}-error`} className="mt-1 block text-sm text-accent">
          {t(`errors.${name}`)}
        </span>
      )}
    </label>
  );

  const status = { success: t("success"), error: t("error"), invalid: t("invalid"), rateLimited: t("rateLimited"), idle: "" }[state.status];
  const ok = state.status === "success";
  const onlyCaptcha = state.status === "invalid" && ORDER.every((k) => !state.errors?.[k]);

  return (
    <form ref={formRef} action={action} onSubmit={onSubmit} onInput={saveDraft} noValidate className="grid gap-5 sm:grid-cols-2">
      <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js" strategy="lazyOnload" />
      {input("name", t("name"), { required: true, autoComplete: "name", maxLength: 80 })}
      {input("email", t("email"), { required: true, type: "email", autoComplete: "email", maxLength: 200 })}
      <div className="sm:col-span-2">{input("company", t("company"), { autoComplete: "organization", maxLength: 120 })}</div>
      <div className="sm:col-span-2">{input("message", t("message"))}</div>
      {/* Honeypot: hidden from people and assistive tech, tempting for bots. */}
      <div aria-hidden className="absolute -left-[9999px] h-0 overflow-hidden">
        <label>
          Website <input name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      <div className="sm:col-span-2">
        <div className="cf-turnstile" data-sitekey={siteKey} data-theme="auto" data-size="flexible" />
        {errors.captcha && <p className="mt-1 text-sm text-accent">{t("errors.captcha")}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-5 sm:col-span-2">
        <Magnet>
          <button type="submit" disabled={pending} aria-haspopup="dialog" className="pill pill-accent disabled:opacity-60">
            {pending ? t("sending") : t("send")} <span aria-hidden className="size-1.5 rounded-full bg-current" />
          </button>
        </Magnet>
        <p role="status" aria-live="polite" className={`text-sm ${ok ? "text-fg" : "text-accent"}`}>
          {status}
        </p>
      </div>

      <dialog
        ref={dialogRef}
        aria-labelledby="send-title"
        aria-describedby="send-desc"
        onCancel={(e) => pending && e.preventDefault()}
        onClose={() => window.__lenis?.start()}
        onClick={(e) => e.target === e.currentTarget && close()}
        className="modal m-auto w-[min(520px,calc(100vw-24px))] max-w-none overflow-visible bg-transparent p-0 text-fg max-sm:mb-3"
      >
        <div className="relative overflow-hidden rounded-[28px] border border-line bg-surface p-6 shadow-[0_40px_100px_-30px_rgb(0_0_0/0.6)] sm:p-8">
          {pending && <span aria-hidden className="modal-progress" />}
          <button type="button" onClick={close} disabled={pending} aria-label={t("confirm.close")} className="absolute top-4 right-4 grid size-9 place-items-center rounded-full text-muted transition-colors hover:bg-fg/10 hover:text-fg disabled:opacity-40">
            <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>

          {view === "confirm" && summary ? (
            <div key="confirm" className="modal-stagger grid gap-5">
              <Badge>
                <svg viewBox="0 0 24 24" className="modal-float size-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden>
                  <path d="M21 3L10 14M21 3l-7 18-4-7-7-4 18-7z" />
                </svg>
              </Badge>
              <div>
                <p className="label text-muted">{t("confirm.eyebrow")}</p>
                <h2 id="send-title" className="mt-2 font-display text-[clamp(26px,4vw,32px)] leading-tight font-bold tracking-[-0.02em]">
                  {t("confirm.title")}
                </h2>
                <p id="send-desc" className="mt-2 text-muted">
                  {t("confirm.lead", { email: summary.email })}
                </p>
              </div>
              <dl className="grid gap-3 rounded-2xl border border-line bg-fg/[0.03] p-4 text-sm">
                <div className="flex flex-wrap gap-x-2">
                  <dt className="label text-muted">{t("confirm.from")}</dt>
                  <dd className="min-w-0 break-words">
                    {summary.name} <span className="text-muted">&lt;{summary.email}&gt;</span>
                  </dd>
                </div>
                {summary.company && (
                  <div className="flex flex-wrap gap-x-2">
                    <dt className="label text-muted">{t("confirm.company")}</dt>
                    <dd className="min-w-0 break-words">{summary.company}</dd>
                  </div>
                )}
                <div>
                  <dt className="label flex justify-between text-muted">
                    {t("confirm.message")}
                    <span>{t("confirm.chars", { count: summary.message.length })}</span>
                  </dt>
                  <dd className="mt-1.5 line-clamp-5 border-l-2 border-accent/60 pl-3 break-words whitespace-pre-line">{summary.message}</dd>
                </div>
              </dl>
              <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
                {/* Autofocus on the safe choice, so a stray Enter edits instead of sending. */}
                <button type="button" onClick={close} disabled={pending} autoFocus className="pill pill-ghost justify-center disabled:opacity-40">
                  {t("confirm.back")}
                </button>
                <button type="button" onClick={send} disabled={pending} aria-busy={pending} className="pill pill-accent justify-center disabled:cursor-wait">
                  {pending ? (
                    <>
                      <span aria-hidden className="size-3.5 animate-spin rounded-full border-2 border-current border-r-transparent" /> {t("sending")}
                    </>
                  ) : (
                    <>
                      {t("confirm.send")}
                      <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                        <path d="M5 12h14M13 6l6 6-6 6" />
                      </svg>
                    </>
                  )}
                </button>
              </div>
            </div>
          ) : (
            <div key={`result-${state.status}`} role="alert" className="modal-stagger grid gap-5">
              <Badge tone={ok ? "ok" : "warn"}>
                {ok ? (
                  <svg viewBox="0 0 24 24" className="size-7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <path className="modal-draw" pathLength={1} d="M5 12.5l4.5 4.5L19 7.5" />
                  </svg>
                ) : (
                  <svg viewBox="0 0 24 24" className="modal-shake size-7" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden>
                    <path d="M12 5v9M12 18.5v.5" />
                  </svg>
                )}
              </Badge>
              <div>
                <h2 id="send-title" className="font-display text-[clamp(26px,4vw,32px)] leading-tight font-bold tracking-[-0.02em]">
                  {t(`result.${state.status === "idle" ? "error" : state.status}`)}
                </h2>
                <p id="send-desc" className="mt-2 text-muted">
                  {ok ? t("result.successBody") : onlyCaptcha ? t("errors.captcha") : status}
                </p>
              </div>
              <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
                {state.status === "invalid" ? (
                  <button
                    type="button"
                    autoFocus
                    onClick={() => {
                      close();
                      focusFirst(state.errors ?? {});
                    }}
                    className="pill pill-accent justify-center"
                  >
                    {t("result.fix")}
                  </button>
                ) : (
                  <button type="button" autoFocus onClick={close} className={`pill justify-center ${ok ? "pill-accent" : "pill-ghost"}`}>
                    {ok ? t("result.done") : t("result.close")}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </dialog>
    </form>
  );
}

/** Round icon chip; "ok" sends a ring rippling out once. */
function Badge({ tone = "accent", children }: { tone?: "accent" | "ok" | "warn"; children: React.ReactNode }) {
  return (
    <span className={`relative grid size-14 place-items-center rounded-full ${tone === "warn" ? "bg-accent/15 text-accent" : "bg-accent text-[var(--on-accent)]"} ${tone === "ok" ? "modal-ring" : ""}`}>
      {children}
    </span>
  );
}
