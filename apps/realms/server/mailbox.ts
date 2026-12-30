const GMAIL = new Set(["gmail.com", "googlemail.com"]);

export const mailboxOf = (email: string): string => {
  const [local = "", domain = ""] = email.trim().toLowerCase().split("@");
  const base = local.split("+")[0]!;
  return GMAIL.has(domain) ? `${base.replaceAll(".", "")}@gmail.com` : `${base}@${domain}`;
};
