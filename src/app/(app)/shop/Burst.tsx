import styles from "./Burst.module.css";
import { SUN, SeedIcon } from "./ShopTop";

export function Burst({ className }: { className: string }) {
  return (
    <span aria-hidden="true" className={`${styles.burst} ${className}`}>
      <span className={styles.seed}>
        <SeedIcon size={16} fill={SUN} />
      </span>
      <span className={`${styles.seed} ${styles.seedL}`}>
        <SeedIcon size={16} fill={SUN} />
      </span>
      <span className={`${styles.seed} ${styles.seedU}`}>
        <SeedIcon size={16} fill={SUN} />
      </span>
    </span>
  );
}
