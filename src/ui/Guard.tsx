// Keeps a failure in one part of the stage (the slide, the board, the ink) from taking the call down.
// The error goes into the voice-session log; the part redraws itself a moment later.
import { Component, type ReactNode } from 'react';
import { slog } from '../engine/sessionlog';

export class Guard extends Component<{ where: string; children: ReactNode }, { failed: boolean; n: number }> {
  state = { failed: false, n: 0 };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: Error, info: { componentStack?: string | null }) {
    slog('crash', { where: this.props.where, message: error.message, stack: String(error.stack ?? '').slice(0, 1500), component: String(info.componentStack ?? '').slice(0, 800) });
    setTimeout(() => this.setState((s) => ({ failed: false, n: s.n + 1 })), 800);
  }
  render() {
    if (this.state.failed) return <div className="w-full h-full flex items-center justify-center text-[13px] text-[#8C867C] font-[Inter,system-ui,sans-serif]">Redrawing…</div>;
    return <div key={this.state.n} className="contents">{this.props.children}</div>;
  }
}
