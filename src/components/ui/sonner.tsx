import type React from "react"
import { Toaster as Sonner, type ToasterProps } from "sonner"

// Daykey is dark only, so the theme is fixed instead of read from next-themes.
const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      theme="dark"
      className="toaster group"
      style={
        {
          "--normal-bg": "#2a2c32",
          "--normal-text": "var(--text)",
          "--normal-border": "#383b42",
          "--border-radius": "10px",
        } as React.CSSProperties
      }
      {...props}
    />
  )
}

export { Toaster }
