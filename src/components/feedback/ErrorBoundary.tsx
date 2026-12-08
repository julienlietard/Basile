import { Component, type ErrorInfo, type ReactNode } from "react";
import { error as logError } from "@tauri-apps/plugin-log";
import { isTauri } from "@/core/ipc/invoke";

interface Props {
  fallback: (reset: () => void) => ReactNode;
  children: ReactNode;
}

interface State {
  failed: boolean;
}

/** Catches render errors of a screen, logs them to the app log file and shows a fallback. */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(err: Error, info: ErrorInfo) {
    const message = `[ui] ${err.message}\n${info.componentStack ?? ""}`;
    if (isTauri()) void logError(message);
    else console.error(message);
  }

  reset = () => this.setState({ failed: false });

  render() {
    return this.state.failed ? this.props.fallback(this.reset) : this.props.children;
  }
}
