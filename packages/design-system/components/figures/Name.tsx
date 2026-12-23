import { Fragment } from "react";

/** A name that can go to the line inside "CheckoutStarted" or "checkout_started". */
export function Name({ of }: { of: string }) {
  const parts = of.replace(/[a-z\d](?=[A-Z])|[_./:-]/g, "$&\n").split("\n");
  return parts.map((part, i) => (
    <Fragment key={i}>
      {i > 0 && <wbr />}
      {part}
    </Fragment>
  ));
}
