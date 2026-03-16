import Link from "next/link";
import type { ComponentPropsWithoutRef, ReactNode } from "react";

type Variant = "primary" | "secondary" | "ghost";
type Size = "sm" | "md" | "lg";

type CommonProps = {
  variant?: Variant;
  size?: Size;
  children: ReactNode;
  className?: string;
};

type AsLink = CommonProps & { href: string } & Omit<
    ComponentPropsWithoutRef<typeof Link>,
    "className" | "children"
  >;

type AsButton = CommonProps & { href?: never } & Omit<
    ComponentPropsWithoutRef<"button">,
    "className" | "children"
  >;

type ButtonProps = AsLink | AsButton;

const sizeClasses: Record<Size, string> = {
  sm: "px-4 py-1.5 text-sm gap-1.5",
  md: "px-5 py-2.5 text-sm gap-2",
  lg: "px-7 py-3 text-base gap-2.5",
};

const variantClasses: Record<Variant, string> = {
  primary: [
    "btn-gradient font-semibold",
    "shadow-[0_4px_16px_rgba(216,92,116,0.25),0_2px_4px_rgba(232,169,62,0.15)]",
    "transition-all",
  ].join(" "),
  secondary: [
    "border border-border-hover",
    "bg-transparent text-text-1 font-medium",
    "hover:bg-bg-hover hover:border-[#3a3a4a]",
    "transition-all",
  ].join(" "),
  ghost: [
    "text-text-2 font-medium",
    "hover:text-text-1 hover:bg-bg-hover",
    "transition-colors",
  ].join(" "),
};

const base = [
  "inline-flex items-center justify-center",
  "rounded-[10px]",
  "btn-press",
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-pink",
  "cursor-pointer select-none disabled:opacity-40 disabled:cursor-not-allowed",
  "whitespace-nowrap",
].join(" ");

export default function Button({
  variant = "primary",
  size = "md",
  className = "",
  children,
  ...rest
}: ButtonProps) {
  const classes = `${base} ${sizeClasses[size]} ${variantClasses[variant]} ${className}`;

  if ("href" in rest && rest.href != null) {
    const { href, ...linkRest } = rest as AsLink;
    return (
      <Link href={href} className={classes} {...linkRest}>
        {children}
      </Link>
    );
  }

  return (
    <button type="button" className={classes} {...(rest as AsButton)}>
      {children}
    </button>
  );
}
