import { Fragment } from "react";
import { partsOf } from "../../lib/names";

/** A name that can go to the line inside "CheckoutStarted" or "checkout_started". */
export function Name({ of }: { of: string }) {
  return partsOf(of).map((part, i) => (
    <Fragment key={i}>
      {i > 0 && <wbr />}
      {part}
    </Fragment>
  ));
}
