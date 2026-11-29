import type { FieldErrors } from "./schema";

/** Browser-side mirror of contactSchema (no zod in the client bundle); the server action still validates. */
export function checkContact(fields: { name: string; email: string; company: string; message: string; captcha: string }): FieldErrors {
  const errors: FieldErrors = {};
  const name = fields.name.trim();
  const message = fields.message.trim();
  if (name.length < 2 || name.length > 80) errors.name = "name";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fields.email) || fields.email.length > 200) errors.email = "email";
  if (fields.company.trim().length > 120) errors.company = "company";
  if (message.length < 10 || message.length > 4000) errors.message = "message";
  if (!fields.captcha) errors.captcha = "captcha";
  return errors;
}
