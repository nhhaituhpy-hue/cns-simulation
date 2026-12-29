import { ArrowLeft } from "@phosphor-icons/react/dist/ssr/ArrowLeft";
import Link from "next/link";
import styles from "./back-control.module.css";

type BackProps =
  | { href: string; onBack?: never; disabled?: never }
  | { href?: never; onBack: () => void; disabled?: boolean };

/** Use an explicit parent route, except for exercises opened inside their list. */
export function BackControl(props: BackProps) {
  const content = <><ArrowLeft aria-hidden size={16} weight="bold" />Back</>;
  return props.href !== undefined ? (
    <Link href={props.href} className={styles.back}>{content}</Link>
  ) : (
    <button data-back-control type="button" onClick={props.onBack} disabled={props.disabled} className={styles.back}>
      {content}
    </button>
  );
}
