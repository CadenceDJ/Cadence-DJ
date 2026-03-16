import type { ReactNode } from "react";

export const metadata = {
  title: "Unsubscribe",
  robots: { index: false, follow: false },
};

export default function UnsubscribeLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
