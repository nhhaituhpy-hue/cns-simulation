"use client";

import React, { forwardRef } from "react";
import Link, { type LinkProps } from "next/link";

export type ButtonVariant = "primary" | "secondary" | "danger";
export type ButtonSize = "sm" | "md"; // sm = 32px (bảng), md = 36px (hành động trang)

export interface ButtonClassOptions {
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
  disabled?: boolean;
}

export function cnsButtonClass({
  variant = "secondary",
  size = "md",
  className = "",
  disabled = false,
}: ButtonClassOptions = {}): string {
  const base =
    "cns-btn inline-flex items-center justify-center gap-1.5 rounded-full font-medium text-[13px] leading-none whitespace-nowrap shrink-0 select-none " +
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0284c7] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--cns-surface-card-subtle)] " +
    "disabled:pointer-events-none disabled:opacity-40 disabled:cursor-not-allowed";

  const sizeClasses =
    size === "sm"
      ? "h-8 px-3 text-[13px]" // 32px table row action button
      : "h-9 px-3.5 text-[13px]"; // 36px primary page action button

  let variantClasses = "";
  if (variant === "primary") {
    variantClasses = "cns-btn--primary border";
  } else if (variant === "danger") {
    variantClasses = "cns-btn--danger border";
  } else {
    // secondary / ghost
    variantClasses = "border";
  }

  const disabledClasses = disabled
    ? "pointer-events-none opacity-40 cursor-not-allowed"
    : "";

  return [base, sizeClasses, variantClasses, disabledClasses, className].filter(Boolean).join(" ");
}

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ variant = "secondary", size = "md", className = "", children, ...props }, ref) => {
    return (
      <button
        ref={ref}
        type={props.type || "button"}
        className={cnsButtonClass({ variant, size, className, disabled: props.disabled })}
        {...props}
      >
        {children}
      </button>
    );
  }
);
Button.displayName = "Button";

export interface ButtonLinkProps
  extends Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, keyof LinkProps>,
    LinkProps {
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
  children?: React.ReactNode;
}

export const ButtonLink = forwardRef<HTMLAnchorElement, ButtonLinkProps>(
  ({ variant = "secondary", size = "md", className = "", children, ...props }, ref) => {
    return (
      <Link
        ref={ref}
        className={cnsButtonClass({ variant, size, className })}
        {...props}
      >
        {children}
      </Link>
    );
  }
);
ButtonLink.displayName = "ButtonLink";

/* --------------------------------------------------------------------------
   Badges and Chips for Authoring & Management
   -------------------------------------------------------------------------- */

export function DifficultyBadge({
  difficulty,
  className = "",
}: {
  difficulty: "basic" | "intermediate" | "advanced" | string;
  className?: string;
}) {
  let label = "Cơ bản";
  let colorStyle =
    "bg-[var(--cns-diff-basic-bg)] text-[var(--cns-diff-basic-text)] border-[var(--cns-diff-basic-border)]";

  if (difficulty === "advanced" || difficulty === "hard") {
    label = "Nâng cao";
    colorStyle =
      "bg-[var(--cns-diff-adv-bg)] text-[var(--cns-diff-adv-text)] border-[var(--cns-diff-adv-border)]";
  } else if (difficulty === "intermediate" || difficulty === "medium") {
    label = "Trung bình";
    colorStyle =
      "bg-[var(--cns-diff-med-bg)] text-[var(--cns-diff-med-text)] border-[var(--cns-diff-med-border)]";
  }

  return (
    <span
      className={`inline-flex items-center rounded-[6px] border px-2 py-0.5 text-[11px] font-medium leading-none tracking-tight ${colorStyle} ${className}`}
    >
      {label}
    </span>
  );
}

export function StatusSavedBadge({ className = "" }: { className?: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--cns-status-saved-text)] ${className}`}
    >
      <span className="size-1.5 shrink-0 rounded-full bg-[#22c55e]" />
      <span>Đã lưu</span>
    </span>
  );
}

export function CountBadgePill({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex h-6 items-center gap-1 rounded-full border border-[var(--cns-border-subtle)] bg-black/[0.05] px-2.5 text-[12px] font-medium tabular-nums text-[var(--cns-text-primary)] ${className}`}
    >
      {children}
    </span>
  );
}
