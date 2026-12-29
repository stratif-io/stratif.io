import { useState } from "react";
import { copyText } from "../../lib/copy-text";
import { Button, type ButtonProps } from "./button";

interface CopyButtonProps extends Omit<ButtonProps, "onClick"> {
  text: string;
}

/** Takes a text away, and says that it did until the focus leaves. */
export function CopyButton({
  text,
  variant = "ghost",
  ...props
}: CopyButtonProps) {
  const [copied, setCopied] = useState<string>();
  return (
    <Button
      variant={variant}
      onClick={() => void copyText(text).then(() => setCopied(text))}
      onBlur={() => setCopied(undefined)}
      {...props}
    >
      {copied === text ? "Copied" : "Copy"}
    </Button>
  );
}
