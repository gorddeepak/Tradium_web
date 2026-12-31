import { memo } from "react";
import { Streamdown } from "streamdown";

const plugins = {};

export const MessageResponse = memo(function MessageResponse({ children }) {
  return (
    <Streamdown className="size-full [&>*:first-child]:mt-0 [&>*:last-child]:mb-0" plugins={plugins}>
      {children}
    </Streamdown>
  );
});
