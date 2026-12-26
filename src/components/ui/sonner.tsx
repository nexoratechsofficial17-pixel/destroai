import type * as React from "react";
import { Toaster as Sonner } from "sonner";

type ToasterProps = React.ComponentProps<typeof Sonner>;

const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      className="toaster group"
      toastOptions={{
        classNames: {
          toast:
            "group toast !rounded-2xl !border !border-border !bg-popover/95 !text-popover-foreground !font-sans !shadow-[0_22px_54px_-22px_rgb(0_0_0/0.9),0_0_0_1px_rgb(var(--primary-rgb)/0.1)] !backdrop-blur-xl",
          title: "!text-sm !font-semibold",
          description: "group-[.toast]:!text-muted-foreground",
          actionButton: "group-[.toast]:!bg-primary group-[.toast]:!text-primary-foreground",
          cancelButton: "group-[.toast]:!bg-muted group-[.toast]:!text-muted-foreground",
          success: "[&_[data-icon]]:!text-primary-glow",
          error: "!border-destructive/40 [&_[data-icon]]:!text-destructive",
          icon: "!text-primary-glow",
        },
      }}
      {...props}
    />
  );
};

export { Toaster };
