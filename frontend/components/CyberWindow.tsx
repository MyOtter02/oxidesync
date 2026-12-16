interface CyberWindowProps {
  title: string;
  children: React.ReactNode;
  className?: string;
  variant?: "light" | "dark";
}

export function CyberWindow({
  title,
  children,
  className = "",
  variant = "light",
}: CyberWindowProps) {
  const isDark = variant === "dark";

  return (
    <div
      className={`${isDark ? "cyber-window-dark" : "cyber-window"} ${className}`}
    >
      <div className={isDark ? "cyber-window-chrome-dark" : "cyber-window-chrome"}>
        <div className="flex gap-1.5">
          <span className="cyber-window-dot cyber-window-dot-red" />
          <span className="cyber-window-dot cyber-window-dot-yellow" />
          <span className="cyber-window-dot cyber-window-dot-green" />
        </div>
        <span className="cyber-window-title">{title}</span>
        <div className="w-12" aria-hidden />
      </div>
      <div className="cyber-window-body">{children}</div>
    </div>
  );
}
